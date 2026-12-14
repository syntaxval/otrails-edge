import {
  getAuthenticatedUser,
  jsonResponse,
  type PagesContext,
} from "../_lib/auth";

const DEFAULT_REPO = "syntaxval/otrails-edge";
const WORKFLOW_FILE = "garmin-sync.yml";
const DEFAULT_REF = "main";
const DEFAULT_DAYS = 14;
const DEFAULT_TRIM_METERS = 150;

interface GitHubWorkflowRun {
  id: number;
  status: string;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  html_url: string;
  event: string;
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "otrails-edge",
  };
}

function resolveRepo(envRepo?: string): string {
  const trimmed = envRepo?.trim();
  return trimmed && trimmed.includes("/") ? trimmed : DEFAULT_REPO;
}

/**
 * GET /api/garmin-sync
 * Returns whether GitHub Actions sync is configured and the latest workflow run status.
 * Admin-only (since the Garmin sync workflow pulls from the owner's Garmin Connect account).
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  if (!user.isAdmin) return jsonResponse({ error: "Forbidden" }, 403);

  const token = context.env.GITHUB_SYNC_TOKEN?.trim();
  if (!token) {
    return jsonResponse({ configured: false, latestRun: null });
  }

  const repo = resolveRepo(context.env.GITHUB_REPO);
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=1`;

  let res: Response;
  try {
    res = await fetch(url, { headers: githubHeaders(token) });
  } catch (err) {
    return jsonResponse(
      {
        configured: true,
        error: `Failed to reach GitHub API: ${err instanceof Error ? err.message : "network error"}`,
        latestRun: null,
      },
      502
    );
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return jsonResponse(
      {
        configured: true,
        error: `GitHub API returned HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
        latestRun: null,
      },
      res.status === 401 || res.status === 403 ? 502 : res.status
    );
  }

  const data = (await res.json()) as { workflow_runs?: GitHubWorkflowRun[] };
  const run = data.workflow_runs?.[0] ?? null;

  return jsonResponse({
    configured: true,
    latestRun: run
      ? {
          id: run.id,
          status: run.status,
          conclusion: run.conclusion,
          createdAt: run.created_at,
          updatedAt: run.updated_at,
          htmlUrl: run.html_url,
          event: run.event,
        }
      : null,
  });
}

/**
 * POST /api/garmin-sync
 * Dispatches the garmin-sync.yml GitHub Actions workflow immediately.
 * Optional JSON body: { days?: number, trimMeters?: number }
 */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const db = context.env.DB;
  if (!db) return jsonResponse({ error: "D1 database not configured" }, 503);

  const user = await getAuthenticatedUser(db, context.request);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  if (!user.isAdmin) return jsonResponse({ error: "Forbidden" }, 403);

  const token = context.env.GITHUB_SYNC_TOKEN?.trim();
  if (!token) {
    return jsonResponse(
      { error: "GITHUB_SYNC_TOKEN is not configured on Cloudflare Pages" },
      503
    );
  }

  let days = DEFAULT_DAYS;
  let trimMeters = DEFAULT_TRIM_METERS;
  const contentType = context.request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await context.request.json()) as {
        days?: number;
        trimMeters?: number;
      };
      if (typeof body.days === "number" && Number.isFinite(body.days)) {
        days = Math.min(365, Math.max(1, Math.round(body.days)));
      }
      if (
        typeof body.trimMeters === "number" &&
        Number.isFinite(body.trimMeters)
      ) {
        trimMeters = Math.min(1000, Math.max(0, Math.round(body.trimMeters)));
      }
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }
  }

  const repo = resolveRepo(context.env.GITHUB_REPO);
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/dispatches`;
  const dispatchedAt = new Date().toISOString();

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        ...githubHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ref: DEFAULT_REF,
        inputs: {
          days: String(days),
          trim_meters: String(trimMeters),
        },
      }),
    });
  } catch (err) {
    return jsonResponse(
      {
        error: `Failed to reach GitHub API: ${err instanceof Error ? err.message : "network error"}`,
      },
      502
    );
  }

  if (res.status !== 204 && !res.ok) {
    const detail = await res.text().catch(() => "");
    return jsonResponse(
      {
        error: `GitHub dispatch failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      },
      502
    );
  }

  return jsonResponse(
    {
      ok: true,
      dispatchedAt,
      days,
      trimMeters,
    },
    202
  );
}
