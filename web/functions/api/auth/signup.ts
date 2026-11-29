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

  // First user ever becomes admin; subsequent signups check optional INVITE_CODE if set
  const countRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM users")
    .first<{ cnt: number }>();
  const isFirstUser = (countRow?.cnt ?? 0) === 0;

  const requiredInvite = context.env.INVITE_CODE?.trim();
  if (!isFirstUser && requiredInvite) {
    if (!timingSafeEqual(inviteCode, requiredInvite)) {
      return jsonResponse({ error: "Invalid invite code" }, 403);
    }
  }

  const existing = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .bind(username)
    .first<{ id: number }>();
  if (existing) {
    return jsonResponse({ error: "Username is already taken" }, 409);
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
