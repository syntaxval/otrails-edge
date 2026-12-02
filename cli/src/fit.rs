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
    pub total_elapsed_s: Option<f64>,
    pub elevation_gain_m: Option<f64>,
    pub elevation_loss_m: Option<f64>,
    pub min_elevation_m: Option<f64>,
    pub max_elevation_m: Option<f64>,
    pub avg_hr: Option<u16>,
    pub min_hr: Option<u16>,
    pub max_hr: Option<u16>,
    pub calories: Option<u32>,
    pub max_speed_mps: Option<f64>,
    pub avg_cadence: Option<u16>,
    pub max_cadence: Option<u16>,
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
    let mut total_elapsed_s: Option<f64> = None;
    let mut total_ascent_m: Option<f64> = None;
    let mut total_descent_m: Option<f64> = None;
    let mut min_altitude_m: Option<f64> = None;
    let mut max_altitude_m: Option<f64> = None;
    let mut avg_hr: Option<u16> = None;
    let mut min_hr: Option<u16> = None;
    let mut rec_min_hr: Option<u16> = None;
    let mut max_hr: Option<u16> = None;
    let mut calories: Option<u32> = None;
    let mut max_speed_mps: Option<f64> = None;
    let mut avg_cadence_raw: Option<u16> = None;
    let mut max_cadence_raw: Option<u16> = None;
    let mut is_running_cadence = false;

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
                        "total_timer_time" => {
                            if total_timer_s.is_none() {
                                total_timer_s = value_as_f64(field.value());
                            }
                        }
                        "total_elapsed_time" => {
                            if total_elapsed_s.is_none() {
                                total_elapsed_s = value_as_f64(field.value());
                            }
                        }
                        "total_ascent" => {
                            total_ascent_m = value_as_f64(field.value());
                        }
                        "total_descent" => {
                            total_descent_m = value_as_f64(field.value());
                        }
                        "enhanced_min_altitude" | "min_altitude" => {
                            if min_altitude_m.is_none() {
                                min_altitude_m = value_as_f64(field.value());
                            }
                        }
                        "enhanced_max_altitude" | "max_altitude" => {
                            if max_altitude_m.is_none() {
                                max_altitude_m = value_as_f64(field.value());
                            }
                        }
                        "avg_heart_rate" => {
                            if avg_hr.is_none() {
                                avg_hr = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 260)
                                    .map(|v| v as u16);
                            }
                        }
                        "min_heart_rate" => {
                            if min_hr.is_none() {
                                min_hr = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 260)
                                    .map(|v| v as u16);
                            }
                        }
                        "max_heart_rate" => {
                            if max_hr.is_none() {
                                max_hr = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 260)
                                    .map(|v| v as u16);
                            }
                        }
                        "total_calories" => {
                            if calories.is_none() {
                                calories = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v < 100_000)
                                    .map(|v| v as u32);
                            }
                        }
                        "enhanced_max_speed" | "max_speed" => {
                            if max_speed_mps.is_none() {
                                max_speed_mps = value_as_f64(field.value())
                                    .filter(|v| v.is_finite() && *v > 0.0);
                            }
                        }
                        "avg_running_cadence" => {
                            if avg_cadence_raw.is_none() {
                                if let Some(v) = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 300)
                                {
                                    avg_cadence_raw = Some(v as u16);
                                    is_running_cadence = true;
                                }
                            }
                        }
                        "avg_cadence" => {
                            if avg_cadence_raw.is_none() {
                                avg_cadence_raw = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 300)
                                    .map(|v| v as u16);
                            }
                        }
                        "max_running_cadence" => {
                            if max_cadence_raw.is_none() {
                                if let Some(v) = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 300)
                                {
                                    max_cadence_raw = Some(v as u16);
                                    is_running_cadence = true;
                                }
                            }
                        }
                        "max_cadence" => {
                            if max_cadence_raw.is_none() {
                                max_cadence_raw = value_as_i64(field.value())
                                    .filter(|&v| v > 0 && v <= 300)
                                    .map(|v| v as u16);
                            }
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
                        "heart_rate" => {
                            if let Some(hr) = value_as_i64(field.value())
                                .filter(|&v| v >= 30 && v <= 260)
                                .map(|v| v as u16)
                            {
                                rec_min_hr = Some(rec_min_hr.map_or(hr, |prev| prev.min(hr)));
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

    // Fall back to Record point altitudes if Session min/max altitude was absent
    let mut rec_min_ele: Option<f64> = None;
    let mut rec_max_ele: Option<f64> = None;
    for p in &points {
        if let Some(e) = p.ele.filter(|e| e.is_finite() && *e > -500.0 && *e < 9000.0) {
            rec_min_ele = Some(rec_min_ele.map_or(e, |prev| prev.min(e)));
            rec_max_ele = Some(rec_max_ele.map_or(e, |prev| prev.max(e)));
        }
    }

    // Garmin FIT stores running/walking cadence as single-foot strides/min; double to steps/min
    let is_foot_sport = sport
        .as_deref()
        .is_some_and(|s| s.contains("running") || s.contains("walking") || s.contains("hiking"));
    let scale_cadence = |c: u16| -> u16 {
        if (is_running_cadence || is_foot_sport) && c <= 120 {
            c * 2
        } else {
            c
        }
    };
    let avg_cadence = avg_cadence_raw.map(scale_cadence);
    let max_cadence = max_cadence_raw.map(scale_cadence);

    Ok(Some(ParsedFitTrack {
        start_time_ms: start_time_ms.or(first_record_ts),
        sport,
        total_distance_m,
        total_timer_s: total_timer_s.or(total_elapsed_s),
        total_elapsed_s,
        elevation_gain_m: total_ascent_m,
        elevation_loss_m: total_descent_m,
        min_elevation_m: min_altitude_m.or(rec_min_ele),
        max_elevation_m: max_altitude_m.or(rec_max_ele),
        avg_hr,
        min_hr: min_hr.or(rec_min_hr),
        max_hr,
        calories,
        max_speed_mps,
        avg_cadence,
        max_cadence,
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
