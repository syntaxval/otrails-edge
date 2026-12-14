import { generateToken, sha256Hex } from "./crypto";

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{
    success: boolean;
    meta?: { last_row_id?: number; changes?: number };
  }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

export interface Env {
  DB?: D1Database;
  SITE_PASSWORD?: string;
  INVITE_CODE?: string;
  RESEND_API_KEY?: string;
  NOTIFY_EMAIL?: string;
  NOTIFY_FROM?: string;
  GITHUB_SYNC_TOKEN?: string;
  GITHUB_REPO?: string;
}

export interface PagesContext {
  request: Request;
  env: Env;
  params: Record<string, string>;
  next: () => Promise<Response>;
}

export interface AuthUser {
  id: number;
  username: string;
  isAdmin: boolean;
}

export const SESSION_COOKIE = "otrails_session";
const SESSION_DAYS = 14;

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function buildSessionCookieHeader(
  token: string,
  request: Request
): string {
  const isHttps = new URL(request.url).protocol === "https:";
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${isHttps ? "; Secure" : ""}`;
}

export function clearSessionCookieHeader(request: Request): string {
  const isHttps = new URL(request.url).protocol === "https:";
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${isHttps ? "; Secure" : ""}`;
}

export async function createSession(
  db: D1Database,
  userId: number
): Promise<string> {
  const token = generateToken("sess_", 32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(
    Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  await db
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
    )
    .bind(tokenHash, userId, expiresAt)
    .run();

  return token;
}

export async function getSessionUser(
  db: D1Database,
  request: Request
): Promise<AuthUser | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.is_admin
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
    )
    .bind(tokenHash)
    .first<{ id: number; username: string; is_admin: number }>();

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    isAdmin: row.is_admin === 1,
  };
}

export async function getPatUser(
  db: D1Database,
  request: Request
): Promise<AuthUser | null> {
  const auth = request.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice("Bearer ".length).trim();
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.is_admin, p.id AS pat_id
       FROM pats p
       JOIN users u ON u.id = p.user_id
       WHERE p.token_hash = ?`
    )
    .bind(tokenHash)
    .first<{ id: number; username: string; is_admin: number; pat_id: number }>();

  if (!row) return null;

  await db
    .prepare("UPDATE pats SET last_used_at = datetime('now') WHERE id = ?")
    .bind(row.pat_id)
    .run();

  return {
    id: row.id,
    username: row.username,
    isAdmin: row.is_admin === 1,
  };
}

/** Authenticates via either browser session cookie OR Bearer PAT token. */
export async function getAuthenticatedUser(
  db: D1Database,
  request: Request
): Promise<AuthUser | null> {
  const patUser = await getPatUser(db, request);
  if (patUser) return patUser;
  return getSessionUser(db, request);
}

const INVITE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Generates a human-friendly invite code such as OTR-7K4M-9P2X. */
export function generateInviteCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let chars = "";
  for (let i = 0; i < bytes.length; i++) {
    chars += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return `OTR-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export async function getAppSetting(
  db: D1Database,
  key: string
): Promise<string | null> {
  try {
    const row = await db
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function setAppSetting(
  db: D1Database,
  key: string,
  value: string
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(key, value)
    .run();
}
