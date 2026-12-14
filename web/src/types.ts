export interface ActivitySummary {
  id: string;
  user: string;
  name: string;
  activityType: string;
  country: string | null;
  startTime: string;
  distanceM: number;
  durationS: number;
  elevationGainM: number | null;
  elevationLossM?: number | null;
  minElevationM?: number | null;
  maxElevationM?: number | null;
  elevationProfile?: number[] | null;
  avgHr?: number | null;
  minHr?: number | null;
  maxHr?: number | null;
  calories?: number | null;
  elapsedDurationS?: number | null;
  maxSpeedMps?: number | null;
  avgCadence?: number | null;
  maxCadence?: number | null;
  pointCount: number;
  trimmedMeters: number;
  visibility: string;
  bbox: [number, number, number, number] | null;
  locationPinned?: boolean;
}

export interface DatasetSummary {
  generatedAt: string;
  totalActivities: number;
  totalDistanceM: number;
  totalDurationS: number;
  bbox: [number, number, number, number] | null;
  users: string[];
  activityTypes: string[];
  countries: string[];
  activities: ActivitySummary[];
}

export interface LiveTracksGeoJson {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: "LineString" | "MultiLineString" | "Point";
      coordinates: number[] | number[][] | number[][][];
    };
  }[];
}

export type BasemapStyleId = "positron" | "bright" | "fiord";

export const BASEMAP_STYLES: { id: BasemapStyleId; label: string; url: string }[] = [
  {
    id: "positron",
    label: "Positron",
    url: "https://tiles.openfreemap.org/styles/positron",
  },
  {
    id: "bright",
    label: "Bright",
    url: "https://tiles.openfreemap.org/styles/bright",
  },
  {
    id: "fiord",
    label: "Fiord",
    url: "https://tiles.openfreemap.org/styles/fiord",
  },
];

export const SPORT_COLORS: Record<string, string> = {
  walking: "#10b981",
  running: "#f97316",
  hiking: "#a855f7",
  cycling: "#38bdf8",
  mountain_biking: "#0ea5e9",
  lap_swimming: "#06b6d4",
  open_water_swimming: "#0284c7",
  swimming: "#06b6d4",
  tennis_v2: "#eab308",
  flight: "#ec4899",
};

export const DEFAULT_SPORT_COLOR = "#22d3ee";

export function getSportColor(activityType: string): string {
  return SPORT_COLORS[activityType] ?? DEFAULT_SPORT_COLOR;
}

export function formatSportLabel(activityType: string): string {
  return activityType
    .replace(/_v\d+$/i, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const regionNames =
  typeof Intl !== "undefined" && "DisplayNames" in Intl
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function formatCountryName(iso2: string): string {
  try {
    return regionNames?.of(iso2.toUpperCase()) ?? iso2.toUpperCase();
  } catch {
    return iso2.toUpperCase();
  }
}

export function countryFlag(iso2: string): string {
  const upper = iso2.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "🌍";
  return String.fromCodePoint(
    0x1f1e6 + upper.charCodeAt(0) - 65,
    0x1f1e6 + upper.charCodeAt(1) - 65
  );
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function formatDuration(seconds: number): string {
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatTimeOfDay(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatSpeedOrPace(
  distanceM: number,
  durationS: number,
  activityType: string
): { label: string; value: string } | null {
  if (!Number.isFinite(distanceM) || !Number.isFinite(durationS)) return null;
  if (distanceM <= 0 || durationS <= 0) return null;

  const km = distanceM / 1000;
  const isRunning = activityType.toLowerCase().includes("running");

  if (isRunning) {
    const paceMinPerKm = durationS / 60 / km;
    if (!Number.isFinite(paceMinPerKm) || paceMinPerKm <= 0 || paceMinPerKm > 60) {
      return null;
    }
    let mins = Math.floor(paceMinPerKm);
    let secs = Math.round((paceMinPerKm - mins) * 60);
    if (secs === 60) {
      mins += 1;
      secs = 0;
    }
    return {
      label: "Avg pace",
      value: `${mins}:${String(secs).padStart(2, "0")} /km`,
    };
  }

  const speedKmh = km / (durationS / 3600);
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) return null;
  return {
    label: "Avg speed",
    value: `${speedKmh.toFixed(1)} km/h`,
  };
}

export function formatClimbRate(
  elevationGainM: number | null,
  distanceM: number
): string | null {
  if (
    elevationGainM == null ||
    !Number.isFinite(elevationGainM) ||
    elevationGainM <= 0 ||
    distanceM < 500
  ) {
    return null;
  }
  const perKm = Math.round(elevationGainM / (distanceM / 1000));
  if (perKm <= 0) return null;
  return `${perKm} m/km`;
}

export function formatMaxSpeed(mps: number): string {
  return `${(mps * 3.6).toFixed(1)} km/h`;
}

export function formatCadence(cadence: number, activityType: string): string {
  const lower = activityType.toLowerCase();
  const unit =
    lower.includes("cycl") || lower.includes("bik") ? "rpm" : "spm";
  return `${Math.round(cadence)} ${unit}`;
}

export function formatAltitude(meters: number): string {
  return `${Math.round(meters).toLocaleString()} m`;
}

export function mergeBboxes(
  bboxes: ([number, number, number, number] | null | undefined)[]
): [number, number, number, number] | null {
  const valid = bboxes.filter(
    (b): b is [number, number, number, number] => Array.isArray(b) && b.length === 4
  );
  if (valid.length === 0) return null;
  let [minLon, minLat, maxLon, maxLat] = valid[0];
  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];
    if (b[0] < minLon) minLon = b[0];
    if (b[1] < minLat) minLat = b[1];
    if (b[2] > maxLon) maxLon = b[2];
    if (b[3] > maxLat) maxLat = b[3];
  }
  return [minLon, minLat, maxLon, maxLat];
}
