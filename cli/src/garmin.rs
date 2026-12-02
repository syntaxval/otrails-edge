use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Cursor, Read};
use std::path::Path;

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use country_boundaries::{CountryBoundaries, LatLon, BOUNDARIES_ODBL_360X180};
use rayon::prelude::*;
use serde::Deserialize;
use zip::ZipArchive;

use crate::dwell::{split_moving_and_dwell, DWELL_MIN_POINTS, DWELL_RADIUS_METERS};
use crate::fit::{parse_fit_bytes, ParsedFitTrack};
use crate::models::{
    compute_bbox, merge_bboxes, ActivityProperties, ActivitySummary, DatasetSummary,
    GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry, GeoJsonPoint,
    GeoJsonPointCollection, GeoJsonPointFeature, PointProperties,
};
use crate::trim::{track_distance_meters, trim_track};

#[derive(Debug, Deserialize)]
struct SummarizedActivitiesWrapper {
    #[serde(rename = "summarizedActivitiesExport")]
    activities: Vec<GarminSummaryActivity>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GarminSummaryActivity {
    pub activity_id: u64,
    pub name: Option<String>,
    pub activity_type: Option<String>,
    pub start_time_gmt: Option<f64>,
    pub begin_timestamp: Option<i64>,
    /// Garmin summarizedActivities stores distance in centimeters.
    pub distance: Option<f64>,
    /// Garmin summarizedActivities stores duration in milliseconds.
    pub duration: Option<f64>,
    /// Garmin summarizedActivities stores elapsedDuration in milliseconds.
    pub elapsed_duration: Option<f64>,
    /// Garmin summarizedActivities stores elevationGain in centimeters.
    pub elevation_gain: Option<f64>,
    /// Garmin summarizedActivities stores elevationLoss in centimeters.
    pub elevation_loss: Option<f64>,
    /// Garmin summarizedActivities stores minElevation in centimeters.
    pub min_elevation: Option<f64>,
    /// Garmin summarizedActivities stores maxElevation in centimeters.
    pub max_elevation: Option<f64>,
    pub avg_hr: Option<f64>,
    pub min_hr: Option<f64>,
    pub max_hr: Option<f64>,
    pub calories: Option<f64>,
}

impl GarminSummaryActivity {
    pub fn start_time_ms(&self) -> Option<i64> {
        self.begin_timestamp
            .or_else(|| self.start_time_gmt.map(|v| v as i64))
    }

    pub fn distance_meters(&self) -> Option<f64> {
        self.distance.map(|cm| cm / 100.0)
    }

    pub fn duration_seconds(&self) -> Option<f64> {
        self.duration.map(|ms| ms / 1000.0)
    }

    pub fn elapsed_duration_seconds(&self) -> Option<f64> {
        self.elapsed_duration.map(|ms| ms / 1000.0)
    }

    pub fn elevation_gain_meters(&self) -> Option<f64> {
        self.elevation_gain.map(|cm| cm / 100.0)
    }

    pub fn elevation_loss_meters(&self) -> Option<f64> {
        self.elevation_loss.map(|cm| cm / 100.0)
    }

    pub fn min_elevation_meters(&self) -> Option<f64> {
        self.min_elevation.map(|cm| cm / 100.0)
    }

    pub fn max_elevation_meters(&self) -> Option<f64> {
        self.max_elevation.map(|cm| cm / 100.0)
    }

    pub fn avg_hr_u16(&self) -> Option<u16> {
        self.avg_hr
            .filter(|v| v.is_finite() && *v > 0.0 && *v <= 260.0)
            .map(|v| v.round() as u16)
    }

    pub fn min_hr_u16(&self) -> Option<u16> {
        self.min_hr
            .filter(|v| v.is_finite() && *v > 0.0 && *v <= 260.0)
            .map(|v| v.round() as u16)
    }

    pub fn max_hr_u16(&self) -> Option<u16> {
        self.max_hr
            .filter(|v| v.is_finite() && *v > 0.0 && *v <= 260.0)
            .map(|v| v.round() as u16)
    }

