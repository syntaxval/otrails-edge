use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use anyhow::{bail, Result};
use clap::{Parser, Subcommand};

use otrails_edge::auth::{load_config, login_with_pat, DEFAULT_SERVER_URL};
use otrails_edge::garmin::{ingest_garmin_zip, IngestOptions};
use otrails_edge::tiles::{bake_tiles, format_bytes, TileFormat};
use otrails_edge::upload::upload_dataset;

#[derive(Parser)]
#[command(
    name = "otrails-edge",
    version,
    about = "Fast Garmin trail parser, vector tile baker, and uploader"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Authenticate this CLI with your Personal Access Token (prompts privately by default)
    Auth {
        /// Base URL of your otrails-edge deployment
        #[arg(long, default_value = DEFAULT_SERVER_URL)]
        url: String,

        /// Personal Access Token (omit to enter privately without saving to shell history)
        #[arg(long)]
        token: Option<String>,
    },

    /// One-command workflow: parse Garmin .zip, bake vector tiles, and upload to your account
    Sync {
        /// Path to the Garmin Connect export .zip archive
        input: PathBuf,

        /// Trim N meters from the start and end of every track for privacy (default: 0, full tracks)
        #[arg(long, alias = "trim-meters", default_value_t = 0.0)]
        privacy: f64,

        /// Local output directory for baked data (auto-detects web/public/data)
        #[arg(short, long)]
        out: Option<PathBuf>,

        /// Maximum vector tile zoom level (default: 14)
        #[arg(long, default_value_t = 14)]
        max_zoom: u8,
    },

    /// Parse a Garmin Connect export .zip and bake vector tiles locally
    Ingest {
        /// Path to the Garmin export .zip archive
        input: PathBuf,

        /// Short user identifier attached to each track (defaults to logged-in username)
        #[arg(short, long)]
        user: Option<String>,

        /// Output directory for summary.json and tiles/ (auto-detects web/public/data)
        #[arg(short, long)]
        out: Option<PathBuf>,

        /// Trim N meters from the start and end of every track for privacy (default: 0, full tracks)
        #[arg(long, alias = "trim-meters", default_value_t = 0.0)]
        privacy: f64,

        /// Default visibility tag for tracks (private | shared | public)
        #[arg(long, default_value = "private")]
        visibility: String,

        /// Maximum vector tile zoom level (default: 14)
        #[arg(long, default_value_t = 14)]
        max_zoom: u8,

        /// Output a single tracks.pmtiles file instead of a /tiles/{z}/{x}/{y}.pbf directory
        #[arg(long, default_value_t = false)]
        pmtiles: bool,

        /// Keep intermediate tracks.geojson and points.geojson in the output directory
        #[arg(long, default_value_t = false)]
        keep_geojson: bool,

        /// Skip running tippecanoe (only generate GeoJSON + summary.json)
        #[arg(long, default_value_t = false)]
        skip_tiles: bool,
    },

    /// Upload locally baked tiles/ and summary.json to your logged-in account
    Upload {
        /// Directory containing summary.json and tiles/ (auto-detects web/public/data)
        #[arg(short, long)]
        dir: Option<PathBuf>,
    },

    /// Bake an existing GeoJSON file directly into vector tiles (useful for demo datasets)
    Bake {
        /// Path to a GeoJSON FeatureCollection
        input: PathBuf,

        /// Output directory for tiles/ (auto-detects web/public/data)
        #[arg(short, long)]
        out: Option<PathBuf>,

        /// Maximum vector tile zoom level (default: 14)
        #[arg(long, default_value_t = 14)]
        max_zoom: u8,

        /// Output a single tracks.pmtiles file instead of a /tiles/{z}/{x}/{y}.pbf directory
        #[arg(long, default_value_t = false)]
        pmtiles: bool,
    },
}

