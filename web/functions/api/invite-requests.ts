import {
  generateInviteCode,
  getAppSetting,
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";
import { sendNotificationEmail } from "../_lib/email";

interface InviteRequestRow {
  id: number;
  name: string;
  contact: string;
  message: string;
  status: string;
  invite_id: number | null;
  invite_code: string | null;
  created_at: string;
  reviewed_at: string | null;
}

/** Public endpoint: visitor submits a request for an invite code. */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }

  let body: {
    name?: string;
    contact?: string;
    message?: string;
    website?: string;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  // Silent honeypot for spam bots
  if (body.website && body.website.trim().length > 0) {
    return jsonResponse({ ok: true }, 201);
  }

  const name = (body.name ?? "").trim();
  const contact = (body.contact ?? "").trim();
  const message = (body.message ?? "").trim();

  if (name.length < 2 || name.length > 60) {
    return jsonResponse({ error: "Name must be 2 to 60 characters" }, 400);
  }
  if (contact.length < 3 || contact.length > 120) {
    return jsonResponse(
      { error: "Please enter a valid email or contact handle" },
      400
    );
  }
  if (message.length > 400) {
    return jsonResponse(
      { error: "Note must be 400 characters or fewer" },
      400
    );
  }

  // Basic duplicate throttle: avoid repeat submissions from same contact within 1 hour
  const recent = await db
    .prepare(
      `SELECT id FROM invite_requests
       WHERE lower(contact) = lower(?)
         AND status = 'pending'
         AND created_at > datetime('now', '-1 hour')`
    )
    .bind(contact)
    .first<{ id: number }>();

  if (recent) {
    return jsonResponse(
      { error: "You already have a pending invite request." },
      429
    );
  }

  const inserted = await db
    .prepare(
      "INSERT INTO invite_requests (name, contact, message) VALUES (?, ?, ?)"
    )
    .bind(name, contact, message)
    .run();

  const requestId = inserted.meta?.last_row_id ?? 0;

  // Notify admin by email if configured (never fail the request if email fails)
  const storedEmail = await getAppSetting(db, "notify_email");
  const notifyTo = storedEmail?.trim() || context.env.NOTIFY_EMAIL?.trim() || "";
  const origin = new URL(context.request.url).origin;

  let emailSent = false;
  if (notifyTo) {
    const emailBody = [
      `New invite request on otrails-edge`,
      ``,
      `Name: ${name}`,
      `Contact: ${contact}`,
      `Note: ${message || "(none)"}`,
      ``,
      `Review and generate a one-time invite in your Admin panel:`,
      `${origin}/`,
    ].join("\n");

    const result = await sendNotificationEmail(
      context.env,
      notifyTo,
      `[otrails-edge] Invite request from ${name}`,
      emailBody
    );
    emailSent = result.sent;
  }

  return jsonResponse({ ok: true, id: requestId, emailSent }, 201);
}

/** Admin only: list invite requests. */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  const { results } = await db
    .prepare(
      `SELECT r.id, r.name, r.contact, r.message, r.status,
              r.invite_id, i.code AS invite_code, r.created_at, r.reviewed_at
       FROM invite_requests r
       LEFT JOIN invites i ON i.id = r.invite_id
       ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC
       LIMIT 100`
    )
    .all<InviteRequestRow>();

  return jsonResponse({
    requests: results.map((r) => ({
      id: r.id,
      name: r.name,
      contact: r.contact,
      message: r.message,
      status: r.status,
      inviteId: r.invite_id,
      inviteCode: r.invite_code,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
    })),
  });
}

/** Admin only: approve (generates a single-use invite) or dismiss a request. */
export async function onRequestPatch(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) {
    return jsonResponse({ error: "D1 database not configured" }, 503);
  }
  const user = await getAuthenticatedUser(db, context.request);
  if (!user || !user.isAdmin) {
    return jsonResponse({ error: "Admin access required" }, 403);
  }

  let body: {
    id?: number;
    action?: "approve" | "dismiss";
    expiresDays?: number | null;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const reqId = Number(body.id);
  if (!Number.isFinite(reqId) || reqId <= 0) {
    return jsonResponse({ error: "Valid request id is required" }, 400);
  }

  const existing = await db
    .prepare(
      "SELECT id, name, contact, status FROM invite_requests WHERE id = ?"
    )
    .bind(reqId)
    .first<{ id: number; name: string; contact: string; status: string }>();

  if (!existing) {
    return jsonResponse({ error: "Invite request not found" }, 404);
  }

  if (body.action === "dismiss") {
    await db
      .prepare(
        `UPDATE invite_requests
         SET status = 'dismissed', reviewed_at = datetime('now')
         WHERE id = ?`
      )
      .bind(reqId)
      .run();
    return jsonResponse({ ok: true, status: "dismissed" });
  }

  if (body.action !== "approve") {
    return jsonResponse({ error: "Action must be approve or dismiss" }, 400);
  }

  const code = generateInviteCode();
  const note = `${existing.name} (${existing.contact})`.slice(0, 140);
  const expiresDays =
    typeof body.expiresDays === "number" && body.expiresDays > 0
      ? Math.min(365, Math.round(body.expiresDays))
      : 14;
  const expiresAt = new Date(
    Date.now() + expiresDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const invRes = await db
    .prepare(
      `INSERT INTO invites (code, note, max_uses, expires_at, created_by)
       VALUES (?, ?, 1, ?, ?)`
    )
    .bind(code, note, expiresAt, user.id)
    .run();

  const inviteId = invRes.meta?.last_row_id ?? null;

  await db
    .prepare(
      `UPDATE invite_requests
       SET status = 'approved', invite_id = ?, reviewed_at = datetime('now')
       WHERE id = ?`
    )
    .bind(inviteId, reqId)
    .run();

  const origin = new URL(context.request.url).origin;
  return jsonResponse({
    ok: true,
    status: "approved",
    invite: {
      id: inviteId,
      code,
      note,
      maxUses: 1,
      expiresAt,
      signupUrl: `${origin}/?invite=${encodeURIComponent(code)}`,
    },
  });
}
