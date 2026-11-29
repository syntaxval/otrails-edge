export interface RawTrackPoint {
  lon: number;
  lat: number;
  ele: number | null;
  timeMs: number | null;
}

export interface ParsedTrackFile {
  name: string;
  activityType: string;
  startTime: string;
  points: RawTrackPoint[];
}

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function computeTrackStats(points: RawTrackPoint[]): {
  distanceM: number;
  durationS: number;
  elevationGainM: number | null;
  bbox: [number, number, number, number];
} {
  let distanceM = 0;
  let gain = 0;
  let hasEle = false;
  let minLon = points[0].lon;
  let minLat = points[0].lat;
  let maxLon = points[0].lon;
  let maxLat = points[0].lat;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.lon < minLon) minLon = p.lon;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lon > maxLon) maxLon = p.lon;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.ele !== null) hasEle = true;

    if (i > 0) {
      distanceM += haversineMeters(points[i - 1], p);
      const prevEle = points[i - 1].ele;
      if (prevEle !== null && p.ele !== null && p.ele - prevEle > 0.5) {
        gain += p.ele - prevEle;
      }
    }
  }

  const firstTs = points.find((p) => p.timeMs !== null)?.timeMs ?? null;
  const lastTs =
    [...points].reverse().find((p) => p.timeMs !== null)?.timeMs ?? null;
  const durationS =
    firstTs !== null && lastTs !== null && lastTs > firstTs
      ? Math.round((lastTs - firstTs) / 1000)
      : 0;

  return {
    distanceM: Math.round(distanceM * 10) / 10,
    durationS,
    elevationGainM: hasEle ? Math.round(gain * 10) / 10 : null,
    bbox: [minLon, minLat, maxLon, maxLat],
  };
}

export function trimTrackPoints(
  points: RawTrackPoint[],
  trimMeters: number
): RawTrackPoint[] {
  if (trimMeters <= 0 || points.length < 2) return points;

  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + haversineMeters(points[i - 1], points[i]));
  }
  const total = cum[cum.length - 1];
  if (total <= trimMeters * 2) return [];

  const startIdx = cum.findIndex((d) => d >= trimMeters);
  const endLimit = total - trimMeters;
  let endIdx = points.length - 1;
  while (endIdx > 0 && cum[endIdx] > endLimit) {
    endIdx -= 1;
  }

  if (startIdx < 0 || startIdx >= endIdx) return [];
  return points.slice(startIdx, endIdx + 1);
}

function normalizeSport(raw: string | null | undefined): string {
  const s = (raw ?? "").trim().toLowerCase();
  if (s.includes("run")) return "running";
  if (s.includes("hik")) return "hiking";
  if (s.includes("cycl") || s.includes("bik")) return "cycling";
  if (s.includes("tennis")) return "tennis_v2";
  if (s.includes("walk")) return "walking";
  return "walking";
}

function parseGpx(text: string, fallbackName: string): ParsedTrackFile {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const name =
    doc.querySelector("trk > name")?.textContent?.trim() ||
    doc.querySelector("metadata > name")?.textContent?.trim() ||
    fallbackName;
  const rawType = doc.querySelector("trk > type")?.textContent;

  const trkpts = Array.from(doc.querySelectorAll("trkpt"));
  const points: RawTrackPoint[] = [];

  for (const el of trkpts) {
    const lat = Number(el.getAttribute("lat"));
    const lon = Number(el.getAttribute("lon"));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const eleText = el.querySelector("ele")?.textContent;
    const timeText = el.querySelector("time")?.textContent;
    const ele = eleText ? Number(eleText) : null;
    const timeMs = timeText ? Date.parse(timeText) : null;
    points.push({
      lat,
      lon,
      ele: ele !== null && Number.isFinite(ele) ? ele : null,
      timeMs: timeMs !== null && Number.isFinite(timeMs) ? timeMs : null,
    });
  }

  const firstTs = points.find((p) => p.timeMs !== null)?.timeMs;
  const startTime = firstTs
    ? new Date(firstTs).toISOString()
    : new Date().toISOString();

  return {
    name,
    activityType: normalizeSport(rawType),
    startTime,
    points,
  };
}

