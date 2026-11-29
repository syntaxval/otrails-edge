import {
  clearSessionCookieHeader,
  getCookie,
  jsonResponse,
  SESSION_COOKIE,
  type PagesContext,
} from "../../_lib/auth";
import { sha256Hex } from "../../_lib/crypto";

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  const token = getCookie(context.request, SESSION_COOKIE);
  if (db && token) {
    const hash = await sha256Hex(token);
    await db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(hash)
      .run();
  }

  return jsonResponse({ ok: true }, 200, {
    "Set-Cookie": clearSessionCookieHeader(context.request),
  });
}
