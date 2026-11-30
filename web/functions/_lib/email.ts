import type { Env } from "./auth";

export interface EmailSendResult {
  sent: boolean;
  error?: string;
}

/**
 * Sends a plain-text notification email via Resend.
 * Requires RESEND_API_KEY in Cloudflare Pages secrets.
 * Optional NOTIFY_FROM defaults to Resend's onboarding sender for zero-DNS setup.
 */
export async function sendNotificationEmail(
  env: Env,
  toEmail: string,
  subject: string,
  text: string
): Promise<EmailSendResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const to = toEmail.trim();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY secret is not configured" };
  }
  if (!to || !to.includes("@")) {
    return { sent: false, error: "Notification email is not configured" };
  }

  const from =
    env.NOTIFY_FROM?.trim() || "otrails-edge <onboarding@resend.dev>";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        sent: false,
        error: `Resend HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ""}`,
      };
    }

    return { sent: true };
  } catch (err: unknown) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Failed to send email",
    };
  }
}
