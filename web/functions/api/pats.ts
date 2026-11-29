import {
  getSessionUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";
import { generateToken, sha256Hex } from "../_lib/crypto";

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getSessionUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const { results } = await db
    .prepare(
      "SELECT id, label, created_at AS createdAt, last_used_at AS lastUsedAt FROM pats WHERE user_id = ? ORDER BY id DESC"
    )
    .bind(user.id)
    .all();

  return jsonResponse({ pats: results });
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getSessionUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body: { label?: string } = {};
  try {
    body = (await context.request.json()) as { label?: string };
  } catch {
    // default label
  }

  const label = (body.label ?? "CLI Token").trim().slice(0, 60) || "CLI Token";
  const plaintext = generateToken("pat_", 24);
  const tokenHash = await sha256Hex(plaintext);

  const res = await db
    .prepare(
      "INSERT INTO pats (user_id, label, token_hash) VALUES (?, ?, ?)"
    )
    .bind(user.id, label, tokenHash)
    .run();

  return jsonResponse(
    {
      id: res.meta?.last_row_id,
      label,
      token: plaintext, // Shown once. Only the SHA-256 hash is stored in D1.
    },
    201
  );
}

export async function onRequestDelete(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getSessionUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const id = Number(new URL(context.request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return jsonResponse({ error: "Valid ?id= is required" }, 400);
  }

  await db
    .prepare("DELETE FROM pats WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .run();

  return jsonResponse({ ok: true });
}
