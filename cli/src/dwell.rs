use crate::models::TrackPoint;
use crate::trim::haversine_meters;

// Tweak stationary/cafe dwell detection thresholds here:
/// Maximum distance (meters) from cluster centroid to count as staying in one spot.
/// Smaller = stricter (only very tight stops count).
pub const DWELL_RADIUS_METERS: f64 = 28.0;
/// Minimum consecutive GPS points inside `DWELL_RADIUS_METERS` before converting to a heatmap.
/// Higher = stricter (e.g. 120 points ≈ 2+ min at 1s GPS, or ~5-10 min on Garmin Smart Recording).
pub const DWELL_MIN_POINTS: usize = 120;

pub struct SplitTrack {
    /// Clean moving trail segments (rendered as vector lines).
    pub moving_segments: Vec<Vec<TrackPoint>>,
    /// Stationary / jittery dwell points (e.g. sitting in a cafe, mall, or court sport -> rendered as heatmap).
    pub dwell_points: Vec<TrackPoint>,
}

/// Splits a GPS track into clean moving segments and stationary/jittery "dwell" clusters.
///
/// Any contiguous run of at least `min_points` points that stay within `radius_m` meters of
/// their running centroid is classified as a dwell cluster (cafe/mall/indoor GPS drift) and
/// routed to `dwell_points` (for heatmap rendering) instead of creating a tangled line scribble.
pub fn split_moving_and_dwell(
    points: &[TrackPoint],
    radius_m: f64,
    min_points: usize,
) -> SplitTrack {
    if points.len() < min_points {
        return SplitTrack {
            moving_segments: if points.len() >= 2 {
                vec![points.to_vec()]
            } else {
                Vec::new()
            },
            dwell_points: Vec::new(),
        };
    }

    let n = points.len();
    let mut is_dwell = vec![false; n];
    let mut i = 0;

    while i < n {
        let mut sum_lat = points[i].lat;
        let mut sum_lon = points[i].lon;
        let mut j = i + 1;

        while j < n {
            let count = (j - i) as f64;
            let centroid = TrackPoint {
                lat: sum_lat / count,
                lon: sum_lon / count,
                ele: None,
            };
            if haversine_meters(&centroid, &points[j]) <= radius_m {
                sum_lat += points[j].lat;
                sum_lon += points[j].lon;
                j += 1;
            } else {
                break;
            }
        }

        if j - i >= min_points {
            for flag in &mut is_dwell[i..j] {
                *flag = true;
            }
            i = j;
        } else {
            i += 1;
        }
    }

    let mut moving_segments: Vec<Vec<TrackPoint>> = Vec::new();
    let mut current_seg: Vec<TrackPoint> = Vec::new();
    let mut dwell_points: Vec<TrackPoint> = Vec::new();

    for (idx, p) in points.iter().enumerate() {
        if is_dwell[idx] {
            if current_seg.len() >= 2 {
                moving_segments.push(std::mem::take(&mut current_seg));
            } else {
                current_seg.clear();
            }
            dwell_points.push(p.clone());
        } else {
            current_seg.push(p.clone());
        }
    }
    if current_seg.len() >= 2 {
        moving_segments.push(current_seg);
    }

    SplitTrack {
        moving_segments,
        dwell_points,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pt(lon: f64, lat: f64) -> TrackPoint {
        TrackPoint {
            lon,
            lat,
            ele: None,
        }
    }

    #[test]
    fn clean_walk_has_no_dwell_points() {
        // 20 points moving ~55m per step along latitude
        let pts: Vec<TrackPoint> = (0..20)
            .map(|i| pt(13.0, 52.0 + (i as f64) * 0.0005))
            .collect();
        let res = split_moving_and_dwell(&pts, 35.0, 15);
        assert_eq!(res.moving_segments.len(), 1);
        assert_eq!(res.moving_segments[0].len(), 20);
        assert!(res.dwell_points.is_empty());
    }

    #[test]
    fn walk_ending_in_cafe_jitter_splits_cleanly() {
        let mut pts: Vec<TrackPoint> = (0..15)
            .map(|i| pt(13.0, 52.0 + (i as f64) * 0.0005))
            .collect();
        // Add 25 jittery cafe points within ~10m of the final location
        let cafe_lat = pts.last().unwrap().lat;
        let cafe_lon = pts.last().unwrap().lon;
        for k in 0..25 {
            let offset = if k % 2 == 0 { 0.00005 } else { -0.00005 };
            pts.push(pt(cafe_lon + offset, cafe_lat - offset));
        }

        let res = split_moving_and_dwell(&pts, 35.0, 15);
        assert_eq!(res.moving_segments.len(), 1);
        assert!(res.moving_segments[0].len() >= 14);
        assert!(res.dwell_points.len() >= 25);
    }
}
