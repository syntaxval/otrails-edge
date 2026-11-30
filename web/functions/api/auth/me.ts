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
  let hasInvitesTableRows = false;
  try {
    const invRow = await db
      .prepare("SELECT COUNT(*) AS cnt FROM invites")
      .first<{ cnt: number }>();
    hasInvitesTableRows = (invRow?.cnt ?? 0) > 0;
  } catch {
    // 0003_invites migration not applied yet
  }
  const inviteRequired =
    Boolean(context.env.INVITE_CODE?.trim()) || hasInvitesTableRows;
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
