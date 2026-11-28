use crate::models::TrackPoint;

const EARTH_RADIUS_M: f64 = 6_371_000.0;

/// Great-circle distance in meters between two WGS84 points using the Haversine formula.
pub fn haversine_meters(a: &TrackPoint, b: &TrackPoint) -> f64 {
    let d_lat = (b.lat - a.lat).to_radians();
    let d_lon = (b.lon - a.lon).to_radians();
    let lat1 = a.lat.to_radians();
    let lat2 = b.lat.to_radians();

    let h = (d_lat / 2.0).sin().powi(2) + lat1.cos() * lat2.cos() * (d_lon / 2.0).sin().powi(2);
    2.0 * EARTH_RADIUS_M * h.sqrt().asin()
}

/// Total polyline length in meters.
pub fn track_distance_meters(points: &[TrackPoint]) -> f64 {
    points
        .windows(2)
        .map(|w| haversine_meters(&w[0], &w[1]))
        .sum()
}

/// Trims `trim_meters` from both the start and end of a GPS track for privacy.
/// Returns an empty vector if the remaining track has fewer than 2 points.
pub fn trim_track(points: &[TrackPoint], trim_meters: f64) -> Vec<TrackPoint> {
    if trim_meters <= 0.0 || points.len() < 2 {
        return points.to_vec();
    }

    let mut cum_dist = vec![0.0_f64; points.len()];
    for i in 1..points.len() {
        cum_dist[i] = cum_dist[i - 1] + haversine_meters(&points[i - 1], &points[i]);
    }

    let total = *cum_dist.last().unwrap_or(&0.0);
    if total <= trim_meters * 2.0 {
        return Vec::new();
    }

    let start_idx = cum_dist
        .iter()
        .position(|&d| d >= trim_meters)
        .unwrap_or(points.len());
    let end_limit = total - trim_meters;
    let end_idx = cum_dist
        .iter()
        .rposition(|&d| d <= end_limit)
        .unwrap_or(0);

    if start_idx >= end_idx || end_idx >= points.len() {
        return Vec::new();
    }

    points[start_idx..=end_idx].to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pt(lon: f64, lat: f64) -> TrackPoint {
        TrackPoint { lon, lat, ele: None }
    }

    #[test]
    fn haversine_one_degree_lat_is_about_111km() {
        let d = haversine_meters(&pt(0.0, 0.0), &pt(0.0, 1.0));
        assert!((d - 111_195.0).abs() < 200.0, "got {d}");
    }

    #[test]
    fn trim_track_removes_start_and_end_segments() {
        // 11 points spaced ~111m apart along latitude (~1.11km total)
        let pts: Vec<TrackPoint> = (0..=10)
            .map(|i| pt(13.0, 52.0 + (i as f64) * 0.001))
            .collect();

        let trimmed = trim_track(&pts, 200.0);
        assert!(trimmed.len() < pts.len());
        assert!(trimmed.len() >= 5);
        assert!(trimmed.first().unwrap().lat > pts.first().unwrap().lat);
        assert!(trimmed.last().unwrap().lat < pts.last().unwrap().lat);
    }

    #[test]
    fn trim_track_returns_empty_when_track_too_short() {
        let pts = vec![pt(13.0, 52.0), pt(13.0, 52.0005)]; // ~55m
        let trimmed = trim_track(&pts, 150.0);
        assert!(trimmed.is_empty());
    }

    #[test]
    fn trim_track_zero_keeps_all_points() {
        let pts = vec![pt(13.0, 52.0), pt(13.0, 52.001)];
        let trimmed = trim_track(&pts, 0.0);
        assert_eq!(trimmed, pts);
    }
}
