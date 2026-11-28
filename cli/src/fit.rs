use anyhow::Result;
use fitparser::profile::MesgNum;
use fitparser::Value;

use crate::models::TrackPoint;

const SEMICIRCLE_TO_DEG: f64 = 180.0 / 2_147_483_648.0;

#[derive(Debug, Clone)]
pub struct ParsedFitTrack {
    pub start_time_ms: Option<i64>,
    pub sport: Option<String>,
    pub total_distance_m: Option<f64>,
    pub total_timer_s: Option<f64>,
    pub elevation_gain_m: Option<f64>,
    pub points: Vec<TrackPoint>,
}

/// Converts Garmin FIT semicircle coordinates to WGS84 decimal degrees.
pub fn semicircles_to_degrees(sc: i64) -> f64 {
    (sc as f64) * SEMICIRCLE_TO_DEG
}

fn value_as_i64(v: &Value) -> Option<i64> {
    match *v {
        Value::SInt8(x) => Some(x as i64),
        Value::UInt8(x) => Some(x as i64),
        Value::SInt16(x) => Some(x as i64),
        Value::UInt16(x) => Some(x as i64),
        Value::SInt32(x) => Some(x as i64),
        Value::UInt32(x) => Some(x as i64),
        Value::SInt64(x) => Some(x),
        Value::UInt64(x) => i64::try_from(x).ok(),
        _ => None,
    }
}

fn value_as_f64(v: &Value) -> Option<f64> {
    match *v {
        Value::Float32(x) => Some(x as f64),
        Value::Float64(x) => Some(x),
        _ => value_as_i64(v).map(|x| x as f64),
    }
}

fn value_as_timestamp_ms(v: &Value) -> Option<i64> {
    match v {
        Value::Timestamp(dt) => Some(dt.timestamp_millis()),
        _ => None,
    }
}

/// Parses raw bytes of a `.fit` file and extracts a GPS track if present.
/// Returns `Ok(None)` for non-activity or indoor files without GPS coordinates.
pub fn parse_fit_bytes(bytes: &[u8]) -> Result<Option<ParsedFitTrack>> {
    let records = fitparser::from_bytes(bytes)?;

    let mut points = Vec::new();
    let mut start_time_ms: Option<i64> = None;
    let mut first_record_ts: Option<i64> = None;
    let mut sport: Option<String> = None;
    let mut total_distance_m: Option<f64> = None;
    let mut total_timer_s: Option<f64> = None;
    let mut total_ascent_m: Option<f64> = None;

    for record in records {
        match record.kind() {
            MesgNum::Session => {
                for field in record.fields() {
                    match field.name() {
                        "start_time" => {
                            if start_time_ms.is_none() {
                                start_time_ms = value_as_timestamp_ms(field.value());
                            }
                        }
                        "sport" => {
                            if sport.is_none() {
                                sport = Some(field.value().to_string().to_lowercase());
                            }
                        }
                        "total_distance" => {
                            total_distance_m = value_as_f64(field.value());
                        }
                        "total_timer_time" | "total_elapsed_time" => {
                            if total_timer_s.is_none() {
                                total_timer_s = value_as_f64(field.value());
                            }
                        }
                        "total_ascent" => {
                            total_ascent_m = value_as_f64(field.value());
                        }
                        _ => {}
                    }
                }
            }
            MesgNum::Record => {
                let mut lat_sc: Option<i64> = None;
                let mut lon_sc: Option<i64> = None;
                let mut ele: Option<f64> = None;

                for field in record.fields() {
                    match field.name() {
                        "position_lat" => lat_sc = value_as_i64(field.value()),
                        "position_long" => lon_sc = value_as_i64(field.value()),
                        "enhanced_altitude" | "altitude" => {
                            if ele.is_none() {
                                ele = value_as_f64(field.value());
                            }
                        }
                        "timestamp" => {
                            if first_record_ts.is_none() {
                                first_record_ts = value_as_timestamp_ms(field.value());
                            }
                        }
                        _ => {}
                    }
                }

                if let (Some(lat_raw), Some(lon_raw)) = (lat_sc, lon_sc) {
                    let lat = semicircles_to_degrees(lat_raw);
                    let lon = semicircles_to_degrees(lon_raw);
                    if lat.is_finite()
                        && lon.is_finite()
                        && (-90.0..=90.0).contains(&lat)
                        && (-180.0..=180.0).contains(&lon)
                    {
                        points.push(TrackPoint { lon, lat, ele });
                    }
                }
            }
            _ => {}
        }
    }

    if points.len() < 2 {
        return Ok(None);
    }

    Ok(Some(ParsedFitTrack {
        start_time_ms: start_time_ms.or(first_record_ts),
        sport,
        total_distance_m,
        total_timer_s,
        elevation_gain_m: total_ascent_m,
        points,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semicircles_conversion_matches_berlin_coords() {
        // 52.52° N in semicircles ≈ 626_622_400
        let deg = semicircles_to_degrees(626_622_400);
        assert!((deg - 52.523).abs() < 0.01, "got {deg}");
    }

    #[test]
    fn semicircles_conversion_poles_and_zero() {
        assert_eq!(semicircles_to_degrees(0), 0.0);
        assert!((semicircles_to_degrees(1_073_741_824) - 90.0).abs() < 1e-9);
        assert!((semicircles_to_degrees(-1_073_741_824) + 90.0).abs() < 1e-9);
    }
}
