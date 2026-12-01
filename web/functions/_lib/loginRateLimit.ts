import type { D1Database } from "./auth";

/** Failed attempts allowed per username inside the rolling window. */
const MAX_USER_FAILURES = 5;
/** Higher IP budget so shared NAT / office Wi‑Fi is less likely to lock everyone out. */
const MAX_IP_FAILURES = 25;
const WINDOW_MINUTES = 15;
const LOCKOUT_MINUTES = 15;

export type RateLimitDecision =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number };

interface RateLimitRow {
  fail_count: number;
  window_started_at: string;
  locked_until: string | null;
}

function userBucket(username: string): string {
  return `user:${username}`;
}

function ipBucket(ip: string): string {
  return `ip:${ip}`;
}

export function getClientIp(request: Request): string {
  const cf = request.headers.get("CF-Connecting-IP")?.trim();
  if (cf) return cf;
  const xff = request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim();
  if (xff) return xff;
  return "unknown";
}

function retryAfterSeconds(lockedUntilIso: string): number {
  const ms = Date.parse(lockedUntilIso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 60;
  return Math.max(1, Math.ceil(ms / 1000));
}

async function tableReady(db: D1Database): Promise<boolean> {
  try {
    const row = await db
      .prepare(
        "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'login_rate_limits'"
      )
      .first<{ ok: number }>();
    return Boolean(row?.ok);
  } catch {
    return false;
  }
}

async function readBucket(
  db: D1Database,
  key: string
): Promise<RateLimitRow | null> {
  return db
    .prepare(
      `SELECT fail_count, window_started_at, locked_until
       FROM login_rate_limits
       WHERE bucket_key = ?`
    )
    .bind(key)
    .first<RateLimitRow>();
}

async function checkBucket(
  db: D1Database,
  key: string
): Promise<RateLimitDecision> {
  const row = await readBucket(db, key);
  if (!row?.locked_until) return { ok: true };

  const lockedMs = Date.parse(row.locked_until);
  if (!Number.isFinite(lockedMs) || lockedMs <= Date.now()) {
    // Lock expired — clear so the next attempt starts a fresh window.
    await db
      .prepare("DELETE FROM login_rate_limits WHERE bucket_key = ?")
      .bind(key)
      .run();
    return { ok: true };
  }

  return { ok: false, retryAfterSeconds: retryAfterSeconds(row.locked_until) };
}

/**
 * Returns whether this login attempt is allowed under username + IP budgets.
 * No-ops (allows) if migration 0004 has not been applied yet.
 */
export async function assertLoginAllowed(
  db: D1Database,
  username: string,
  ip: string
): Promise<RateLimitDecision> {
  if (!(await tableReady(db))) return { ok: true };

  if (username) {
    const userDecision = await checkBucket(db, userBucket(username));
    if (!userDecision.ok) return userDecision;
  }

  return checkBucket(db, ipBucket(ip));
}

async function bumpFailure(
  db: D1Database,
  key: string,
  maxFailures: number
): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const row = await readBucket(db, key);

  let failCount = 1;
  let windowStartedAt = nowIso;
  let lockedUntil: string | null = null;

  if (row) {
    const lockedMs = row.locked_until ? Date.parse(row.locked_until) : NaN;
    if (Number.isFinite(lockedMs) && lockedMs > Date.now()) {
      // Already locked — keep state, bump updated_at only.
      await db
        .prepare(
          `UPDATE login_rate_limits
           SET updated_at = datetime('now')
           WHERE bucket_key = ?`
        )
        .bind(key)
        .run();
      return;
    }

    const windowStartMs = Date.parse(row.window_started_at);
    const windowOpen =
      Number.isFinite(windowStartMs) &&
      now.getTime() - windowStartMs < WINDOW_MINUTES * 60 * 1000;

    if (windowOpen) {
      failCount = row.fail_count + 1;
      windowStartedAt = row.window_started_at;
    }
  }

  if (failCount >= maxFailures) {
    lockedUntil = new Date(
      now.getTime() + LOCKOUT_MINUTES * 60 * 1000
    ).toISOString();
  }

  await db
    .prepare(
      `INSERT INTO login_rate_limits
         (bucket_key, fail_count, window_started_at, locked_until, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(bucket_key) DO UPDATE SET
         fail_count = excluded.fail_count,
         window_started_at = excluded.window_started_at,
         locked_until = excluded.locked_until,
         updated_at = datetime('now')`
    )
    .bind(key, failCount, windowStartedAt, lockedUntil)
    .run();
}

/** Record a failed password check against both the username and client IP. */
export async function recordLoginFailure(
  db: D1Database,
  username: string,
  ip: string
): Promise<void> {
  if (!(await tableReady(db))) return;

  if (username) {
    await bumpFailure(db, userBucket(username), MAX_USER_FAILURES);
  }
  await bumpFailure(db, ipBucket(ip), MAX_IP_FAILURES);
}

/**
 * Clear the username failure counter after a successful login.
 * Intentionally leaves the IP bucket intact so a valid account on the same IP
 * cannot reset the IP-level password-spraying counter.
 */
export async function clearLoginFailures(
  db: D1Database,
  username: string
): Promise<void> {
  if (!username || !(await tableReady(db))) return;

  await db
    .prepare("DELETE FROM login_rate_limits WHERE bucket_key = ?")
    .bind(userBucket(username))
    .run();
}

export function tooManyAttemptsResponse(retryAfterSeconds: number): Response {
  return new Response(
    JSON.stringify({
      error: "Too many failed sign-in attempts. Try again later.",
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}
