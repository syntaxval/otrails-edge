use std::fs;
use std::path::PathBuf;
use std::time::Instant;

use anyhow::Result;
use clap::{Parser, Subcommand};

use otrails_edge::auth::{load_config, login_with_pat};
use otrails_edge::garmin::{ingest_garmin_zip, IngestOptions};
use otrails_edge::tiles::{bake_tiles, format_bytes, TileFormat};
use otrails_edge::upload::upload_dataset;

#[derive(Parser)]
#[command(
    name = "otrails-edge",
    version,
    about = "Fast Garmin trail parser and vector tile baker"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Parse a Garmin Connect export .zip and bake vector tiles
    Ingest {
        /// Path to the Garmin export .zip archive
        #[arg(short, long)]
        input: PathBuf,

        /// Short user identifier attached to each track (e.g. "igor")
        #[arg(short, long)]
        user: String,

        /// Output directory for summary.json and tiles/ (or tracks.pmtiles)
        #[arg(short, long, default_value = "../web/public/data")]
        out: PathBuf,

        /// Trim N meters from the start and end of every track for privacy (0 = full track)
        #[arg(long, default_value_t = 0.0)]
        trim_meters: f64,

        /// Default visibility tag for tracks (private | shared | public)
        #[arg(long, default_value = "private")]
        visibility: String,

        /// Maximum vector tile zoom level (default: 14)
        #[arg(long, default_value_t = 14)]
        max_zoom: u8,

        /// Output a single tracks.pmtiles file instead of a /tiles/{z}/{x}/{y}.pbf directory
        #[arg(long, default_value_t = false)]
        pmtiles: bool,

        /// Keep intermediate tracks.geojson in the output directory
        #[arg(long, default_value_t = false)]
        keep_geojson: bool,

        /// Skip running tippecanoe (only generate tracks.geojson + summary.json)
        #[arg(long, default_value_t = false)]
        skip_tiles: bool,
    },

    /// Bake an existing GeoJSON file directly into vector tiles (useful for demo datasets)
    Bake {
        /// Path to a GeoJSON FeatureCollection
        #[arg(short, long)]
        input: PathBuf,

        /// Output directory for tiles/ (or tracks.pmtiles)
        #[arg(short, long, default_value = "../web/public/data")]
        out: PathBuf,

        /// Maximum vector tile zoom level (default: 14)
        #[arg(long, default_value_t = 14)]
        max_zoom: u8,

        /// Output a single tracks.pmtiles file instead of a /tiles/{z}/{x}/{y}.pbf directory
        #[arg(long, default_value_t = false)]
        pmtiles: bool,
    },

    /// Authenticate this CLI with your otrails-edge Personal Access Token (PAT)
    Login {
        /// Base URL of your otrails-edge deployment (e.g. https://otrails-edge.pages.dev)
        #[arg(long)]
        url: String,

        /// Personal Access Token generated in the Account modal (pat_...)
        #[arg(long)]
        token: String,
    },

    /// Upload locally baked tiles/ and summary.json to your logged-in otrails-edge account
    Upload {
        /// Directory containing summary.json and tiles/ (default: ../web/public/data)
        #[arg(short, long, default_value = "../web/public/data")]
        dir: PathBuf,
    },
}

fn main() -> Result<()> {
    let cli = Cli::parse();

    match cli.command {
        Commands::Ingest {
            input,
            user,
            out,
            trim_meters,
            visibility,
            max_zoom,
            pmtiles,
            keep_geojson,
            skip_tiles,
        } => {
            let started = Instant::now();
            let report = ingest_garmin_zip(&IngestOptions {
                input_zip: &input,
                user: &user,
                trim_meters,
                visibility: &visibility,
                out_dir: &out,
            })?;

            println!(
                "Parsed {} .fit files -> {} GPS tracks found ({} written, {} skipped as shorter than trim) in {:.2}s",
                report.fit_files_scanned,
                report.gps_tracks_found,
                report.tracks_written,
                report.tracks_skipped_short,
                started.elapsed().as_secs_f64()
            );
            println!("Total distance: {:.1} km", report.total_distance_m / 1000.0);
            println!("Summary: {}", report.summary_path.display());

            if !skip_tiles {
                let bake_started = Instant::now();
                let format = if pmtiles {
                    TileFormat::Pmtiles
                } else {
                    TileFormat::Directory
                };
                let bake = bake_tiles(
                    &report.geojson_path,
                    Some(&report.points_geojson_path),
                    &out,
                    format,
                    max_zoom,
                )?;
                match bake.format {
                    TileFormat::Directory => {
                        println!(
                            "Baked {} .pbf tiles ({}) into {} in {:.2}s",
                            bake.tile_count,
                            format_bytes(bake.total_bytes),
                            bake.output_path.display(),
                            bake_started.elapsed().as_secs_f64()
                        );
                    }
                    TileFormat::Pmtiles => {
                        println!(
                            "Baked {} ({}) in {:.2}s",
                            bake.output_path.display(),
                            format_bytes(bake.total_bytes),
                            bake_started.elapsed().as_secs_f64()
                        );
                    }
                }

                if !keep_geojson {
                    let _ = fs::remove_file(&report.geojson_path);
                    let _ = fs::remove_file(&report.points_geojson_path);
                }
            }
        }
        Commands::Bake {
            input,
            out,
            max_zoom,
            pmtiles,
        } => {
            let started = Instant::now();
            let format = if pmtiles {
                TileFormat::Pmtiles
            } else {
                TileFormat::Directory
            };
            let bake = bake_tiles(&input, None, &out, format, max_zoom)?;
            println!(
                "Baked {} tile(s) ({}) into {} in {:.2}s",
                bake.tile_count,
                format_bytes(bake.total_bytes),
                bake.output_path.display(),
                started.elapsed().as_secs_f64()
            );
        }
        Commands::Login { url, token } => {
            let (username, path) = login_with_pat(&url, &token)?;
            println!(
                "Logged in as @{username} (credentials saved to {})",
                path.display()
            );
        }
        Commands::Upload { dir } => {
            let started = Instant::now();
            let cfg = load_config()?;
            let report = upload_dataset(&cfg, &dir)?;
            println!(
                "Uploaded {} .pbf tiles + summary.json to @{} ({} batches) in {:.2}s",
                report.tiles_uploaded,
                report.username,
                report.batches,
                started.elapsed().as_secs_f64()
            );
        }
    }

    Ok(())
}