    pub fn calories_u32(&self) -> Option<u32> {
        self.calories
            .filter(|v| v.is_finite() && *v > 0.0 && *v < 100_000.0)
            .map(|v| v.round() as u32)
    }
}

/// Samples up to `max_samples` evenly spaced elevation values (rounded integer meters)
/// from a track's points for lightweight sparkline rendering.
pub fn sample_elevation_profile(
    points: &[crate::models::TrackPoint],
    max_samples: usize,
) -> Option<Vec<i32>> {
    let eles: Vec<f64> = points
        .iter()
        .filter_map(|p| p.ele.filter(|e| e.is_finite() && *e > -500.0 && *e < 9000.0))
        .collect();

    if eles.len() < 4 || max_samples < 2 {
        return None;
    }

    if eles.len() <= max_samples {
        return Some(eles.into_iter().map(|e| e.round() as i32).collect());
    }

    let last = eles.len() - 1;
    let mut out = Vec::with_capacity(max_samples);
    for i in 0..max_samples {
        let idx = (i * last) / (max_samples - 1);
        out.push(eles[idx].round() as i32);
    }
    Some(out)
}

pub struct IngestOptions<'a> {
    pub input_zip: &'a Path,
    pub user: &'a str,
    pub trim_meters: f64,
    pub visibility: &'a str,
    pub out_dir: &'a Path,
}

pub struct IngestReport {
    pub fit_files_scanned: usize,
    pub gps_tracks_found: usize,
    pub tracks_written: usize,
    pub tracks_skipped_short: usize,
    pub total_distance_m: f64,
    pub geojson_path: std::path::PathBuf,
    pub points_geojson_path: std::path::PathBuf,
    pub summary_path: std::path::PathBuf,
}

pub fn parse_summarized_activities_json(json_bytes: &[u8]) -> Result<Vec<GarminSummaryActivity>> {
    let wrappers: Vec<SummarizedActivitiesWrapper> =
        serde_json::from_slice(json_bytes).context("failed to parse summarizedActivities.json")?;
    Ok(wrappers
        .into_iter()
        .flat_map(|w| w.activities)
        .collect())
}

fn match_summary<'a>(
    track: &ParsedFitTrack,
    summaries: &'a [GarminSummaryActivity],
) -> Option<&'a GarminSummaryActivity> {
    let ts = track.start_time_ms?;
    const MAX_DIFF_MS: i64 = 120_000;

    summaries
        .iter()
        .filter_map(|s| {
            let diff = (s.start_time_ms()? - ts).abs();
            if diff <= MAX_DIFF_MS {
                Some((diff, s))
            } else {
                None
            }
        })
        .min_by_key(|(diff, _)| *diff)
        .map(|(_, s)| s)
}

fn format_iso_utc(ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(ms)
        .map(|dt| dt.to_rfc3339())
        .unwrap_or_else(|| "1970-01-01T00:00:00Z".to_string())
}

