export interface ActivitySummary {
  id: string;
  user: string;
  name: string;
  activityType: string;
  startTime: string;
  distanceM: number;
  durationS: number;
  elevationGainM: number | null;
  pointCount: number;
  trimmedMeters: number;
  visibility: string;
  bbox: [number, number, number, number];
}

export interface DatasetSummary {
  generatedAt: string;
  totalActivities: number;
  totalDistanceM: number;
  totalDurationS: number;
  bbox: [number, number, number, number] | null;
  users: string[];
  activityTypes: string[];
  activities: ActivitySummary[];
}

export const SPORT_COLORS: Record<string, string> = {
  walking: "#10b981",
  running: "#f97316",
  hiking: "#a855f7",
  cycling: "#38bdf8",
  mountain_biking: "#0ea5e9",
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

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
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
