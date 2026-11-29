/**
 * Cloudflare Pages Edge Middleware — Password Gate
 *
 * Runs at Cloudflare's edge BEFORE any static file (HTML, JS, /data/summary.json,
 * or /data/tiles/{z}/{x}/{y}.pbf) is served.
 *
 * - Set `SITE_PASSWORD` as an encrypted secret in Cloudflare Pages to enable auth.
 * - If `SITE_PASSWORD` is unset (e.g. public demo mode), requests pass straight through.
 */

interface Env {
  SITE_PASSWORD?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}

const COOKIE_NAME = "otrails_session";
const SESSION_PAYLOAD = "otrails-edge-authenticated-v1";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

async function signSession(secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(SESSION_PAYLOAD));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function loginPageHtml(errorMessage?: string): string {
  const errorBlock = errorMessage
    ? `<p class="err">${errorMessage}</p>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="/otrails.svg" />
  <title>Sign in — otrails-edge</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#020617;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:1rem}
    .card{width:100%;max-width:360px;background:rgba(15,23,42,.92);border:1px solid rgba(51,65,85,.7);border-radius:1rem;padding:1.75rem;box-shadow:0 24px 48px rgba(0,0,0,.5)}
    .brand{display:flex;align-items:center;gap:.75rem;margin-bottom:1.25rem}
    .brand img{width:40px;height:40px}
    .brand h1{margin:0;font-size:1.1rem;font-weight:600}
    .brand p{margin:0;font-size:.75rem;color:#94a3b8}
    label{display:block;font-size:.75rem;color:#94a3b8;margin-bottom:.4rem}
    input{width:100%;padding:.65rem .8rem;border-radius:.6rem;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:.9rem;outline:none}
    input:focus{border-color:#10b981}
    button{margin-top:.9rem;width:100%;padding:.65rem;border:0;border-radius:.6rem;background:#10b981;color:#022c22;font-weight:600;font-size:.9rem;cursor:pointer}
    button:hover{background:#34d399}
    .err{margin:.75rem 0 0;font-size:.8rem;color:#fb7185}
  </style>
</head>
<body>
  <form class="card" method="POST" action="/api/login">
    <div class="brand">
      <img src="/otrails.svg" alt="otrails-edge" />
      <div>
        <h1>otrails-edge</h1>
        <p>Private Personal Trail Atlas</p>
      </div>
    </div>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus />
    <button type="submit">Unlock Trails</button>
    ${errorBlock}
  </form>
</body>
</html>`;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const secret = context.env.SITE_PASSWORD?.trim();
  // If no SITE_PASSWORD is configured, serve openly (useful for public demo builds)
  if (!secret) {
    return context.next();
  }

  const url = new URL(context.request.url);
  const path = url.pathname;
  const isHttps = url.protocol === "https:";
  const cookieAttrs = `HttpOnly; SameSite=Lax; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}${isHttps ? "; Secure" : ""}`;

  // Allow logo on the login screen
  if (path === "/otrails.svg") {
    return context.next();
  }

  // Handle login POST
  if (path === "/api/login" && context.request.method === "POST") {
    const form = await context.request.formData();
    const submitted = String(form.get("password") ?? "");

    if (timingSafeEqual(submitted, secret)) {
      const token = await signSession(secret);
      return new Response(null, {
        status: 302,
        headers: {
          Location: "/",
          "Set-Cookie": `${COOKIE_NAME}=${token}; ${cookieAttrs}`,
        },
      });
    }

    return new Response(loginPageHtml("Incorrect password. Please try again."), {
      status: 401,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  // Handle logout POST
  if (path === "/api/logout" && context.request.method === "POST") {
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/",
        "Set-Cookie": `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
      },
    });
  }

  // Verify signed session cookie on every other request (including /data/tiles/* & /data/summary.json)
  const expectedToken = await signSession(secret);
  const cookieToken = getCookie(context.request, COOKIE_NAME);

  if (cookieToken && timingSafeEqual(cookieToken, expectedToken)) {
    return context.next();
  }

  // Block direct data/tile/API scraping with 401
  if (path.startsWith("/data/") || path.startsWith("/api/")) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // Show login page for browser navigation
  return new Response(loginPageHtml(), {
    status: 401,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
