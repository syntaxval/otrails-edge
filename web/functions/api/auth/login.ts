import {
  buildSessionCookieHeader,
  createSession,
  jsonResponse,
  type PagesContext,
} from "../../_lib/auth";
import { verifyPassword } from "../../_lib/crypto";
import {
  assertLoginAllowed,
  clearLoginFailures,
  getClientIp,
  recordLoginFailure,
  tooManyAttemptsResponse,
} from "../../_lib/loginRateLimit";

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }

  let body: { username?: string; password?: string };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const username = (body.username ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const ip = getClientIp(context.request);

  const gate = await assertLoginAllowed(db, username, ip);
  if (!gate.ok) {
    return tooManyAttemptsResponse(gate.retryAfterSeconds);
  }

  const row = await db
    .prepare(
      "SELECT id, username, password_hash, is_admin FROM users WHERE username = ?"
    )
    .bind(username)
    .first<{
      id: number;
      username: string;
      password_hash: string;
      is_admin: number;
    }>();

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await recordLoginFailure(db, username, ip);
    return jsonResponse({ error: "Invalid username or password" }, 401);
  }

  await clearLoginFailures(db, username, ip);
  const sessionToken = await createSession(db, row.id);

  return jsonResponse(
    {
      user: {
        id: row.id,
        username: row.username,
        isAdmin: row.is_admin === 1,
      },
    },
    200,
    { "Set-Cookie": buildSessionCookieHeader(sessionToken, context.request) }
  );
}
