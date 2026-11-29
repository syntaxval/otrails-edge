import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

interface ActivitySummary {
  id: string;
  user: string;
  name: string;
  activityType: string;
  country: string | null;
  startTime: string;
  distanceM: number;
  durationS: number;
  elevationGainM: number | null;
  pointCount: number;
  trimmedMeters: number;
  visibility: string;
  bbox: [number, number, number, number];
}

interface DatasetSummary {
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

function mergeBboxes(
  a: [number, number, number, number] | null,
  b: [number, number, number, number]
): [number, number, number, number] {
  if (!a) return b;
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const row = await db
    .prepare("SELECT summary_json FROM datasets WHERE user_id = ?")
    .bind(user.id)
    .first<{ summary_json: string }>();

  let base: DatasetSummary = row
    ? (JSON.parse(row.summary_json) as DatasetSummary)
    : {
        generatedAt: new Date().toISOString(),
        totalActivities: 0,
        totalDistanceM: 0,
        totalDurationS: 0,
        bbox: null,
        users: [user.username],
        activityTypes: [],
        countries: [],
        activities: [],
      };

  // Merge any live_tracks (from weekly Garmin sync or browser uploads)
  let liveSummaries: ActivitySummary[] = [];
  try {
    const { results } = await db
      .prepare("SELECT summary_json FROM live_tracks WHERE user_id = ?")
      .bind(user.id)
      .all<{ summary_json: string }>();

    liveSummaries = results
      .map((r) => {
        try {
          return JSON.parse(r.summary_json) as ActivitySummary;
        } catch {
          return null;
        }
      })
      .filter((x): x is ActivitySummary => x !== null);
  } catch {
    // 0002_live_tracks.sql not applied yet — serve base dataset cleanly
  }

  if (liveSummaries.length > 0) {
    const byId = new Map<string, ActivitySummary>();
    for (const a of base.activities) {
      byId.set(a.id, a);
    }
    for (const a of liveSummaries) {
      byId.set(a.id, a);
    }

    const merged = [...byId.values()].sort((a, b) =>
      b.startTime.localeCompare(a.startTime)
    );

    let totalDistanceM = 0;
    let totalDurationS = 0;
    let bbox: [number, number, number, number] | null = null;
    const users = new Set<string>();
    const sports = new Set<string>();
    const countries = new Set<string>();

    for (const a of merged) {
      totalDistanceM += a.distanceM;
      totalDurationS += a.durationS;
      if (a.bbox) bbox = mergeBboxes(bbox, a.bbox);
      if (a.user) users.add(a.user);
      if (a.activityType) sports.add(a.activityType);
      if (a.country) countries.add(a.country);
    }

    base = {
      generatedAt: new Date().toISOString(),
      totalActivities: merged.length,
      totalDistanceM: Math.round(totalDistanceM * 10) / 10,
      totalDurationS: Math.round(totalDurationS),
      bbox,
      users: [...users].sort(),
      activityTypes: [...sports].sort(),
      countries: [...countries].sort(),
      activities: merged,
    };
  }

  return jsonResponse(base, 200, { "Cache-Control": "private, no-store" });
}
