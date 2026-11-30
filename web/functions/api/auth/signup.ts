import {
  buildSessionCookieHeader,
  createSession,
  jsonResponse,
  type PagesContext,
} from "../../_lib/auth";
import { hashPassword, timingSafeEqual } from "../../_lib/crypto";

const USERNAME_RE = /^[a-z0-9_-]{3,24}$/;

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }

  let body: { username?: string; password?: string; inviteCode?: string };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const username = (body.username ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const inviteCode = (body.inviteCode ?? "").trim();

  if (!USERNAME_RE.test(username)) {
    return jsonResponse(
      { error: "Username must be 3-24 lowercase letters, digits, - or _" },
      400
    );
  }
  if (password.length < 8) {
    return jsonResponse(
      { error: "Password must be at least 8 characters" },
      400
    );
  }

  const existing = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .bind(username)
    .first<{ id: number }>();
  if (existing) {
    return jsonResponse({ error: "Username is already taken" }, 409);
  }

  // First user ever becomes admin; subsequent signups validate D1 invites or INVITE_CODE
  const countRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM users")
    .first<{ cnt: number }>();
  const isFirstUser = (countRow?.cnt ?? 0) === 0;

  let redeemedInviteId: number | null = null;

  if (!isFirstUser) {
    const requiredStaticInvite = context.env.INVITE_CODE?.trim();
    let hasInvitesTable = false;
    let matchedInviteId: number | null = null;

    try {
      const tbl = await db
        .prepare(
          "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'invites'"
        )
        .first<{ ok: number }>();
      hasInvitesTable = Boolean(tbl?.ok);

      if (hasInvitesTable && inviteCode) {
        const normalizedCode = inviteCode.toUpperCase();
        const inv = await db
          .prepare(
            `SELECT id FROM invites
             WHERE code = ?
               AND revoked_at IS NULL
               AND use_count < max_uses
               AND (expires_at IS NULL OR expires_at > datetime('now'))`
          )
          .bind(normalizedCode)
          .first<{ id: number }>();
        if (inv) {
          matchedInviteId = inv.id;
        }
      }
    } catch {
      // 0003_invites migration not applied yet; fall back to INVITE_CODE only
    }

    const inviteEnforced = Boolean(requiredStaticInvite) || hasInvitesTable;

    if (matchedInviteId !== null) {
      // Atomically claim one use so concurrent signups cannot double-spend a single-use code
      const claim = await db
        .prepare(
          `UPDATE invites
           SET use_count = use_count + 1, last_used_at = datetime('now')
           WHERE id = ?
             AND revoked_at IS NULL
             AND use_count < max_uses
             AND (expires_at IS NULL OR expires_at > datetime('now'))`
        )
        .bind(matchedInviteId)
        .run();

      if ((claim.meta?.changes ?? 0) === 0) {
        return jsonResponse(
          { error: "Invite code has already been used or expired" },
          403
        );
      }
      redeemedInviteId = matchedInviteId;
    } else if (inviteEnforced) {
      const staticMatch =
        Boolean(requiredStaticInvite) &&
        timingSafeEqual(inviteCode, requiredStaticInvite!);
      if (!staticMatch) {
        return jsonResponse(
          { error: "Invalid or expired invite code" },
          403
        );
      }
    }
  }

  const passwordHash = await hashPassword(password);
  const res = await db
    .prepare(
      "INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?)"
    )
    .bind(username, passwordHash, isFirstUser ? 1 : 0)
    .run();

  const userId = res.meta?.last_row_id;
  if (!userId) {
    return jsonResponse({ error: "Failed to create user" }, 500);
  }

  if (redeemedInviteId !== null) {
    try {
      await db
        .prepare(
          "INSERT INTO invite_redemptions (invite_id, user_id) VALUES (?, ?)"
        )
        .bind(redeemedInviteId, userId)
        .run();
    } catch {
      // Ignore if redemption logging fails after user creation
    }
  }

  const sessionToken = await createSession(db, userId);

  return jsonResponse(
    {
      user: {
        id: userId,
        username,
        isAdmin: isFirstUser,
      },
    },
    201,
    { "Set-Cookie": buildSessionCookieHeader(sessionToken, context.request) }
  );
}
