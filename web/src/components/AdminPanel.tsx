import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Link2,
  Mail,
  Send,
  Ticket,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";

interface InviteRequestItem {
  id: number;
  name: string;
  contact: string;
  message: string;
  status: string;
  inviteId: number | null;
  inviteCode: string | null;
  createdAt: string;
}

interface InviteItem {
  id: number;
  code: string;
  note: string;
  maxUses: number;
  useCount: number;
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  redeemedBy: string[];
  signupUrl: string;
}

interface AdminUserRow {
  id: number;
  username: string;
  isAdmin: boolean;
  createdAt: string;
  lastSyncedAt: string | null;
  trackCount: number;
  inviteCode: string | null;
  inviteNote: string | null;
}

interface AdminStats {
  totalUsers: number;
  pendingRequests: number;
  activeInvites: number;
  totalTracks: number;
}

interface AdminPanelProps {
  onPendingCountChange?: (count: number) => void;
}

export function AdminPanel({ onPendingCountChange }: AdminPanelProps) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [requests, setRequests] = useState<InviteRequestItem[]>([]);
  const [invites, setInvites] = useState<InviteItem[]>([]);

  // Notification email state
  const [notifyEmail, setNotifyEmail] = useState("");
  const [resendConfigured, setResendConfigured] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ ok?: string; err?: string }>(
    {}
  );
  const [savingEmail, setSavingEmail] = useState(false);

  // Create invite state
  const [inviteNote, setInviteNote] = useState("");
  const [inviteMaxUses, setInviteMaxUses] = useState(1);
  const [inviteExpiresDays, setInviteExpiresDays] = useState(14);
  const [justCreatedUrl, setJustCreatedUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Admin password reset state
  const [resetUsername, setResetUsername] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetStatus, setResetStatus] = useState<{ ok?: string; err?: string }>(
    {}
  );

  async function loadAll() {
    const [statsRes, reqRes, invRes] = await Promise.all([
      fetch("/api/admin-stats"),
      fetch("/api/invite-requests"),
      fetch("/api/admin-invites"),
    ]);

    if (statsRes.ok) {
      const data = (await statsRes.json()) as {
        stats: AdminStats;
        users: AdminUserRow[];
        notifications: { notifyEmail: string; resendConfigured: boolean };
      };
      setStats(data.stats);
      setUsers(data.users);
      setNotifyEmail(data.notifications.notifyEmail);
      setResendConfigured(data.notifications.resendConfigured);
      onPendingCountChange?.(data.stats.pendingRequests);
    }

    if (reqRes.ok) {
      const data = (await reqRes.json()) as { requests: InviteRequestItem[] };
      setRequests(data.requests);
    }

    if (invRes.ok) {
      const data = (await invRes.json()) as { invites: InviteItem[] };
      setInvites(data.invites);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function copyText(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2000);
  }

  async function handleSaveNotifyEmail(sendTest: boolean) {
    setEmailStatus({});
    setSavingEmail(true);
    try {
      const res = await fetch("/api/admin-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifyEmail, sendTest }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        testSent?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setEmailStatus({ err: data.error ?? "Failed to save email" });
        return;
      }
      setEmailStatus({
        ok: data.testSent
          ? "Saved and test email sent."
          : "Notification email saved.",
      });
    } catch {
      setEmailStatus({ err: "Network error" });
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleReviewRequest(id: number, action: "approve" | "dismiss") {
    const res = await fetch("/api/invite-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, expiresDays: 14 }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        invite?: { signupUrl: string };
      };
      if (data.invite?.signupUrl) {
        setJustCreatedUrl(data.invite.signupUrl);
      }
      await loadAll();
    }
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin-invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        note: inviteNote,
        maxUses: inviteMaxUses,
        expiresDays: inviteExpiresDays > 0 ? inviteExpiresDays : null,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { invite: { signupUrl: string } };
      setInviteNote("");
      setJustCreatedUrl(data.invite.signupUrl);
      await loadAll();
    }
  }

  async function handleRevokeInvite(id: number) {
    const res = await fetch(`/api/admin-invites?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
    }
  }

  async function handleAdminReset(e: React.FormEvent) {
    e.preventDefault();
    setResetStatus({});
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUsername: resetUsername,
        newPassword: resetPassword,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      resetUser?: string;
      error?: string;
    };
    if (!res.ok) {
      setResetStatus({ err: data.error ?? "Failed to reset password" });
      return;
    }
    setResetUsername("");
    setResetPassword("");
    setResetStatus({ ok: `Password reset for @${data.resetUser}.` });
  }

  const pendingRequests = requests.filter((r) => r.status === "pending");

  return (
    <div className="space-y-6">
      {/* Stats Strip */}
      {stats && (
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-center">
            <div className="text-base font-semibold text-slate-100">
              {stats.totalUsers}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              Users
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-center">
            <div className="text-base font-semibold text-amber-300">
              {stats.pendingRequests}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              Pending
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-center">
            <div className="text-base font-semibold text-emerald-300">
              {stats.activeInvites}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              Invites
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-center">
            <div className="text-base font-semibold text-slate-100">
              {stats.totalTracks}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              Tracks
            </div>
          </div>
        </div>
      )}

      {/* Email Notifications */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Mail className="h-3.5 w-3.5 text-emerald-400" />
            Email notifications
          </div>
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
              resendConfigured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {resendConfigured ? "Resend active" : "RESEND_API_KEY not set"}
          </span>
        </div>
        <p className="text-xs text-slate-400">
          Set your Resend account email address to receive new invite request
          notifications. Emails include{" "}
          <code className="text-slate-300">[otrails-edge]</code> in the subject
          line.
        </p>
        <div className="flex gap-2">
          <input
            type="email"
            value={notifyEmail}
            onChange={(e) => setNotifyEmail(e.target.value)}
            placeholder="you@example.com"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={savingEmail}
            onClick={() => handleSaveNotifyEmail(false)}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            disabled={savingEmail || !resendConfigured || !notifyEmail.trim()}
            onClick={() => handleSaveNotifyEmail(true)}
            title="Save and send a test email"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-40"
          >
            <Send className="h-3 w-3" />
            Test
          </button>
        </div>
        {emailStatus.ok && (
          <p className="text-xs text-emerald-400">{emailStatus.ok}</p>
        )}
        {emailStatus.err && (
          <p className="text-xs text-rose-400">{emailStatus.err}</p>
        )}
      </section>

      {/* Pending Invite Requests */}
      <section className="space-y-2.5 border-t border-slate-800 pt-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <UserPlus className="h-3.5 w-3.5 text-amber-400" />
          Invite requests ({pendingRequests.length} pending)
        </div>

        {pendingRequests.length === 0 ? (
          <p className="text-xs text-slate-500">No pending invite requests.</p>
        ) : (
          <ul className="space-y-2">
            {pendingRequests.map((req) => (
              <li
                key={req.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100">
                      {req.name}{" "}
                      <span className="font-normal text-slate-400">
                        ({req.contact})
                      </span>
                    </div>
                    {req.message && (
                      <p className="mt-1 text-slate-400">{req.message}</p>
                    )}
                    <div className="mt-1 text-[10px] text-slate-500">
                      Requested {req.createdAt.slice(0, 16).replace("T", " ")}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleReviewRequest(req.id, "approve")}
                      className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-emerald-950 hover:bg-emerald-400"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewRequest(req.id, "dismiss")}
                      title="Dismiss request"
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Newly created invite link banner */}
      {justCreatedUrl && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs">
          <div className="mb-1.5 font-medium text-emerald-300">
            Invite link ready to share:
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded-lg bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-200">
              {justCreatedUrl}
            </code>
            <button
              type="button"
              onClick={() => copyText("new-invite", justCreatedUrl)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              {copiedKey === "new-invite" ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "new-invite" ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      )}

      {/* Generate & Manage Invites */}
      <section className="space-y-3 border-t border-slate-800 pt-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Ticket className="h-3.5 w-3.5 text-emerald-400" />
          Invite codes
        </div>

        <form onSubmit={handleCreateInvite} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={inviteNote}
              onChange={(e) => setInviteNote(e.target.value)}
              placeholder="Who is this invite for? (optional)"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400"
            >
              Generate
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <label className="flex items-center gap-1.5">
              Uses:
              <span className="relative inline-flex items-center">
                <select
                  value={inviteMaxUses}
                  onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                  className="appearance-none rounded-lg border border-slate-700 bg-slate-950 py-1 pr-7 pl-2.5 text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value={1}>1 (single-use)</option>
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400" />
              </span>
            </label>
            <label className="flex items-center gap-1.5">
              Expires:
              <span className="relative inline-flex items-center">
                <select
                  value={inviteExpiresDays}
                  onChange={(e) => setInviteExpiresDays(Number(e.target.value))}
                  className="appearance-none rounded-lg border border-slate-700 bg-slate-950 py-1 pr-7 pl-2.5 text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={0}>Never</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400" />
              </span>
            </label>
          </div>
        </form>

        {invites.length > 0 && (
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
            {invites.map((inv) => {
              const expired =
                inv.expiresAt !== null &&
                new Date(inv.expiresAt).getTime() < Date.now();
              const usedUp = inv.useCount >= inv.maxUses;
              const active = !inv.revokedAt && !expired && !usedUp;
              return (
                <li
                  key={inv.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <code className="font-mono font-semibold text-slate-100">
                        {inv.code}
                      </code>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          inv.revokedAt
                            ? "bg-rose-500/15 text-rose-300"
                            : usedUp
                              ? "bg-slate-800 text-slate-400"
                              : expired
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        {inv.revokedAt
                          ? "Revoked"
                          : usedUp
                            ? "Claimed"
                            : expired
                              ? "Expired"
                              : `${inv.useCount}/${inv.maxUses} used`}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">
                      {inv.note || "No note"}
                      {inv.redeemedBy.length > 0 &&
                        ` · Claimed by ${inv.redeemedBy.map((u) => `@${u}`).join(", ")}`}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {active && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(`inv-${inv.id}`, inv.signupUrl)
                          }
                          title="Copy signup link"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-emerald-300"
                        >
                          {copiedKey === `inv-${inv.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.id)}
                          title="Revoke invite"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Users & Growth */}
      <section className="space-y-2.5 border-t border-slate-800 pt-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Users className="h-3.5 w-3.5 text-sky-400" />
          Users ({users.length})
        </div>
        <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
          {users.map((u) => (
            <li
              key={u.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-medium text-slate-100">
                  <span>@{u.username}</span>
                  {u.isAdmin && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                      admin
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  Joined {u.createdAt.slice(0, 10)}
                  {u.inviteCode ? ` · via ${u.inviteCode}` : ""}
                </div>
              </div>
              <div className="shrink-0 text-right text-[11px] text-slate-400">
                <div className="font-medium text-slate-200">
                  {u.trackCount} {u.trackCount === 1 ? "track" : "tracks"}
                </div>
                <div className="text-[10px] text-slate-500">
                  {u.lastSyncedAt
                    ? `Synced ${u.lastSyncedAt.slice(0, 10)}`
                    : "No sync yet"}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Admin reset password for another user */}
      <section className="space-y-2.5 border-t border-slate-800 pt-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Reset another user&apos;s password
        </div>
        <form onSubmit={handleAdminReset} className="space-y-2">
          <input
            type="text"
            required
            value={resetUsername}
            onChange={(e) => setResetUsername(e.target.value)}
            placeholder="Target username"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={8}
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            placeholder="New temporary password (min 8 chars)"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs">
              {resetStatus.ok && (
                <span className="text-emerald-400">{resetStatus.ok}</span>
              )}
              {resetStatus.err && (
                <span className="text-rose-400">{resetStatus.err}</span>
              )}
            </span>
            <button
              type="submit"
              className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-200 ring-1 ring-amber-500/40 hover:bg-amber-500/30"
            >
              Reset user password
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
