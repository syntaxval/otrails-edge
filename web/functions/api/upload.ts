import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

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

/**
 * Accepts chunked uploads from the Rust CLI (`Authorization: Bearer pat_...`).
 * Scoped strictly to the authenticated PAT owner's `user_id`.
 */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let payload: UploadPayload;
  try {
    payload = (await context.request.json()) as UploadPayload;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  if (payload.clear) {
    await db
      .prepare("DELETE FROM tiles WHERE user_id = ?")
      .bind(user.id)
      .run();
  }

  let tilesInserted = 0;
  if (Array.isArray(payload.tiles) && payload.tiles.length > 0) {
    const stmts = payload.tiles.map((t) =>
      db
        .prepare(
          "INSERT OR REPLACE INTO tiles (user_id, z, x, y, data) VALUES (?, ?, ?, ?, ?)"
        )
        .bind(user.id, t.z, t.x, t.y, base64ToBytes(t.dataBase64))
    );
    await db.batch(stmts);
    tilesInserted = stmts.length;
  }

  if (payload.summary !== undefined) {
    await db
      .prepare(
        `INSERT INTO datasets (user_id, summary_json, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           summary_json = excluded.summary_json,
           updated_at = datetime('now')`
      )
      .bind(user.id, JSON.stringify(payload.summary))
      .run();
  }

  return jsonResponse({
    ok: true,
    user: user.username,
    tilesInserted,
  });
}
