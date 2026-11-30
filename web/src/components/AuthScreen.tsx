import { useState } from "react";
import { ArrowLeft } from "lucide-react";

export interface AuthUser {
  id: number;
  username: string;
  isAdmin: boolean;
}

interface AuthScreenProps {
  hasUsers: boolean;
  inviteRequired: boolean;
  initialMode?: "login" | "signup";
  onBack?: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthScreen({
  hasUsers,
  inviteRequired,
  initialMode,
  onBack,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "signup">(
    initialMode ?? (hasUsers ? "login" : "signup")
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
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
                  ? "Sign in to your trail atlas"
                  : "Create a new account"}
            </p>
          </div>
        </div>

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
              <label
                htmlFor="auth-invite"
                className="mb-1 block text-xs text-slate-400"
              >
                Invite code
              </label>
              <input
                id="auth-invite"
                type="password"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Ask the site owner"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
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
                ? "Create Account"
                : "Sign In"}
          </button>
        </form>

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
