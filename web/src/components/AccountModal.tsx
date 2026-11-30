import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, KeyRound, LogOut, Shield, Trash2, X } from "lucide-react";
import {
  type AdminDataBundle,
  AdminPanel,
  type AdminStats,
  type AdminUserRow,
  type InviteItem,
  type InviteRequestItem,
} from "./AdminPanel";
import type { AuthUser } from "./AuthScreen";

interface PatItem {
  id: number;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface AccountModalProps {
  user: AuthUser;
  onClose: () => void;
  onLogout: () => void;
}

const EMPTY_ADMIN_DATA: AdminDataBundle = {
  stats: {
    totalUsers: 0,
    pendingRequests: 0,
    activeInvites: 0,
    totalTracks: 0,
  },
  users: [],
  requests: [],
  invites: [],
  notifyEmail: "",
  resendConfigured: false,
};

export function AccountModal({ user, onClose, onLogout }: AccountModalProps) {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<"account" | "admin">("account");

  const [pats, setPats] = useState<PatItem[]>([]);
  const [adminData, setAdminData] = useState<AdminDataBundle>(EMPTY_ADMIN_DATA);

  const [patLabel, setPatLabel] = useState("My Mac CLI");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwStatus, setPwStatus] = useState<{ ok?: string; err?: string }>({});

  // Smooth height animation via ResizeObserver on inner content
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [bodyHeight, setBodyHeight] = useState<number | null>(null);

  const loadPats = useCallback(async () => {
    try {
      const res = await fetch("/api/pats");
      if (res.ok) {
        const data = (await res.json()) as { pats: PatItem[] };
        setPats(data.pats);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!user.isAdmin) return;
    try {
      const [statsRes, reqRes, invRes] = await Promise.all([
        fetch("/api/admin-stats"),
        fetch("/api/invite-requests"),
        fetch("/api/admin-invites"),
      ]);

      const next: AdminDataBundle = {
        ...EMPTY_ADMIN_DATA,
      };

      if (statsRes.ok) {
        const data = (await statsRes.json()) as {
          stats: AdminStats;
          users: AdminUserRow[];
          notifications: { notifyEmail: string; resendConfigured: boolean };
        };
        next.stats = data.stats;
        next.users = data.users;
        next.notifyEmail = data.notifications.notifyEmail;
        next.resendConfigured = data.notifications.resendConfigured;
      }

      if (reqRes.ok) {
        const data = (await reqRes.json()) as { requests: InviteRequestItem[] };
        next.requests = data.requests;
      }

      if (invRes.ok) {
        const data = (await invRes.json()) as { invites: InviteItem[] };
        next.invites = data.invites;
      }

      setAdminData(next);
    } catch {
      // ignore
    }
  }, [user.isAdmin]);

  // Preload PATs + Admin data before revealing modal so it fades in at its final height
  useEffect(() => {
    let active = true;
    const safetyTimer = window.setTimeout(() => {
      if (active) setReady(true);
    }, 650);

    Promise.all([loadPats(), loadAdminData()]).finally(() => {
      window.clearTimeout(safetyTimer);
      if (active) setReady(true);
    });

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
    };
  }, [loadPats, loadAdminData]);