/// Resolves the default data directory cleanly whether invoked from the repo root or `cli/`.
fn resolve_data_dir(explicit: Option<PathBuf>) -> PathBuf {
    if let Some(dir) = explicit {
        return dir;
    }
    if Path::new("web").is_dir() {
        return PathBuf::from("web/public/data");
    }
    if Path::new("../web").is_dir() {
        return PathBuf::from("../web/public/data");
    }
    PathBuf::from("web/public/data")
}

fn run_ingest_and_bake(
    input: &Path,
    user: &str,
    out: &Path,
    trim_meters: f64,
    visibility: &str,
    max_zoom: u8,
    pmtiles: bool,
    keep_geojson: bool,
    skip_tiles: bool,
) -> Result<()> {
    let started = Instant::now();
    let report = ingest_garmin_zip(&IngestOptions {
        input_zip: input,
        user,
        trim_meters,
        visibility,
        out_dir: out,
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
            out,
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

    Ok(())
}

fn main() -> Result<()> {
    let cli = Cli::parse();

    match cli.command {
        Commands::Auth { url, token } => {
            let pat = match token {
                Some(t) => t,
                None => rpassword::prompt_password("Personal Access Token (hidden): ")?,
            };
            let (username, path) = login_with_pat(&url, &pat)?;
            println!(
                "Authenticated as @{username} at {url} (saved to {})",
                path.display()
            );
        }

        Commands::Sync {
            input,
            privacy,
            out,
            max_zoom,
        } => {
            let cfg = load_config()?;
            let user = cfg.username.clone().unwrap_or_else(|| "me".to_string());
            let out_dir = resolve_data_dir(out);

            run_ingest_and_bake(
                &input,
                &user,
                &out_dir,
                privacy,
                "private",
                max_zoom,
                false,
                false,
                false,
            )?;

            let upload_started = Instant::now();
            let report = upload_dataset(&cfg, &out_dir)?;
            println!(
                "Uploaded {} .pbf tiles + summary.json to @{} ({} batches) in {:.2}s",
                report.tiles_uploaded,
                report.username,
                report.batches,
                upload_started.elapsed().as_secs_f64()
            );
        }

        Commands::Ingest {
            input,
            user,
            out,
            privacy,
            visibility,
            max_zoom,
            pmtiles,
            keep_geojson,
            skip_tiles,
        } => {
            let resolved_user = match user {
                Some(u) => u,
                None => match load_config().ok().and_then(|c| c.username) {
                    Some(u) => u,
                    None => bail!(
                        "missing --user (either pass `--user <name>` or run `otrails-edge auth` first)"
                    ),
                },
            };
            let out_dir = resolve_data_dir(out);
            run_ingest_and_bake(
                &input,
                &resolved_user,
                &out_dir,
                privacy,
                &visibility,
                max_zoom,
                pmtiles,
                keep_geojson,
                skip_tiles,
            )?;
        }

        Commands::Upload { dir } => {
            let started = Instant::now();
            let cfg = load_config()?;
            let data_dir = resolve_data_dir(dir);
            let report = upload_dataset(&cfg, &data_dir)?;
            println!(
                "Uploaded {} .pbf tiles + summary.json to @{} ({} batches) in {:.2}s",
                report.tiles_uploaded,
                report.username,
                report.batches,
                started.elapsed().as_secs_f64()
            );
        }

        Commands::Bake {
            input,
            out,
            max_zoom,
            pmtiles,
        } => {
            let started = Instant::now();
            let out_dir = resolve_data_dir(out);
            let format = if pmtiles {
                TileFormat::Pmtiles
            } else {
                TileFormat::Directory
            };
            let bake = bake_tiles(&input, None, &out_dir, format, max_zoom)?;
            println!(
                "Baked {} tile(s) ({}) into {} in {:.2}s",
                bake.tile_count,
                format_bytes(bake.total_bytes),
                bake.output_path.display(),
                started.elapsed().as_secs_f64()
            );
        }
    }

    Ok(())
}
