import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

interface TrackSummaryInput {
  id: string;
  user?: string;
  name: string;
  activityType: string;
  country?: string | null;
  startTime: string;
  distanceM: number;
  durationS: number;
  elevationGainM?: number | null;
  pointCount: number;
  trimmedMeters?: number;
  visibility?: string;
  bbox: [number, number, number, number];
}

interface TrackUpsertItem {
  summary: TrackSummaryInput;
  feature: {
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: "LineString" | "MultiLineString";
      coordinates: unknown;
    };
  };
}

/**
 * GET /api/tracks
 * Returns a GeoJSON FeatureCollection of the authenticated user's live_tracks.
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ type: "FeatureCollection", features: [] });
  }

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  try {
    const { results } = await db
      .prepare("SELECT feature_json FROM live_tracks WHERE user_id = ?")
      .bind(user.id)
      .all<{ feature_json: string }>();

    const features = results
      .map((r) => {
        try {
          return JSON.parse(r.feature_json) as unknown;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    return jsonResponse({
      type: "FeatureCollection",
      features,
    });
  } catch {
    // Graceful fallback if 0002_live_tracks.sql hasn't been applied yet
    return jsonResponse({ type: "FeatureCollection", features: [] });
  }
}

/**
 * POST /api/tracks
 * Upserts one or more incremental tracks (used by weekly Garmin sync & browser upload).
 * Body: { tracks: TrackUpsertItem[] }
 */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body: { tracks?: TrackUpsertItem[] };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const tracks = body.tracks;
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return jsonResponse({ error: "tracks array is required" }, 400);
  }
  if (tracks.length > 50) {
    return jsonResponse({ error: "Maximum 50 tracks per request" }, 400);
  }

  const stmts = [];
  for (const item of tracks) {
    if (!item?.summary?.id || !item?.feature?.geometry) {
      return jsonResponse(
        { error: "Each track must include summary.id and feature.geometry" },
        400
      );
    }

    const summary = {
      ...item.summary,
      user: user.username,
      country: item.summary.country ?? null,
      elevationGainM: item.summary.elevationGainM ?? null,
      trimmedMeters: item.summary.trimmedMeters ?? 0,
      visibility: item.summary.visibility ?? "private",
    };

    const feature = {
      ...item.feature,
      properties: {
        ...item.feature.properties,
        id: summary.id,
        user: user.username,
        name: summary.name,
        activityType: summary.activityType,
        country: summary.country,
        startTime: summary.startTime,
        distanceM: summary.distanceM,
        durationS: summary.durationS,
        elevationGainM: summary.elevationGainM,
        visibility: summary.visibility,
      },
    };

    stmts.push(
      db
        .prepare(
          `INSERT INTO live_tracks (user_id, activity_id, summary_json, feature_json)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, activity_id) DO UPDATE SET
             summary_json = excluded.summary_json,
             feature_json = excluded.feature_json`
        )
        .bind(
          user.id,
          String(summary.id),
          JSON.stringify(summary),
          JSON.stringify(feature)
        )
    );
  }

  await db.batch(stmts);

  return jsonResponse(
    {
      ok: true,
      user: user.username,
      upserted: stmts.length,
    },
    201
  );
}

/**
 * DELETE /api/tracks?id=<activityId>
 * Deletes a live-uploaded track owned by the authenticated user.
 */
export async function onRequestDelete(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const id = new URL(context.request.url).searchParams.get("id")?.trim();
  if (!id) return jsonResponse({ error: "?id= is required" }, 400);

  await db
    .prepare("DELETE FROM live_tracks WHERE user_id = ? AND activity_id = ?")
    .bind(user.id, id)
    .run();

  return jsonResponse({ ok: true });
}
