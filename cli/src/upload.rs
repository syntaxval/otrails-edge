use std::fs;
use std::path::Path;

use anyhow::{bail, Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::auth::CliConfig;

const BATCH_SIZE: usize = 40;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TileUploadItem {
    z: i32,
    x: i32,
    y: i32,
    data_base64: String,
}

#[derive(Debug, Serialize)]
struct UploadPayload<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    clear: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<&'a Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tiles: Option<&'a [TileUploadItem]>,
}

#[derive(Debug, Deserialize)]
struct UploadResponse {
    user: String,
}

pub struct UploadReport {
    pub username: String,
    pub tiles_uploaded: usize,
    pub batches: usize,
}

fn collect_tiles(tiles_root: &Path) -> Result<Vec<TileUploadItem>> {
    let mut items = Vec::new();
    if !tiles_root.exists() {
        return Ok(items);
    }

    for z_entry in fs::read_dir(tiles_root)? {
        let z_entry = z_entry?;
        if !z_entry.path().is_dir() {
            continue;
        }
        let Ok(z) = z_entry.file_name().to_string_lossy().parse::<i32>() else {
            continue;
        };

        for x_entry in fs::read_dir(z_entry.path())? {
            let x_entry = x_entry?;
            if !x_entry.path().is_dir() {
                continue;
            }
            let Ok(x) = x_entry.file_name().to_string_lossy().parse::<i32>() else {
                continue;
            };

            for y_entry in fs::read_dir(x_entry.path())? {
                let y_entry = y_entry?;
                let path = y_entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("pbf") {
                    continue;
                }
                let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                    continue;
                };
                let Ok(y) = stem.parse::<i32>() else {
                    continue;
                };
                let bytes = fs::read(&path)?;
                items.push(TileUploadItem {
                    z,
                    x,
                    y,
                    data_base64: BASE64.encode(bytes),
                });
            }
        }
    }

    Ok(items)
}

pub fn upload_dataset(cfg: &CliConfig, data_dir: &Path) -> Result<UploadReport> {
    let summary_path = data_dir.join("summary.json");
    let summary_bytes = fs::read(&summary_path)
        .with_context(|| format!("missing {} — run `otrails-edge ingest` first", summary_path.display()))?;
    let summary: Value = serde_json::from_slice(&summary_bytes)?;

    let tiles = collect_tiles(&data_dir.join("tiles"))?;
    let total_tiles = tiles.len();

    let client = Client::new();
    let endpoint = format!("{}/api/upload", cfg.url.trim_end_matches('/'));
    let mut username = String::new();
    let mut batches = 0usize;

    if tiles.is_empty() {
        let res = client
            .post(&endpoint)
            .bearer_auth(&cfg.token)
            .json(&UploadPayload {
                clear: Some(true),
                summary: Some(&summary),
                tiles: None,
            })
            .send()?;
        if !res.status().is_success() {
            let status = res.status();
            let text = res.text().unwrap_or_default();
            bail!("upload failed (HTTP {status}): {text}");
        }
        let body: UploadResponse = res.json()?;
        username = body.user;
        batches = 1;
    } else {
        let chunks: Vec<&[TileUploadItem]> = tiles.chunks(BATCH_SIZE).collect();
        let num_chunks = chunks.len();
        for (idx, chunk) in chunks.into_iter().enumerate() {
            let is_first = idx == 0;
            let is_last = idx + 1 == num_chunks;
            let res = client
                .post(&endpoint)
                .bearer_auth(&cfg.token)
                .json(&UploadPayload {
                    clear: if is_first { Some(true) } else { None },
                    summary: if is_last { Some(&summary) } else { None },
                    tiles: Some(chunk),
                })
                .send()
                .with_context(|| format!("failed uploading batch {}/{}", idx + 1, num_chunks))?;

            if !res.status().is_success() {
                let status = res.status();
                let text = res.text().unwrap_or_default();
                bail!("upload failed on batch {}/{num_chunks} (HTTP {status}): {text}", idx + 1);
            }
            let body: UploadResponse = res.json()?;
            username = body.user;
            batches += 1;
        }
    }

    Ok(UploadReport {
        username,
        tiles_uploaded: total_tiles,
        batches,
    })
}