function parseTcx(text: string, fallbackName: string): ParsedTrackFile {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const activityEl = doc.querySelector("Activity");
  const sport = activityEl?.getAttribute("Sport");
  const idText = doc.querySelector("Activity > Id")?.textContent?.trim();

  const tps = Array.from(doc.querySelectorAll("Trackpoint"));
  const points: RawTrackPoint[] = [];

  for (const tp of tps) {
    const latText = tp.querySelector("Position > LatitudeDegrees")?.textContent;
    const lonText = tp.querySelector("Position > LongitudeDegrees")?.textContent;
    if (!latText || !lonText) continue;
    const lat = Number(latText);
    const lon = Number(lonText);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const eleText = tp.querySelector("AltitudeMeters")?.textContent;
    const timeText = tp.querySelector("Time")?.textContent;
    const ele = eleText ? Number(eleText) : null;
    const timeMs = timeText ? Date.parse(timeText) : null;
    points.push({
      lat,
      lon,
      ele: ele !== null && Number.isFinite(ele) ? ele : null,
      timeMs: timeMs !== null && Number.isFinite(timeMs) ? timeMs : null,
    });
  }

  const firstTs = points.find((p) => p.timeMs !== null)?.timeMs;
  const startTime =
    idText && !Number.isNaN(Date.parse(idText))
      ? new Date(idText).toISOString()
      : firstTs
        ? new Date(firstTs).toISOString()
        : new Date().toISOString();

  return {
    name: fallbackName,
    activityType: normalizeSport(sport),
    startTime,
    points,
  };
}

function parseGeoJson(text: string, fallbackName: string): ParsedTrackFile {
  const obj = JSON.parse(text) as {
    type?: string;
    features?: { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }[];
    properties?: Record<string, unknown>;
    geometry?: { type?: string; coordinates?: unknown };
  };
  const feat =
    obj.type === "FeatureCollection" ? obj.features?.[0] : obj;
  const geom = feat?.geometry;
  if (!geom || geom.type !== "LineString" || !Array.isArray(geom.coordinates)) {
    throw new Error("GeoJSON must contain a LineString geometry");
  }

  const coords = geom.coordinates as number[][];
  const points: RawTrackPoint[] = coords
    .filter((c) => Array.isArray(c) && c.length >= 2)
    .map((c) => ({
      lon: Number(c[0]),
      lat: Number(c[1]),
      ele: c.length >= 3 && Number.isFinite(Number(c[2])) ? Number(c[2]) : null,
      timeMs: null,
    }));

  const props = feat.properties ?? {};
  return {
    name: String(props.name ?? fallbackName),
    activityType: normalizeSport(String(props.activityType ?? "walking")),
    startTime: String(props.startTime ?? new Date().toISOString()),
    points,
  };
}

export async function parseTrackFile(file: File): Promise<ParsedTrackFile> {
  const lower = file.name.toLowerCase();
  const baseName = file.name.replace(/\.(gpx|tcx|geojson|json)$/i, "");
  const text = await file.text();

  let parsed: ParsedTrackFile;
  if (lower.endsWith(".gpx")) {
    parsed = parseGpx(text, baseName);
  } else if (lower.endsWith(".tcx")) {
    parsed = parseTcx(text, baseName);
  } else if (lower.endsWith(".geojson") || lower.endsWith(".json")) {
    parsed = parseGeoJson(text, baseName);
  } else {
    throw new Error("Unsupported file format. Please choose a .gpx, .tcx, or .geojson file.");
  }

  if (parsed.points.length < 2) {
    throw new Error("No GPS track points found in this file.");
  }
  return parsed;
}