pub fn ingest_garmin_zip(opts: &IngestOptions<'_>) -> Result<IngestReport> {
    let file = File::open(opts.input_zip)
        .with_context(|| format!("failed to open {}", opts.input_zip.display()))?;
    let mut outer = ZipArchive::new(file)?;

    let mut summaries: Vec<GarminSummaryActivity> = Vec::new();
    let mut raw_fit_blobs: Vec<(String, Vec<u8>)> = Vec::new();

    for i in 0..outer.len() {
        let mut entry = outer.by_index(i)?;
        let name = entry.name().to_string();

        if name.ends_with("summarizedActivities.json") {
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            summaries.extend(parse_summarized_activities_json(&buf)?);
        } else if name.contains("DI-Connect-Uploaded-Files") && name.ends_with(".zip") {
            let mut nested_bytes = Vec::with_capacity(entry.size() as usize);
            entry.read_to_end(&mut nested_bytes)?;

            let mut inner = ZipArchive::new(Cursor::new(nested_bytes))?;
            for j in 0..inner.len() {
                let mut f = inner.by_index(j)?;
                let fname = f.name().to_string();
                if fname.to_ascii_lowercase().ends_with(".fit") {
                    let mut buf = Vec::with_capacity(f.size() as usize);
                    f.read_to_end(&mut buf)?;
                    raw_fit_blobs.push((fname, buf));
                }
            }
        }
    }

    let fit_files_scanned = raw_fit_blobs.len();

    // Parse all .fit files in parallel across CPU cores; non-GPS wellness files return None.
    let parsed_tracks: Vec<(String, ParsedFitTrack)> = raw_fit_blobs
        .into_par_iter()
        .filter_map(|(fname, bytes)| match parse_fit_bytes(&bytes) {
            Ok(Some(track)) => Some((fname, track)),
            _ => None,
        })
        .collect();

    let gps_tracks_found = parsed_tracks.len();

    let boundaries = CountryBoundaries::from_reader(BOUNDARIES_ODBL_360X180)
        .context("failed to load embedded country boundaries")?;

    let mut features: Vec<GeoJsonFeature> = Vec::new();
    let mut point_features: Vec<GeoJsonPointFeature> = Vec::new();
    let mut activity_summaries: Vec<ActivitySummary> = Vec::new();
    let mut tracks_skipped_short = 0usize;
    let mut total_distance_m = 0.0_f64;
    let mut total_duration_s = 0.0_f64;
    let mut global_bbox: Option<[f64; 4]> = None;
    let mut activity_types_set: BTreeSet<String> = BTreeSet::new();
    let mut countries_set: BTreeSet<String> = BTreeSet::new();

    for (idx, (fname, track)) in parsed_tracks.into_iter().enumerate() {
        let trimmed = trim_track(&track.points, opts.trim_meters);
        if trimmed.len() < 2 {
            tracks_skipped_short += 1;
            continue;
        }

        let Some(bbox) = compute_bbox(&trimmed) else {
            continue;
        };

        let mid = &trimmed[trimmed.len() / 2];
        let country = LatLon::new(mid.lat, mid.lon).ok().and_then(|ll| {
            boundaries
                .ids(ll)
                .into_iter()
                .find(|id| id.len() == 2)
                .map(|id| id.to_string())
        });
        if let Some(ref c) = country {
            countries_set.insert(c.clone());
        }

        let matched = match_summary(&track, &summaries);
        let id = matched
            .map(|m| m.activity_id.to_string())
            .unwrap_or_else(|| format!("fit-{idx}-{}", fname.trim_end_matches(".fit")));
        let name = matched
            .and_then(|m| m.name.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Untitled Activity".to_string());
        let activity_type = matched
            .and_then(|m| m.activity_type.clone())
            .or(track.sport.clone())
            .unwrap_or_else(|| "other".to_string());
        let start_ms = matched
            .and_then(|m| m.start_time_ms())
            .or(track.start_time_ms)
            .unwrap_or(0);
        let start_time = format_iso_utc(start_ms);

        let distance_m = matched
            .and_then(|m| m.distance_meters())
            .or(track.total_distance_m)
            .unwrap_or_else(|| track_distance_meters(&track.points));
        let duration_s = matched
            .and_then(|m| m.duration_seconds())
            .or(track.total_timer_s)
            .unwrap_or(0.0);
        let elevation_gain_m = matched
            .and_then(|m| m.elevation_gain_meters())
            .or(track.elevation_gain_m);
        let elevation_loss_m = track
            .elevation_loss_m
            .or_else(|| matched.and_then(|m| m.elevation_loss_meters()));
        let min_elevation_m = track
            .min_elevation_m
            .or_else(|| matched.and_then(|m| m.min_elevation_meters()));
        let max_elevation_m = track
            .max_elevation_m
            .or_else(|| matched.and_then(|m| m.max_elevation_meters()));
        let elevation_profile = sample_elevation_profile(&trimmed, 24);
        let avg_hr = track
            .avg_hr
            .or_else(|| matched.and_then(|m| m.avg_hr_u16()));
        let min_hr = track
            .min_hr
            .or_else(|| matched.and_then(|m| m.min_hr_u16()));
        let max_hr = track
            .max_hr
            .or_else(|| matched.and_then(|m| m.max_hr_u16()));
        let calories = track
            .calories
            .or_else(|| matched.and_then(|m| m.calories_u32()));
        let elapsed_duration_s = track
            .total_elapsed_s
            .or_else(|| matched.and_then(|m| m.elapsed_duration_seconds()));
        let max_speed_mps = track.max_speed_mps;
        let avg_cadence = track.avg_cadence;
        let max_cadence = track.max_cadence;

        total_distance_m += distance_m;
        total_duration_s += duration_s;
        global_bbox = Some(merge_bboxes(global_bbox, bbox));
        activity_types_set.insert(activity_type.clone());

        // Court sports (e.g. tennis) render entirely as heatmap; normal tracks split out
        // stationary/jittery dwell clusters (e.g. sitting in a cafe or mall) into heatmap points.
        let is_court_sport = activity_type.contains("tennis");
        let (moving_segments, dwell_points) = if is_court_sport {
            (Vec::new(), trimmed.clone())
        } else {
            let split = split_moving_and_dwell(&trimmed, DWELL_RADIUS_METERS, DWELL_MIN_POINTS);
            (split.moving_segments, split.dwell_points)
        };

        for p in &dwell_points {
            point_features.push(GeoJsonPointFeature {
                kind: "Feature",
                properties: PointProperties {
                    id: id.clone(),
                    user: opts.user.to_string(),
                    activity_type: activity_type.clone(),
                    country: country.clone(),
                },
                geometry: GeoJsonPoint {
                    kind: "Point",
                    coordinates: [p.lon, p.lat],
                },
            });
        }

        if !moving_segments.is_empty() {
            let geometry = if moving_segments.len() == 1 {
                GeoJsonGeometry::LineString {
                    coordinates: moving_segments[0]
                        .iter()
                        .map(|p| [p.lon, p.lat])
                        .collect(),
                }
            } else {
                GeoJsonGeometry::MultiLineString {
                    coordinates: moving_segments
                        .iter()
                        .map(|seg| seg.iter().map(|p| [p.lon, p.lat]).collect())
                        .collect(),
                }
            };

            features.push(GeoJsonFeature {
                kind: "Feature",
                properties: ActivityProperties {
                    id: id.clone(),
                    user: opts.user.to_string(),
                    name: name.clone(),
                    activity_type: activity_type.clone(),
                    country: country.clone(),
                    start_time: start_time.clone(),
                    distance_m: (distance_m * 10.0).round() / 10.0,
                    duration_s: duration_s.round(),
                    elevation_gain_m: elevation_gain_m.map(|e| (e * 10.0).round() / 10.0),
                    visibility: opts.visibility.to_string(),
                },
                geometry,
            });
        }

        activity_summaries.push(ActivitySummary {
            id,
            user: opts.user.to_string(),
            name,
            activity_type,
            country,
            start_time,
            distance_m: (distance_m * 10.0).round() / 10.0,
            duration_s: duration_s.round(),
            elevation_gain_m: elevation_gain_m.map(|e| (e * 10.0).round() / 10.0),
            elevation_loss_m: elevation_loss_m.map(|e| (e * 10.0).round() / 10.0),
            min_elevation_m: min_elevation_m.map(|e| (e * 10.0).round() / 10.0),
            max_elevation_m: max_elevation_m.map(|e| (e * 10.0).round() / 10.0),
            elevation_profile,
            avg_hr,
            min_hr,
            max_hr,
            calories,
            elapsed_duration_s: elapsed_duration_s.map(|e| e.round()),
            max_speed_mps: max_speed_mps.map(|s| (s * 100.0).round() / 100.0),
            avg_cadence,
            max_cadence,
            point_count: trimmed.len(),
            trimmed_meters: opts.trim_meters,
            visibility: opts.visibility.to_string(),
            bbox,
        });
    }

    // Sort newest first
    activity_summaries.sort_by(|a, b| b.start_time.cmp(&a.start_time));

    fs::create_dir_all(opts.out_dir)
        .with_context(|| format!("failed to create output dir {}", opts.out_dir.display()))?;

    let geojson_path = opts.out_dir.join("tracks.geojson");
    let points_geojson_path = opts.out_dir.join("points.geojson");
    let summary_path = opts.out_dir.join("summary.json");

    let collection = GeoJsonFeatureCollection {
        kind: "FeatureCollection",
        features,
    };
    let points_collection = GeoJsonPointCollection {
        kind: "FeatureCollection",
        features: point_features,
    };
    let summary = DatasetSummary {
        generated_at: Utc::now().to_rfc3339(),
        total_activities: activity_summaries.len(),
        total_distance_m: (total_distance_m * 10.0).round() / 10.0,
        total_duration_s: total_duration_s.round(),
        bbox: global_bbox,
        users: vec![opts.user.to_string()],
        activity_types: activity_types_set.into_iter().collect(),
        countries: countries_set.into_iter().collect(),
        activities: activity_summaries,
    };

    fs::write(&geojson_path, serde_json::to_vec(&collection)?)?;
    fs::write(&points_geojson_path, serde_json::to_vec(&points_collection)?)?;
    fs::write(&summary_path, serde_json::to_vec(&summary)?)?;

    Ok(IngestReport {
        fit_files_scanned,
        gps_tracks_found,
        tracks_written: summary.total_activities,
        tracks_skipped_short,
        total_distance_m,
        geojson_path,
        points_geojson_path,
        summary_path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_garmin_summary_and_converts_units() {
        let sample = br#"[{
            "summarizedActivitiesExport": [{
                "activityId": 123456789,
                "name": "Morning Park Run",
                "activityType": "running",
                "distance": 158740.0,
                "duration": 2598402.0,
                "elevationGain": 4200.0,
                "beginTimestamp": 1700000000000
            }]
        }]"#;

        let acts = parse_summarized_activities_json(sample).unwrap();
        assert_eq!(acts.len(), 1);
        let a = &acts[0];
        assert_eq!(a.activity_id, 123456789);
        assert!((a.distance_meters().unwrap() - 1587.4).abs() < 1e-6);
        assert!((a.duration_seconds().unwrap() - 2598.402).abs() < 1e-6);
        assert!((a.elevation_gain_meters().unwrap() - 42.0).abs() < 1e-6);
    }
}
