import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

const MAX_REQUEST_BODY_BYTES = 6 * 1024 * 1024;
const MAX_TRACKS_PER_REQUEST = 50;
const MAX_TRACK_SUMMARY_BYTES = 16 * 1024;
const MAX_TRACK_FEATURE_BYTES = 512 * 1024;
const MAX_LIVE_TRACKS_PER_USER = 2_000;
const MAX_LIVE_TRACK_BYTES_PER_USER = 25 * 1024 * 1024;

async function lookupCountryCode(
  lat: number,
  lon: number,
  cache?: Map<string, string | null>
): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  if (cache?.has(key)) {
    return cache.get(key) ?? null;
  }

  let code: string | null = null;
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (res.ok) {
      const data = (await res.json()) as { countryCode?: string };
      const candidate = data.countryCode?.trim().toUpperCase();
      if (candidate && /^[A-Z]{2}$/.test(candidate)) {
        code = candidate;
      }
    }
  } catch {
    // Fall through to Nominatim fallback
  }

  if (!code) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=3`,
        {
          headers: { "User-Agent": "otrails-edge/1.0" },
          signal: AbortSignal.timeout(3000),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          address?: { country_code?: string };
        };
        const candidate = data.address?.country_code?.trim().toUpperCase();
        if (candidate && /^[A-Z]{2}$/.test(candidate)) {
          code = candidate;
        }
      }
    } catch {
      // Non-fatal: leave country as null
    }
  }

  cache?.set(key, code);
  return code;
}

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
  bbox: [number, number, number, number] | null;
  locationPinned?: boolean;
}

interface TrackUpsertItem {
  summary: TrackSummaryInput;
  feature: {
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: "LineString" | "MultiLineString" | "Point";
      coordinates: unknown;
    } | null;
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
          return JSON.parse(r.feature_json) as { geometry?: unknown } | null;
        } catch {
          return null;
        }
      })
      .filter((f): f is { geometry: unknown } => Boolean(f && f.geometry));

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

  const contentLength = Number(context.request.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
    return jsonResponse(
      { error: `Request body exceeds ${MAX_REQUEST_BODY_BYTES} bytes` },
      413
    );
  }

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
  if (tracks.length > MAX_TRACKS_PER_REQUEST) {
    return jsonResponse(
      { error: `Maximum ${MAX_TRACKS_PER_REQUEST} tracks per request` },
      413
    );
  }

  // Preserve manually pinned locations when a non-GPS activity is re-synced
  const nonGpsIds = tracks
    .filter((t) => t?.summary?.id && !t?.feature?.geometry)
    .map((t) => String(t.summary.id));
  const preservedPins = new Map<
    string,
    {
      bbox: [number, number, number, number];
      country: string | null;
      geometry: { type: "Point"; coordinates: [number, number] };
    }
  >();

  if (nonGpsIds.length > 0) {
    const placeholders = nonGpsIds.map(() => "?").join(", ");
    const { results: existingRows } = await db
      .prepare(
        `SELECT activity_id, summary_json, feature_json
         FROM live_tracks
         WHERE user_id = ? AND activity_id IN (${placeholders})`
      )
      .bind(user.id, ...nonGpsIds)
      .all<{ activity_id: string; summary_json: string; feature_json: string }>();

    for (const row of existingRows) {
      try {
        const prevSummary = JSON.parse(row.summary_json) as {
          locationPinned?: boolean;
          country?: string | null;
          bbox?: [number, number, number, number] | null;
        };
        const prevFeature = JSON.parse(row.feature_json) as {
          geometry?: { type?: string; coordinates?: unknown } | null;
        };
        if (
          prevSummary.locationPinned &&
          prevSummary.bbox &&
          prevFeature.geometry?.type === "Point" &&
          Array.isArray(prevFeature.geometry.coordinates) &&
          prevFeature.geometry.coordinates.length >= 2
        ) {
          preservedPins.set(row.activity_id, {
            bbox: prevSummary.bbox,
            country: prevSummary.country ?? null,
            geometry: {
              type: "Point",
              coordinates: [
                Number(prevFeature.geometry.coordinates[0]),
                Number(prevFeature.geometry.coordinates[1]),
              ],
            },
          });
        }
      } catch {
        // Ignore malformed existing rows
      }
    }
  }

  const encoder = new TextEncoder();
  const countryCache = new Map<string, string | null>();
  const prepared: Array<{
    activityId: string;
    summaryJson: string;
    featureJson: string;
  }> = [];
  let incomingBytes = 0;

  for (let i = 0; i < tracks.length; i++) {
    const item = tracks[i];
    if (!item?.summary?.id || !item?.feature) {
      return jsonResponse(
        { error: "Each track must include summary.id and feature" },
        400
      );
    }

    const actId = String(item.summary.id);
    const preserved = !item.feature.geometry ? preservedPins.get(actId) : undefined;
    const effectiveBbox = preserved ? preserved.bbox : (item.summary.bbox ?? null);
    let country =
      item.summary.country ?? (preserved ? preserved.country : null) ?? null;

    if (!country && effectiveBbox && effectiveBbox.length === 4) {
      const midLon = (effectiveBbox[0] + effectiveBbox[2]) / 2;
      const midLat = (effectiveBbox[1] + effectiveBbox[3]) / 2;
      country = await lookupCountryCode(midLat, midLon, countryCache);
    }

    const summary = {
      ...item.summary,
      id: actId,
      user: user.username,
      country,
      elevationGainM: item.summary.elevationGainM ?? null,
      trimmedMeters: item.summary.trimmedMeters ?? 0,
      visibility: item.summary.visibility ?? "private",
      bbox: effectiveBbox,
      ...(preserved ? { locationPinned: true, pointCount: 1 } : {}),
    };

    const feature = {
      ...item.feature,
      geometry: preserved ? preserved.geometry : (item.feature.geometry ?? null),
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

    const summaryJson = JSON.stringify(summary);
    const featureJson = JSON.stringify(feature);
    const summaryBytes = encoder.encode(summaryJson).byteLength;
    const featureBytes = encoder.encode(featureJson).byteLength;

    if (summaryBytes > MAX_TRACK_SUMMARY_BYTES) {
      return jsonResponse(
        { error: `Track at index ${i} summary exceeds ${MAX_TRACK_SUMMARY_BYTES} bytes` },
        413
      );
    }
    if (featureBytes > MAX_TRACK_FEATURE_BYTES) {
      return jsonResponse(
        { error: `Track at index ${i} feature exceeds ${MAX_TRACK_FEATURE_BYTES} bytes` },
        413
      );
    }

    incomingBytes += summaryBytes + featureBytes;
    prepared.push({
      activityId: String(summary.id),
      summaryJson,
      featureJson,
    });
  }

  const usage = await db
    .prepare(
      `SELECT COUNT(*) AS track_count,
              COALESCE(SUM(LENGTH(summary_json) + LENGTH(feature_json)), 0) AS total_bytes
       FROM live_tracks
       WHERE user_id = ?`
    )
    .bind(user.id)
    .first<{ track_count: number; total_bytes: number }>();

  const existingCount = Number(usage?.track_count ?? 0);
  const existingBytes = Number(usage?.total_bytes ?? 0);

  if (existingCount + prepared.length > MAX_LIVE_TRACKS_PER_USER) {
    return jsonResponse(
      {
        error: `Live tracks quota exceeded (maximum ${MAX_LIVE_TRACKS_PER_USER} tracks per account)`,
      },
      413
    );
  }
  if (existingBytes + incomingBytes > MAX_LIVE_TRACK_BYTES_PER_USER) {
    return jsonResponse(
      {
        error: `Live tracks storage quota exceeded (maximum ${MAX_LIVE_TRACK_BYTES_PER_USER} bytes per account)`,
      },
      413
    );
  }

  const stmts = prepared.map((item) =>
    db
      .prepare(
        `INSERT INTO live_tracks (user_id, activity_id, summary_json, feature_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, activity_id) DO UPDATE SET
           summary_json = excluded.summary_json,
           feature_json = excluded.feature_json`
      )
      .bind(user.id, item.activityId, item.summaryJson, item.featureJson)
  );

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
 * PATCH /api/tracks
 * Pins or clears a manual Point location on a live_tracks entry (e.g. indoor pool swim).
 * Body: { id: string, lat: number | null, lon: number | null }
 */
export async function onRequestPatch(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body: { id?: string; lat?: number | null; lon?: number | null };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return jsonResponse({ error: "id is required" }, 400);

  const clearing = body.lat === null && body.lon === null;
  const lat = typeof body.lat === "number" ? body.lat : NaN;
  const lon = typeof body.lon === "number" ? body.lon : NaN;
  if (
    !clearing &&
    (!Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180)
  ) {
    return jsonResponse(
      { error: "Valid lat (-90..90) and lon (-180..180) are required" },
      400
    );
  }

  const row = await db
    .prepare(
      "SELECT summary_json, feature_json FROM live_tracks WHERE user_id = ? AND activity_id = ?"
    )
    .bind(user.id, id)
    .first<{ summary_json: string; feature_json: string }>();

  if (!row) {
    return jsonResponse({ error: "Track not found in live tracks" }, 404);
  }

  const summary = JSON.parse(row.summary_json) as Record<string, unknown>;
  const feature = JSON.parse(row.feature_json) as {
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: unknown;
  };

  if (clearing) {
    summary.bbox = null;
    summary.country = null;
    summary.locationPinned = false;
    summary.pointCount = 0;
    feature.geometry = null;
    feature.properties = { ...feature.properties, country: null };
  } else {
    const roundedLat = Math.round(lat * 1e6) / 1e6;
    const roundedLon = Math.round(lon * 1e6) / 1e6;
    const country = await lookupCountryCode(roundedLat, roundedLon);
    summary.bbox = [roundedLon, roundedLat, roundedLon, roundedLat];
    summary.country = country;
    summary.locationPinned = true;
    summary.pointCount = 1;
    feature.geometry = {
      type: "Point",
      coordinates: [roundedLon, roundedLat],
    };
    feature.properties = { ...feature.properties, country };
  }

  await db
    .prepare(
      `UPDATE live_tracks
       SET summary_json = ?, feature_json = ?
       WHERE user_id = ? AND activity_id = ?`
    )
    .bind(JSON.stringify(summary), JSON.stringify(feature), user.id, id)
    .run();

  return jsonResponse({
    ok: true,
    id,
    bbox: summary.bbox,
    country: summary.country ?? null,
    locationPinned: Boolean(summary.locationPinned),
  });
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
