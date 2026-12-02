import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

/** Reject obviously oversized JSON bodies before parsing. */
const MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024;
/** CLI uploads in batches of 40; leave a little headroom. */
const MAX_TILES_PER_REQUEST = 64;
/** Tippecanoe's default uncompressed tile cap is 500 KB; stay well under D1's 1 MB row limit. */
const MAX_BYTES_PER_TILE = 512 * 1024;
/** Cap total decoded tile payload per request. */
const MAX_DECODED_BYTES_PER_REQUEST = 4 * 1024 * 1024;
/** Headroom above CLI default --maximum-zoom=14 for --extend-zooms-if-still-dropping. */
const MAX_ZOOM = 18;
/** Stay safely under D1's 1 MiB row limit while accommodating rich FIT summaries & elevation profiles. */
const MAX_SUMMARY_JSON_BYTES = 900 * 1024;
/** Per-user D1 storage quotas so a stolen PAT cannot exhaust shared D1 across requests. */
const MAX_TILES_PER_USER = 50_000;
const MAX_TOTAL_TILE_BYTES_PER_USER = 50 * 1024 * 1024;

interface TileUploadItem {
  z: number;
  x: number;
  y: number;
  dataBase64: string;
}

interface UploadPayload {
  clear?: boolean;
  summary?: unknown;
  tiles?: TileUploadItem[];
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function isValidTileCoord(z: number, x: number, y: number): boolean {
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) {
    return false;
  }
  if (z < 0 || z > MAX_ZOOM || x < 0 || y < 0) {
    return false;
  }
  const maxIndex = 2 ** z;
  return x < maxIndex && y < maxIndex;
}

/**
 * Accepts chunked uploads from the Rust CLI (`Authorization: Bearer pat_...`).
 * Scoped strictly to the authenticated PAT owner's `user_id`.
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

  let payload: UploadPayload;
  try {
    payload = (await context.request.json()) as UploadPayload;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  let summaryJson: string | null = null;
  if (payload.summary !== undefined) {
    try {
      summaryJson = JSON.stringify(payload.summary);
    } catch {
      return jsonResponse({ error: "summary must be JSON-serializable" }, 400);
    }
    const summaryBytes = new TextEncoder().encode(summaryJson).byteLength;
    if (summaryBytes > MAX_SUMMARY_JSON_BYTES) {
      return jsonResponse(
        {
          error: `summary exceeds ${MAX_SUMMARY_JSON_BYTES} bytes`,
        },
        413
      );
    }
  }

  const tiles = payload.tiles;
  if (tiles !== undefined && !Array.isArray(tiles)) {
    return jsonResponse({ error: "tiles must be an array" }, 400);
  }
  if (Array.isArray(tiles) && tiles.length > MAX_TILES_PER_REQUEST) {
    return jsonResponse(
      {
        error: `Maximum ${MAX_TILES_PER_REQUEST} tiles per request`,
      },
      413
    );
  }

  const decodedTiles: Array<{ z: number; x: number; y: number; data: Uint8Array }> =
    [];
  let totalDecodedBytes = 0;

  if (Array.isArray(tiles) && tiles.length > 0) {
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const z = Number(t?.z);
      const x = Number(t?.x);
      const y = Number(t?.y);

      if (!isValidTileCoord(z, x, y)) {
        return jsonResponse(
          {
            error: `Invalid tile coordinates at index ${i} (expected integers with 0 ≤ z ≤ ${MAX_ZOOM} and in-range x/y)`,
          },
          400
        );
      }

      if (typeof t.dataBase64 !== "string" || t.dataBase64.length === 0) {
        return jsonResponse(
          { error: `Tile at index ${i} is missing dataBase64` },
          400
        );
      }

      // Rough pre-check before decoding: base64 expands ~4/3.
      const approxBytes = Math.ceil((t.dataBase64.length * 3) / 4);
      if (approxBytes > MAX_BYTES_PER_TILE) {
        return jsonResponse(
          {
            error: `Tile at index ${i} exceeds ${MAX_BYTES_PER_TILE} bytes`,
          },
          413
        );
      }

      let data: Uint8Array;
      try {
        data = base64ToBytes(t.dataBase64);
      } catch {
        return jsonResponse(
          { error: `Tile at index ${i} has invalid base64 data` },
          400
        );
      }

      if (data.byteLength > MAX_BYTES_PER_TILE) {
        return jsonResponse(
          {
            error: `Tile at index ${i} exceeds ${MAX_BYTES_PER_TILE} bytes`,
          },
          413
        );
      }

      totalDecodedBytes += data.byteLength;
      if (totalDecodedBytes > MAX_DECODED_BYTES_PER_REQUEST) {
        return jsonResponse(
          {
            error: `Decoded tile payload exceeds ${MAX_DECODED_BYTES_PER_REQUEST} bytes per request`,
          },
          413
        );
      }

      decodedTiles.push({ z, x, y, data });
    }
  }

  if (decodedTiles.length > 0) {
    let existingCount = 0;
    let existingBytes = 0;

    if (!payload.clear) {
      const usage = await db
        .prepare(
          `SELECT COUNT(*) AS tile_count, COALESCE(SUM(LENGTH(data)), 0) AS total_bytes
           FROM tiles
           WHERE user_id = ?`
        )
        .bind(user.id)
        .first<{ tile_count: number; total_bytes: number }>();
      existingCount = Number(usage?.tile_count ?? 0);
      existingBytes = Number(usage?.total_bytes ?? 0);
    }

    if (existingCount + decodedTiles.length > MAX_TILES_PER_USER) {
      return jsonResponse(
        {
          error: `Tile quota exceeded (maximum ${MAX_TILES_PER_USER} tiles per account)`,
        },
        413
      );
    }
    if (existingBytes + totalDecodedBytes > MAX_TOTAL_TILE_BYTES_PER_USER) {
      return jsonResponse(
        {
          error: `Tile storage quota exceeded (maximum ${MAX_TOTAL_TILE_BYTES_PER_USER} bytes per account)`,
        },
        413
      );
    }
  }

  if (payload.clear) {
    await db
      .prepare("DELETE FROM tiles WHERE user_id = ?")
      .bind(user.id)
      .run();
  }

  let tilesInserted = 0;
  if (decodedTiles.length > 0) {
    const stmts = decodedTiles.map((t) =>
      db
        .prepare(
          "INSERT OR REPLACE INTO tiles (user_id, z, x, y, data) VALUES (?, ?, ?, ?, ?)"
        )
        .bind(user.id, t.z, t.x, t.y, t.data)
    );
    await db.batch(stmts);
    tilesInserted = stmts.length;
  }

  if (summaryJson !== null) {
    await db
      .prepare(
        `INSERT INTO datasets (user_id, summary_json, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           summary_json = excluded.summary_json,
           updated_at = datetime('now')`
      )
      .bind(user.id, summaryJson)
      .run();
  }

  return jsonResponse({
    ok: true,
    user: user.username,
    tilesInserted,
  });
}
