use std::path::PathBuf;
use std::time::Instant;

use anyhow::Result;
use clap::{Parser, Subcommand};

use otrails_edge::garmin::{ingest_garmin_zip, IngestOptions};

#[derive(Parser)]
#[command(name = "otrails-edge", version, about = "Fast Garmin trail parser and tile baker")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Parse a Garmin Connect export .zip into tracks.geojson and summary.json
    Ingest {
        /// Path to the Garmin export .zip archive
        #[arg(short, long)]
        input: PathBuf,

        /// Short user identifier attached to each track (e.g. "igor")
        #[arg(short, long)]
        user: String,

        /// Output directory for tracks.geojson and summary.json
        #[arg(short, long, default_value = "../web/public/data")]
        out: PathBuf,

        /// Trim N meters from the start and end of every track for privacy (0 = full track)
        #[arg(long, default_value_t = 0.0)]
        trim_meters: f64,

        /// Default visibility tag for tracks (private | shared | public)
        #[arg(long, default_value = "private")]
        visibility: String,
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
                "Scanned {} .fit files -> {} GPS tracks found ({} written, {} skipped as shorter than trim) in {:.2}s",
                report.fit_files_scanned,
                report.gps_tracks_found,
                report.tracks_written,
                report.tracks_skipped_short,
                started.elapsed().as_secs_f64()
            );
            println!(
                "Total distance: {:.1} km",
                report.total_distance_m / 1000.0
            );
            println!("GeoJSON: {}", report.geojson_path.display());
            println!("Summary: {}", report.summary_path.display());
        }
    }

    Ok(())
}
