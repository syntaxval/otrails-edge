use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{bail, Context, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TileFormat {
    /// Static /tiles/{z}/{x}/{y}.pbf directory (works on Cloudflare Pages free tier without R2).
    Directory,
    /// Single tracks.pmtiles archive (for R2, Netlify, GitHub Pages, or local testing).
    Pmtiles,
}

#[derive(Debug, Clone)]
pub struct BakeReport {
    pub format: TileFormat,
    pub tile_count: usize,
    pub total_bytes: u64,
    pub output_path: PathBuf,
}

fn count_pbf_files(dir: &Path) -> Result<(usize, u64)> {
    let mut count = 0usize;
    let mut bytes = 0u64;

    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_dir() {
            let (c, b) = count_pbf_files(&path)?;
            count += c;
            bytes += b;
        } else if path.extension().and_then(|e| e.to_str()) == Some("pbf") {
            count += 1;
            bytes += entry.metadata()?.len();
        }
    }

    Ok((count, bytes))
}

/// Invokes `felt/tippecanoe` to bake GeoJSON layer(s) into MVT vector tiles.
/// Always bakes `tracks` from `tracks_geojson`, and optionally bakes a `points` layer for heatmaps.
pub fn bake_tiles(
    tracks_geojson: &Path,
    points_geojson: Option<&Path>,
    out_dir: &Path,
    format: TileFormat,
    max_zoom: u8,
) -> Result<BakeReport> {
    fs::create_dir_all(out_dir)
        .with_context(|| format!("failed to create output dir {}", out_dir.display()))?;

    let mut cmd = Command::new("tippecanoe");
    let output_path = match format {
        TileFormat::Directory => {
            let tiles_dir = out_dir.join("tiles");
            cmd.arg("--output-to-directory")
                .arg(&tiles_dir)
                .arg("--no-tile-compression");
            tiles_dir
        }
        TileFormat::Pmtiles => {
            let pm = out_dir.join("tracks.pmtiles");
            cmd.arg("--output").arg(&pm);
            pm
        }
    };

    cmd.arg("--force")
        .arg("--minimum-zoom=0")
        .arg(format!("--maximum-zoom={max_zoom}"))
        .arg("--drop-densest-as-needed")
        .arg("--extend-zooms-if-still-dropping")
        .arg("--quiet")
        .arg("-L")
        .arg(format!("tracks:{}", tracks_geojson.display()));

    if let Some(pts) = points_geojson {
        cmd.arg("-L").arg(format!("points:{}", pts.display()));
    }

    let output = cmd.output().context(
        "failed to run `tippecanoe` — install felt/tippecanoe first (e.g. `brew install tippecanoe`)",
    )?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        bail!("tippecanoe exited with {}: {}", output.status, stderr.trim());
    }

    let (tile_count, total_bytes) = match format {
        TileFormat::Directory => count_pbf_files(&output_path)?,
        TileFormat::Pmtiles => (1, fs::metadata(&output_path)?.len()),
    };

    Ok(BakeReport {
        format,
        tile_count,
        total_bytes,
        output_path,
    })
}

pub fn format_bytes(bytes: u64) -> String {
    if bytes >= 1024 * 1024 {
        format!("{:.2} MB", bytes as f64 / (1024.0 * 1024.0))
    } else if bytes >= 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else {
        format!("{bytes} B")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_byte_sizes_human_readably() {
        assert_eq!(format_bytes(512), "512 B");
        assert_eq!(format_bytes(2048), "2.0 KB");
        assert_eq!(format_bytes(1_572_864), "1.50 MB");
    }
}
