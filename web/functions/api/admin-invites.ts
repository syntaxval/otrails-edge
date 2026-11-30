import {
  generateInviteCode,
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

interface InviteRow {
  id: number;
  code: string;
  note: string;
  max_uses: number;
  use_count: number;
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  redeemed_by: string | null;
}

/** Admin only: list all invites with redemption history. */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  const origin = new URL(context.request.url).origin;

  const { results } = await db
    .prepare(
      `SELECT i.id, i.code, i.note, i.max_uses, i.use_count,
              i.expires_at, i.created_at, i.last_used_at, i.revoked_at,
              GROUP_CONCAT(u.username, ', ') AS redeemed_by
       FROM invites i
       LEFT JOIN invite_redemptions r ON r.invite_id = i.id
       LEFT JOIN users u ON u.id = r.user_id
       GROUP BY i.id
       ORDER BY i.created_at DESC
       LIMIT 100`
    )
    .all<InviteRow>();

  return jsonResponse({
    invites: results.map((row) => ({
      id: row.id,
      code: row.code,
      note: row.note,
      maxUses: row.max_uses,
      useCount: row.use_count,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
      revokedAt: row.revoked_at,
      redeemedBy: row.redeemed_by ? row.redeemed_by.split(", ") : [],
      signupUrl: `${origin}/?invite=${encodeURIComponent(row.code)}`,
    })),
  });
}

/** Admin only: create a new per-person or multi-use invite code. */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  let body: {
    note?: string;
    maxUses?: number;
    expiresDays?: number | null;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    body = {};
  }

  const note = (body.note ?? "").trim().slice(0, 140);
  const rawMax = Number(body.maxUses ?? 1);
  const maxUses =
    Number.isFinite(rawMax) && rawMax >= 1 ? Math.min(100, Math.round(rawMax)) : 1;

  let expiresAt: string | null = null;
  if (typeof body.expiresDays === "number" && body.expiresDays > 0) {
    const days = Math.min(365, Math.round(body.expiresDays));
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  }

  const code = generateInviteCode();

  const res = await db
    .prepare(
      `INSERT INTO invites (code, note, max_uses, expires_at, created_by)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(code, note, maxUses, expiresAt, user.id)
    .run();

  const origin = new URL(context.request.url).origin;
  return jsonResponse(
    {
      invite: {
        id: res.meta?.last_row_id ?? 0,
        code,
        note,
        maxUses,
        useCount: 0,
        expiresAt,
        signupUrl: `${origin}/?invite=${encodeURIComponent(code)}`,
      },
    },
    201
  );
}

/** Admin only: revoke an invite code. */
export async function onRequestDelete(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isFinite(id) || id <= 0) {
    return jsonResponse({ error: "Missing invite id" }, 400);
  }

  await db
    .prepare(
      "UPDATE invites SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL"
    )
    .bind(id)
    .run();

  return jsonResponse({ ok: true });
}
