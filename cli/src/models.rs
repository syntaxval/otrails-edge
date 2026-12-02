use serde::Serialize;

#[derive(Debug, Clone, PartialEq)]
pub struct TrackPoint {
    pub lon: f64,
    pub lat: f64,
    pub ele: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySummary {
    pub id: String,
    pub user: String,
    pub name: String,
    pub activity_type: String,
    pub country: Option<String>,
    pub start_time: String,
    pub distance_m: f64,
    pub duration_s: f64,
    pub elevation_gain_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elevation_loss_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_elevation_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_elevation_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elevation_profile: Option<Vec<i32>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avg_hr: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_hr: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_hr: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub calories: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elapsed_duration_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_speed_mps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avg_cadence: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_cadence: Option<u16>,
    pub point_count: usize,
    pub trimmed_meters: f64,
    pub visibility: String,
    pub bbox: [f64; 4],
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetSummary {
    pub generated_at: String,
    pub total_activities: usize,
    pub total_distance_m: f64,
    pub total_duration_s: f64,
    pub bbox: Option<[f64; 4]>,
    pub users: Vec<String>,
    pub activity_types: Vec<String>,
    pub countries: Vec<String>,
    pub activities: Vec<ActivitySummary>,
}

#[derive(Debug, Serialize)]
pub struct GeoJsonFeatureCollection {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub features: Vec<GeoJsonFeature>,
}

#[derive(Debug, Serialize)]
pub struct GeoJsonFeature {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub properties: ActivityProperties,
    pub geometry: GeoJsonGeometry,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type")]
pub enum GeoJsonGeometry {
    LineString { coordinates: Vec<[f64; 2]> },
    MultiLineString { coordinates: Vec<Vec<[f64; 2]>> },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityProperties {
    pub id: String,
    pub user: String,
    pub name: String,
    pub activity_type: String,
    pub country: Option<String>,
    pub start_time: String,
    pub distance_m: f64,
    pub duration_s: f64,
    pub elevation_gain_m: Option<f64>,
    pub visibility: String,
}

#[derive(Debug, Serialize)]
pub struct GeoJsonLineString {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub coordinates: Vec<[f64; 2]>,
}

#[derive(Debug, Serialize)]
pub struct GeoJsonPointCollection {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub features: Vec<GeoJsonPointFeature>,
}

#[derive(Debug, Serialize)]
pub struct GeoJsonPointFeature {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub properties: PointProperties,
    pub geometry: GeoJsonPoint,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PointProperties {
    pub id: String,
    pub user: String,
    pub activity_type: String,
    pub country: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct GeoJsonPoint {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub coordinates: [f64; 2],
}

pub fn compute_bbox(points: &[TrackPoint]) -> Option<[f64; 4]> {
    let first = points.first()?;
    let mut min_lon = first.lon;
    let mut min_lat = first.lat;
    let mut max_lon = first.lon;
    let mut max_lat = first.lat;

    for p in points.iter().skip(1) {
        if p.lon < min_lon {
            min_lon = p.lon;
        }
        if p.lat < min_lat {
            min_lat = p.lat;
        }
        if p.lon > max_lon {
            max_lon = p.lon;
        }
        if p.lat > max_lat {
            max_lat = p.lat;
        }
    }

    Some([min_lon, min_lat, max_lon, max_lat])
}

pub fn merge_bboxes(a: Option<[f64; 4]>, b: [f64; 4]) -> [f64; 4] {
    match a {
        None => b,
        Some(prev) => [
            prev[0].min(b[0]),
            prev[1].min(b[1]),
            prev[2].max(b[2]),
            prev[3].max(b[3]),
        ],
    }
}
