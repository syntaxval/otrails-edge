import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Globe,
  Plus,
  RefreshCw,
  Search,
  User,
  X,
} from "lucide-react";
import type { AuthUser } from "./AuthScreen";
import {
  type ActivitySummary,
  type DatasetSummary,
  countryFlag,
  formatCountryName,
  formatDate,
  formatDistance,
  formatDuration,
  formatSportLabel,
  getSportColor,
} from "../types";

export interface GarminSyncState {
  phase:
    | "idle"
    | "dispatching"
    | "queued"
    | "in_progress"
    | "success"
    | "error";
  message: string | null;
  runUrl: string | null;
}

interface SidebarProps {
  open: boolean;
  onToggleOpen: () => void;
  summary: DatasetSummary | null;
  error: string | null;
  filteredActivities: ActivitySummary[];
  selectedSports: string[];
  onToggleSport: (sport: string) => void;
  selectedCountries: string[];
  onToggleCountry: (country: string) => void;
  selectedUsers: string[];
  onToggleUser: (user: string) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  selectedActivityId: string | null;
  onSelectActivity: (activity: ActivitySummary) => void;
  onClearFilters: () => void;
  currentUser: AuthUser | null;
  onOpenAccount: () => void;
  onOpenUpload: () => void;
  garminSync?: GarminSyncState;
  onTriggerGarminSync?: () => void;
  onDismissGarminSync?: () => void;
}

