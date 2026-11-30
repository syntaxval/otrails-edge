import {
  getAppSetting,
  getAuthenticatedUser,
  jsonResponse,
  setAppSetting,
  type PagesContext,
} from "../_lib/auth";
import { sendNotificationEmail } from "../_lib/email";

interface UserStatsRow {
  id: number;
  username: string;
  is_admin: number;
  created_at: string;
  dataset_updated_at: string | null;
  summary_json: string | null;
  invite_code: string | null;
  invite_note: string | null;
  live_track_count: number;
}

/** Admin only: user growth stats + notification email settings. */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  const storedEmail = await getAppSetting(db, "notify_email");
  const notifyEmail =
    storedEmail ?? context.env.NOTIFY_EMAIL?.trim() ?? "";

  let pendingRequests = 0;
  let activeInvites = 0;
  try {
    const reqRow = await db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM invite_requests WHERE status = 'pending'"
      )
      .first<{ cnt: number }>();
    pendingRequests = reqRow?.cnt ?? 0;

    const invRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM invites
         WHERE revoked_at IS NULL
           AND use_count < max_uses
           AND (expires_at IS NULL OR expires_at > datetime('now'))`
      )
      .first<{ cnt: number }>();
    activeInvites = invRow?.cnt ?? 0;
  } catch {
    // 0003_invites not migrated yet
  }

  let userRows: UserStatsRow[] = [];
  try {
    const { results } = await db
      .prepare(
        `SELECT u.id, u.username, u.is_admin, u.created_at,
                d.updated_at AS dataset_updated_at,
                d.summary_json,
                i.code AS invite_code,
                i.note AS invite_note,
                (SELECT COUNT(*) FROM live_tracks lt WHERE lt.user_id = u.id) AS live_track_count
         FROM users u
         LEFT JOIN datasets d ON d.user_id = u.id
         LEFT JOIN invite_redemptions r ON r.user_id = u.id
         LEFT JOIN invites i ON i.id = r.invite_id
         ORDER BY u.created_at DESC`
      )
      .all<UserStatsRow>();
    userRows = results;
  } catch {
    // Fallback if live_tracks or invite_redemptions is not migrated yet
    const { results } = await db
      .prepare(
        `SELECT u.id, u.username, u.is_admin, u.created_at,
                d.updated_at AS dataset_updated_at,
                d.summary_json,
                NULL AS invite_code,
                NULL AS invite_note,
                0 AS live_track_count
         FROM users u
         LEFT JOIN datasets d ON d.user_id = u.id
         ORDER BY u.created_at DESC`
      )
      .all<UserStatsRow>();
    userRows = results;
  }

  let totalActivities = 0;
  const users = userRows.map((u) => {
    let bakedCount = 0;
    if (u.summary_json) {
      try {
        const parsed = JSON.parse(u.summary_json) as {
          totalActivities?: number;
        };
        bakedCount = Number(parsed.totalActivities ?? 0);
      } catch {
        bakedCount = 0;
      }
    }
    const trackCount = bakedCount + Number(u.live_track_count ?? 0);
    totalActivities += trackCount;
    return {
      id: u.id,
      username: u.username,
      isAdmin: u.is_admin === 1,
      createdAt: u.created_at,
      lastSyncedAt: u.dataset_updated_at,
      trackCount,
      inviteCode: u.invite_code,
      inviteNote: u.invite_note,
    };
  });

  return jsonResponse({
    stats: {
      totalUsers: users.length,
      pendingRequests,
      activeInvites,
      totalTracks: totalActivities,
    },
    users,
    notifications: {
      notifyEmail,
      resendConfigured: Boolean(context.env.RESEND_API_KEY?.trim()),
    },
  });
}

/** Admin only: save notification email or send a test notification email. */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  let body: { notifyEmail?: string; sendTest?: boolean };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const email = (body.notifyEmail ?? "").trim();
  if (email.length > 0 && (!email.includes("@") || email.length > 160)) {
    return jsonResponse({ error: "Please enter a valid email address" }, 400);
  }

  await setAppSetting(db, "notify_email", email);

  if (body.sendTest) {
    const target = email || context.env.NOTIFY_EMAIL?.trim() || "";
    const result = await sendNotificationEmail(
      context.env,
      target,
      "[otrails-edge] Test notification",
      `Hi @${user.username},\n\nYour otrails-edge invite request notifications are working.\nMessages include "[otrails-edge]" in the subject line.`
    );
    if (!result.sent) {
      return jsonResponse(
        { ok: false, notifyEmail: email, error: result.error },
        400
      );
    }
    return jsonResponse({ ok: true, notifyEmail: email, testSent: true });
  }

  return jsonResponse({ ok: true, notifyEmail: email });
}
