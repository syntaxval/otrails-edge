import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../../_lib/auth";

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ mode: "static", user: null }, 200);
  }

  const user = await getAuthenticatedUser(db, context.request);
  let hasInvitesTable = false;
  try {
    const tbl = await db
      .prepare(
        "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'invites'"
      )
      .first<{ ok: number }>();
    hasInvitesTable = Boolean(tbl?.ok);
  } catch {
    // 0003_invites migration not applied yet
  }
  const inviteRequired =
    Boolean(context.env.INVITE_CODE?.trim()) || hasInvitesTable;
  const countRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM users")
    .first<{ cnt: number }>();

  return jsonResponse({
    mode: "d1",
    user,
    inviteRequired: inviteRequired && (countRow?.cnt ?? 0) > 0,
    hasUsers: (countRow?.cnt ?? 0) > 0,
  });
}