export function Sidebar({
  open,
  onToggleOpen,
  summary,
  error,
  filteredActivities,
  selectedSports,
  onToggleSport,
  selectedCountries,
  onToggleCountry,
  selectedUsers,
  onToggleUser,
  searchQuery,
  onChangeSearch,
  selectedActivityId,
  onSelectActivity,
  onClearFilters,
  currentUser,
  onOpenAccount,
  onOpenUpload,
  garminSync,
  onTriggerGarminSync,
  onDismissGarminSync,
}: SidebarProps) {
  const isGarminSyncing =
    garminSync?.phase === "dispatching" ||
    garminSync?.phase === "queued" ||
    garminSync?.phase === "in_progress";
  const hasFilters =
    selectedSports.length > 0 ||
    selectedCountries.length > 0 ||
    selectedUsers.length > 0 ||
    searchQuery.trim().length > 0;

  const visibleDistanceM = filteredActivities.reduce(
    (acc, a) => acc + a.distanceM,
    0
  );
  const visibleDurationS = filteredActivities.reduce(
    (acc, a) => acc + a.durationS,
    0
  );

  const countryCounts = new Map<string, number>();
  const sportCounts = new Map<string, number>();
  for (const a of summary?.activities ?? []) {
    if (a.country) {
      countryCounts.set(a.country, (countryCounts.get(a.country) ?? 0) + 1);
    }
    sportCounts.set(a.activityType, (sportCounts.get(a.activityType) ?? 0) + 1);
  }

  const sortedCountries = [...countryCounts.entries()].sort(
    (a, b) => b[1] - a[1]
  );
  const sortedSports = [...sportCounts.entries()].sort((a, b) => b[1] - a[1]);

  if (!open) {
    return (
      <>
        {/* Desktop collapsed pill (top-left) */}
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open trail explorer"
          className="fixed top-4 left-4 z-10 hidden items-center gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-900/90 px-3.5 py-2 shadow-xl backdrop-blur-md transition hover:bg-slate-800 md:flex"
        >
          <img src="/otrails.svg" alt="otrails-edge" className="h-7 w-7" />
          <span className="text-sm font-semibold text-slate-100">
            otrails-edge
          </span>
          <ChevronRight className="h-4 w-4 text-slate-400" />
        </button>

        {/* Mobile collapsed bottom bar */}
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open trail explorer"
          className="fixed bottom-10 left-1/2 z-20 flex max-w-[calc(100%-8.5rem)] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-900/92 px-3 py-2 shadow-2xl backdrop-blur-md transition active:scale-[0.99] md:hidden"
        >
          <img
            src="/otrails.svg"
            alt="otrails-edge"
            className="h-6 w-6 shrink-0"
          />
          <div className="min-w-0 text-left">
            <div className="truncate text-xs font-semibold text-slate-100">
              otrails-edge
            </div>
            <div className="truncate text-[10px] text-slate-400">
              {summary
                ? `${filteredActivities.length} trails · ${formatDistance(visibleDistanceM)}`
                : "Explore trails"}
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200">
            Explore
            <ChevronUp className="h-3 w-3" />
          </span>
        </button>
      </>
    );
  }

  return (
    <aside className="fixed inset-x-2 bottom-2 z-20 flex max-h-[72dvh] flex-col overflow-hidden rounded-2xl border border-slate-700/60 bg-slate-900/94 shadow-2xl backdrop-blur-md md:inset-x-auto md:top-4 md:bottom-12 md:left-4 md:max-h-none md:w-[22.5rem]">
      {/* Mobile sheet grab handle */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label="Collapse trail explorer"
        className="flex w-full justify-center pt-2 pb-1 md:hidden"
      >
        <span className="h-1 w-10 rounded-full bg-slate-600/80" />
      </button>

      {/* Header */}
      <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-2.5 md:py-3">
        <img src="/otrails.svg" alt="otrails-edge" className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-semibold tracking-tight text-slate-100">
            otrails-edge
          </h1>
          <p className="text-[11px] text-slate-400">Personal Trail Atlas</p>
        </div>
        {currentUser && (
          <div className="flex items-center gap-1.5">
            {currentUser.isAdmin && onTriggerGarminSync && (
              <button
                type="button"
                onClick={onTriggerGarminSync}
                disabled={isGarminSyncing}
                title={
                  isGarminSyncing
                    ? "Garmin sync in progress…"
                    : "Sync recent Garmin tracks now"
                }
                aria-label="Sync recent Garmin tracks now"
                className="inline-flex items-center justify-center rounded-lg bg-sky-500/20 p-1.5 text-sky-300 ring-1 ring-sky-500/40 transition hover:bg-sky-500/30 disabled:cursor-wait disabled:opacity-70"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isGarminSyncing ? "animate-spin" : ""}`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenUpload}
              title="Add a .gpx or .tcx track"
              className="inline-flex items-center justify-center rounded-lg bg-emerald-500/20 p-1.5 text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenAccount}
              title="Account, Password & CLI Tokens"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <User className="h-3 w-3 text-emerald-400" />
              <span>@{currentUser.username}</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Collapse sidebar"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <ChevronLeft className="hidden h-4 w-4 md:block" />
          <ChevronDown className="h-4 w-4 md:hidden" />
        </button>
      </div>

      {/* Garmin Sync Status Banner */}
      {garminSync && garminSync.phase !== "idle" && garminSync.message && (
        <div
          className={`flex items-center gap-2 border-b px-4 py-2 text-[11px] ${
            garminSync.phase === "error"
              ? "border-rose-500/30 bg-rose-950/50 text-rose-200"
              : garminSync.phase === "success"
                ? "border-emerald-500/30 bg-emerald-950/50 text-emerald-200"
                : "border-sky-500/30 bg-sky-950/40 text-sky-200"
          }`}
        >
          {garminSync.phase === "error" ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          ) : garminSync.phase === "success" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
          )}
          <span className="min-w-0 flex-1 truncate">{garminSync.message}</span>
          {garminSync.runUrl && (
            <a
              href={garminSync.runUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-0.5 underline opacity-85 hover:opacity-100"
            >
              Log
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
          {(garminSync.phase === "success" || garminSync.phase === "error") &&
            onDismissGarminSync && (
              <button
                type="button"
                onClick={onDismissGarminSync}
                aria-label="Dismiss sync status"
                className="shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            )}
        </div>
      )}

      {/* Scrollable body on mobile so filters + list stay comfortable; fixed filters + scrollable list on desktop */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:overflow-hidden">
        {/* Stats */}
        {summary ? (
          <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-slate-800 px-4 py-2.5 text-center">
            <div className="rounded-xl bg-slate-800/60 px-2 py-1.5">
              <div className="text-sm font-semibold text-slate-100">
                {filteredActivities.length}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Trails
              </div>
            </div>
            <div className="rounded-xl bg-slate-800/60 px-2 py-1.5">
              <div className="text-sm font-semibold text-slate-100">
                {formatDistance(visibleDistanceM)}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Distance
              </div>
            </div>
            <div className="rounded-xl bg-slate-800/60 px-2 py-1.5">
              <div className="text-sm font-semibold text-slate-100">
                {formatDuration(visibleDurationS)}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Time
              </div>
            </div>
          </div>
        ) : error ? (
          <div className="shrink-0 border-b border-slate-800 px-4 py-3 text-xs text-amber-400">
            Could not load dataset ({error})
          </div>
        ) : (
          <div className="shrink-0 border-b border-slate-800 px-4 py-3 text-xs text-slate-400">
            Loading trails…
          </div>
        )}

        {/* Filters */}
        {summary && (
          <div className="shrink-0 space-y-3 border-b border-slate-800 px-4 py-3">
            {/* Countries (2 cols on mobile, 3 cols on desktop) */}
            {sortedCountries.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    <Globe className="h-3 w-3" />
                    Countries ({sortedCountries.length})
                  </span>
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="text-[11px] text-emerald-400 hover:text-emerald-300"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3">
                  {sortedCountries.map(([code, count]) => {
                    const active = selectedCountries.includes(code);
                    const fullName = formatCountryName(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        title={`${fullName} (${count})`}
                        onClick={() => onToggleCountry(code)}
                        className={`flex min-w-0 items-center gap-1 rounded-lg px-2 py-1 text-xs transition ${
                          active
                            ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                            : "bg-slate-800/80 text-slate-300 hover:bg-slate-700/80"
                        }`}
                      >
                        <span className="shrink-0">{countryFlag(code)}</span>
                        <span className="truncate">{fullName}</span>
                        <span className="ml-auto shrink-0 text-[10px] text-slate-400">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sports */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Sports
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sortedSports.map(([sport, count]) => {
                  const active = selectedSports.includes(sport);
                  const color = getSportColor(sport);
                  return (
                    <button
                      key={sport}
                      type="button"
                      onClick={() => onToggleSport(sport)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition ${
                        active
                          ? "bg-slate-700 text-white ring-1 ring-slate-400/60"
                          : "bg-slate-800/80 text-slate-300 hover:bg-slate-700/80"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span>{formatSportLabel(sport)}</span>
                      <span className="text-[10px] text-slate-400">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Users (auto-shown when > 1 user) */}
            {summary.users.length > 1 && (
              <div>
                <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Users
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {summary.users.map((u) => {
                    const active = selectedUsers.includes(u);
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() => onToggleUser(u)}
                        className={`rounded-lg px-2.5 py-1 text-xs transition ${
                          active
                            ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-500/50"
                            : "bg-slate-800/80 text-slate-300 hover:bg-slate-700/80"
                        }`}
                      >
                        @{u}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Search activities…"
                className="w-full rounded-lg border border-slate-700/70 bg-slate-950/70 py-1.5 pr-7 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onChangeSearch("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Activity List */}
        <div className="px-2 py-2 md:min-h-0 md:flex-1 md:overflow-y-auto">
          {filteredActivities.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-slate-500">
              No trails match the current filters.
            </div>
          ) : (
            <ul className="space-y-1">
              {filteredActivities.map((act) => {
                const selected = act.id === selectedActivityId;
                return (
                  <li key={act.id}>
                    <button
                      type="button"
                      onClick={() => onSelectActivity(act)}
                      className={`w-full rounded-xl px-3 py-2 text-left transition ${
                        selected
                          ? "bg-emerald-500/15 ring-1 ring-emerald-500/40"
                          : "hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: getSportColor(act.activityType),
                          }}
                        />
                        <span className="truncate text-xs font-medium text-slate-100">
                          {act.name}
                        </span>
                        {act.country && (
                          <span
                            className="ml-auto shrink-0 text-xs"
                            title={formatCountryName(act.country)}
                          >
                            {countryFlag(act.country)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2.5 pl-4 text-[11px] text-slate-400">
                        <span className="font-medium text-slate-300">
                          {formatDistance(act.distanceM)}
                        </span>
                        <span>{formatDuration(act.durationS)}</span>
                        <span className="ml-auto">
                          {formatDate(act.startTime)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Attribution Footer */}
      <footer className="flex shrink-0 items-center justify-between border-t border-slate-800 px-4 py-2 text-[11px] text-slate-500">
        <span>
          Inspired by{" "}
          <a
            href="https://github.com/drmats/otrails"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-slate-300 underline decoration-slate-600 underline-offset-2 hover:text-emerald-300"
          >
            drmats/otrails
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </span>
        <span>OpenFreeMap · MapLibre</span>
      </footer>
    </aside>
  );
}
