import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const row = await db
    .prepare("SELECT summary_json FROM datasets WHERE user_id = ?")
    .bind(user.id)
    .first<{ summary_json: string }>();

  if (!row) {
    return jsonResponse({
      generatedAt: new Date().toISOString(),
      totalActivities: 0,
      totalDistanceM: 0,
      totalDurationS: 0,
      bbox: null,
      users: [user.username],
      activityTypes: [],
      countries: [],
      activities: [],
    });
  }

  return new Response(row.summary_json, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}
