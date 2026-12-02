import { useState } from "react";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";

export interface AuthUser {
  id: number;
  username: string;
  isAdmin: boolean;
}

interface AuthScreenProps {
  hasUsers: boolean;
  inviteRequired: boolean;
  initialMode?: "login" | "signup";
  initialInviteCode?: string;
  onBack?: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

type ScreenMode = "login" | "signup" | "request";

export function AuthScreen({
  hasUsers,
  inviteRequired,
  initialMode,
  initialInviteCode = "",
  onBack,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<ScreenMode>(
    initialInviteCode
      ? "signup"
      : (initialMode ?? (hasUsers ? "login" : "signup"))
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Request-access form state
  const [reqName, setReqName] = useState("");
  const [reqContact, setReqContact] = useState("");
  const [reqMessage, setReqMessage] = useState("");
  const [reqHoneypot, setReqHoneypot] = useState("");
  const [reqSubmitted, setReqSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setError(null);
    setSubmitting(true);
    try {
      const endpoint =
        mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          ...(mode === "signup" && inviteRequired ? { inviteCode } : {}),
        }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Authentication failed");
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/invite-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: reqName,
          contact: reqContact,
          message: reqMessage,
          website: reqHoneypot,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Could not submit request");
        return;
      }
      setReqSubmitted(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-slate-950 p-4 text-slate-100">
      <div className="w-full max-w-sm">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to overview & demo
          </button>
        )}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-7 shadow-2xl">
          <div className="mb-6 flex items-center gap-3">
            <img src="/otrails.svg" alt="otrails-edge" className="h-10 w-10" />
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-100">
                otrails-edge
              </h1>
              <p className="text-xs text-slate-400">
                {!hasUsers
                  ? "Create your admin account"
                  : mode === "login"
                    ? "Sign in to your trail map"
                    : mode === "request"
                      ? "Request a personal invite code"
                      : "Create a new account"}
              </p>
            </div>
          </div>

          {mode === "request" ? (
            reqSubmitted ? (
              <div className="space-y-4 py-2 text-center">
                <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Request sent
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    The site owner has been notified and will send you a
                    one-time invite link once approved.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReqSubmitted(false);
                    setMode("login");
                    setError(null);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  Back to sign in
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestInvite} className="space-y-3.5">
                {/* Hidden honeypot */}
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={reqHoneypot}
                  onChange={(e) => setReqHoneypot(e.target.value)}
                  className="hidden"
                />

                <div>
                  <label
                    htmlFor="req-name"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Your name
                  </label>
                  <input
                    id="req-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    placeholder="Alex"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="req-contact"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Email or contact handle
                  </label>
                  <input
                    id="req-contact"
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={reqContact}
                    onChange={(e) => setReqContact(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="req-message"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Short note (optional)
                  </label>
                  <textarea
                    id="req-message"
                    rows={3}
                    maxLength={400}
                    value={reqMessage}
                    onChange={(e) => setReqMessage(e.target.value)}
                    placeholder="Where did you hear about otrails-edge?"
                    className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {error && <p className="text-xs text-rose-400">{error}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Mail className="h-4 w-4" />
                  {submitting ? "Sending request…" : "Request invite"}
                </button>
              </form>
            )
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="auth-username"
                  className="mb-1 block text-xs text-slate-400"
                >
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="your-username"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1 block text-xs text-slate-400"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {mode === "signup" && inviteRequired && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="auth-invite"
                      className="block text-xs text-slate-400"
                    >
                      Invite code
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode("request");
                        setError(null);
                      }}
                      className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                    >
                      Need an invite?
                    </button>
                  </div>
                  <input
                    id="auth-invite"
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="OTR-XXXX-XXXX"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {submitting
                  ? "Please wait…"
                  : mode === "signup"
                    ? "Create account"
                    : "Sign in"}
              </button>
            </form>
          )}

          {hasUsers && (
            <div className="mt-5 border-t border-slate-800 pt-4 text-center text-xs text-slate-400">
              {mode === "login" ? (
                <>
                  New here?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setError(null);
                    }}
                    className="font-medium text-emerald-400 hover:text-emerald-300"
                  >
                    Create an account
                  </button>
                </>
              ) : mode === "request" ? (
                <>
                  Already have an invite code?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setError(null);
                    }}
                    className="font-medium text-emerald-400 hover:text-emerald-300"
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError(null);
                    }}
                    className="font-medium text-emerald-400 hover:text-emerald-300"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
