import {
  buildSessionCookieHeader,
  createSession,
  getSessionUser,
  jsonResponse,
  type PagesContext,
} from "../../_lib/auth";
import { hashPassword, verifyPassword } from "../../_lib/crypto";

/**
 * Change own password (requires currentPassword),
 * OR admin reset of another user's password (pass targetUsername + newPassword).
 */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }

  const user = await getSessionUser(db, context.request);
  if (!user) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let body: {
    currentPassword?: string;
    newPassword?: string;
    targetUsername?: string;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const newPassword = body.newPassword ?? "";
  if (newPassword.length < 8) {
    return jsonResponse(
      { error: "New password must be at least 8 characters" },
      400
    );
  }

  // Admin resetting another user's password
  if (body.targetUsername && body.targetUsername.trim().toLowerCase() !== user.username) {
    if (!user.isAdmin) {
      return jsonResponse({ error: "Admin access required" }, 403);
    }
    const targetName = body.targetUsername.trim().toLowerCase();
    const target = await db
      .prepare("SELECT id FROM users WHERE username = ?")
      .bind(targetName)
      .first<{ id: number }>();
    if (!target) {
      return jsonResponse({ error: "User not found" }, 404);
    }

    const newHash = await hashPassword(newPassword);
    await db
      .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .bind(newHash, target.id)
      .run();
    await db
      .prepare("DELETE FROM sessions WHERE user_id = ?")
      .bind(target.id)
      .run();

    return jsonResponse({ ok: true, resetUser: targetName });
  }

  // Self password change
  const row = await db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .bind(user.id)
    .first<{ password_hash: string }>();

  if (!row || !(await verifyPassword(body.currentPassword ?? "", row.password_hash))) {
    return jsonResponse({ error: "Current password is incorrect" }, 401);
  }

  const newHash = await hashPassword(newPassword);
  await db
    .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .bind(newHash, user.id)
    .run();
  // Rotate all sessions and issue a fresh cookie for this browser
  await db
    .prepare("DELETE FROM sessions WHERE user_id = ?")
    .bind(user.id)
    .run();
  const freshToken = await createSession(db, user.id);

  return jsonResponse({ ok: true }, 200, {
    "Set-Cookie": buildSessionCookieHeader(freshToken, context.request),
  });
}
