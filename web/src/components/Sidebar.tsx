import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Search,
  X,
} from "lucide-react";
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
}: SidebarProps) {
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
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label="Open trail explorer"
        className="fixed top-4 left-4 z-10 flex items-center gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-900/90 px-3.5 py-2 shadow-xl backdrop-blur-md transition hover:bg-slate-800"
      >
        <img src="/otrails.svg" alt="otrails-edge" className="h-7 w-7" />
        <span className="text-sm font-semibold text-slate-100">
          otrails-edge
        </span>
        <ChevronRight className="h-4 w-4 text-slate-400" />
      </button>
    );
  }

  return (
    <aside className="fixed top-4 bottom-4 left-4 z-10 flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-700/60 bg-slate-900/92 shadow-2xl backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
        <img src="/otrails.svg" alt="otrails-edge" className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-semibold tracking-tight text-slate-100">
            otrails-edge
          </h1>
          <p className="text-[11px] text-slate-400">Personal Trail Atlas</p>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Collapse sidebar"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      {/* Stats */}
      {summary ? (
        <div className="grid grid-cols-3 gap-2 border-b border-slate-800 px-4 py-3 text-center">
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
        <div className="border-b border-slate-800 px-4 py-3 text-xs text-amber-400">
          Could not load dataset ({error})
        </div>
      ) : (
        <div className="border-b border-slate-800 px-4 py-3 text-xs text-slate-400">
          Loading trails…
        </div>
      )}

      {/* Filters */}
      {summary && (
        <div className="space-y-3 border-b border-slate-800 px-4 py-3">
          {/* Countries */}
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
              <div className="flex flex-wrap gap-1.5">
                {sortedCountries.map(([code, count]) => {
                  const active = selectedCountries.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onToggleCountry(code)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs transition ${
                        active
                          ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-500/50"
                          : "bg-slate-800/80 text-slate-300 hover:bg-slate-700/80"
                      }`}
                    >
                      <span>{countryFlag(code)}</span>
                      <span>{formatCountryName(code)}</span>
                      <span className="text-[10px] text-slate-400">{count}</span>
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
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs transition ${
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
                      className={`rounded-full px-2.5 py-0.5 text-xs transition ${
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
              className="w-full rounded-xl border border-slate-700/70 bg-slate-950/70 py-1.5 pr-7 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/60 focus:outline-none"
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

      {/* Scrollable Activity List */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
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
                      <span className="ml-auto">{formatDate(act.startTime)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Attribution Footer */}
      <footer className="flex items-center justify-between border-t border-slate-800 px-4 py-2 text-[11px] text-slate-500">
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