  // Measure active tab content height so height transitions smoothly when switching tabs or expanding banners
  useEffect(() => {
    if (!ready) return;
    const el = contentRef.current;
    if (!el) return;

    function measure() {
      if (!el) return;
      const maxAllowed = Math.floor(window.innerHeight * 0.88 - 116);
      const natural = Math.ceil(el.scrollHeight);
      setBodyHeight(Math.min(natural, Math.max(240, maxAllowed)));
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ready, tab]);

  async function handleCreatePat(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/pats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: patLabel }),
    });
    if (res.ok) {
      const data = (await res.json()) as { token: string };
      setNewToken(data.token);
      setCopied(false);
      await loadPats();
    }
  }

  async function handleDeletePat(id: number) {
    const res = await fetch(`/api/pats?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      await loadPats();
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwStatus({});
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok) {
      setPwStatus({ err: data.error ?? "Failed to update password" });
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setPwStatus({ ok: "Password updated." });
  }

  async function copyToken() {
    if (!newToken) return;
    await navigator.clipboard.writeText(newToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const pendingCount = adminData.stats.pendingRequests;

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 grid place-items-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {ready && (
        <div className="modal-panel-in flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900 shadow-2xl">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-semibold text-slate-100">
                @{user.username}
              </span>
              {user.isAdmin && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                  <Shield className="h-3 w-3" />
                  Admin
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close account modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Tabs for Admins */}
          {user.isAdmin && (
            <div className="flex shrink-0 gap-1 border-b border-slate-800 bg-slate-950/40 px-5 py-2">
              <button
                type="button"
                onClick={() => setTab("account")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === "account"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                }`}
              >
                Account & PATs
              </button>
              <button
                type="button"
                onClick={() => setTab("admin")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === "admin"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                }`}
              >
                Admin, invites & stats
                {pendingCount > 0 && (
                  <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                    {pendingCount}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Smoothly height-animated Body */}
          <div
            style={bodyHeight !== null ? { height: `${bodyHeight}px` } : undefined}
            className="overflow-y-auto transition-[height] duration-250 ease-out"
          >
            <div ref={contentRef} className="p-5">
              {tab === "admin" && user.isAdmin ? (
                <div key="admin" className="tab-panel-in">
                  <AdminPanel data={adminData} onRefresh={loadAdminData} />
                </div>
              ) : (
                <div key="account" className="tab-panel-in space-y-6">
                  {/* CLI PATs */}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                      CLI Personal Access Tokens (PATs)
                    </div>
                    <p className="text-xs text-slate-400">
                      Generate a token to upload locally baked Garmin trails
                      directly to your account via the Rust CLI.
                    </p>

                    <form onSubmit={handleCreatePat} className="flex gap-2">
                      <input
                        type="text"
                        value={patLabel}
                        onChange={(e) => setPatLabel(e.target.value)}
                        placeholder="Token label (e.g. MacBook)"
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400"
                      >
                        Generate PAT
                      </button>
                    </form>

                    {newToken && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs">
                        <div className="mb-1.5 font-medium text-emerald-300">
                          Copy your PAT now (shown only once), then run{" "}
                          <code className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-emerald-200">
                            otrails-edge auth
                          </code>
                          :
                        </div>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 overflow-x-auto rounded-lg bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-200">
                            {newToken}
                          </code>
                          <button
                            type="button"
                            onClick={copyToken}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                          >
                            {copied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copied ? "Copied" : "Copy PAT"}
                          </button>
                        </div>
                      </div>
                    )}

                    {pats.length > 0 && (
                      <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
                        {pats.map((p) => (
                          <li
                            key={p.id}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <div>
                              <div className="font-medium text-slate-200">
                                {p.label}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Created {p.createdAt.slice(0, 10)}
                                {p.lastUsedAt
                                  ? ` · Last used ${p.lastUsedAt.slice(0, 10)}`
                                  : " · Never used"}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeletePat(p.id)}
                              title="Revoke token"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {/* Change own password */}
                  <section className="space-y-2.5 border-t border-slate-800 pt-5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Change password
                    </div>
                    <form onSubmit={handleChangePassword} className="space-y-2">
                      <input
                        type="password"
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Current password"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="New password (min 8 characters)"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs">
                          {pwStatus.ok && (
                            <span className="text-emerald-400">
                              {pwStatus.ok}
                            </span>
                          )}
                          {pwStatus.err && (
                            <span className="text-rose-400">
                              {pwStatus.err}
                            </span>
                          )}
                        </span>
                        <button
                          type="submit"
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                        >
                          Update password
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
