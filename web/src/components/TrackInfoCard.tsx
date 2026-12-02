import { useEffect, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Gauge,
  Mountain,
  Route,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import {
  type ActivitySummary,
  countryFlag,
  formatClimbRate,
  formatCountryName,
  formatDate,
  formatDistance,
  formatDuration,
  formatSpeedOrPace,
  formatSportLabel,
  formatTimeOfDay,
  getSportColor,
} from "../types";

interface TrackInfoCardProps {
  activity: ActivitySummary;
  onClose: () => void;
  hideOnMobile?: boolean;
}

export function TrackInfoCard({
  activity,
  onClose,
  hideOnMobile = false,
}: TrackInfoCardProps) {
  const [expanded, setExpanded] = useState(false);

  // Reset mobile accordion when switching to another track
  useEffect(() => {
    setExpanded(false);
  }, [activity.id]);

  const sportColor = getSportColor(activity.activityType);
  const elevRounded =
    activity.elevationGainM != null ? Math.round(activity.elevationGainM) : 0;
  const speedOrPace = formatSpeedOrPace(
    activity.distanceM,
    activity.durationS,
    activity.activityType
  );
  const climbRate = formatClimbRate(activity.elevationGainM, activity.distanceM);
  const dateLabel = formatDate(activity.startTime);
  const timeLabel = formatTimeOfDay(activity.startTime);
  const dateTimeText = timeLabel ? `${dateLabel} · ${timeLabel}` : dateLabel;

  const metricTiles: Array<{
    key: string;
    label: string;
    value: string;
    icon: React.ReactNode;
  }> = [];

  if (speedOrPace) {
    metricTiles.push({
      key: "speed",
      label: speedOrPace.label,
      value: speedOrPace.value,
      icon: <Gauge className="h-3.5 w-3.5 text-cyan-400" />,
    });
  }

  if (climbRate) {
    metricTiles.push({
      key: "climb",
      label: "Climb rate",
      value: climbRate,
      icon: <TrendingUp className="h-3.5 w-3.5 text-amber-400" />,
    });
  }

  return (
    <section
      aria-label="Selected track details"
      className={`tab-panel-in fixed right-14 bottom-[6.25rem] left-3 z-20 rounded-2xl border border-slate-700/60 bg-slate-900/92 p-3.5 text-slate-100 shadow-2xl backdrop-blur-md md:right-14 md:bottom-4 md:left-auto md:w-[340px] md:p-4 ${
        hideOnMobile ? "hidden md:block" : ""
      }`}
    >
      {/* Header: sport + country + close */}
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: sportColor }}
        />
        <span className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
          {formatSportLabel(activity.activityType)}
        </span>

        {activity.country && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400">
            <span>{countryFlag(activity.country)}</span>
            <span className="truncate">{formatCountryName(activity.country)}</span>
          </span>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Close track details"
          title="Close"
          className={`${
            activity.country ? "ml-1" : "ml-auto"
          } inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-100`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Title */}
      <h2 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-slate-50 md:text-[15px]">
        {activity.name}
      </h2>

      {/* Primary stats row */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-200">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-50">
          <Route className="h-3.5 w-3.5 text-emerald-400" />
          {formatDistance(activity.distanceM)}
        </span>
        <span className="inline-flex items-center gap-1.5" title="Duration">
          <Clock className="h-3.5 w-3.5 text-sky-400" />
          {formatDuration(activity.durationS)}
        </span>
        {elevRounded !== 0 && (
          <span
            className="inline-flex items-center gap-1.5"
            title="Cumulative elevation gain"
          >
            <Mountain className="h-3.5 w-3.5 text-amber-400" />
            {elevRounded > 0 ? `+${elevRounded}` : elevRounded} m
          </span>
        )}
      </div>

      {/* Mobile unfold button */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="mt-2.5 flex w-full items-center justify-between rounded-lg border border-slate-800/90 bg-slate-950/60 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-slate-700 hover:text-slate-100 md:hidden"
      >
        <span>{expanded ? "Less info" : "More info"}</span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        )}
      </button>

      {/* Derived metrics & metadata: always open on desktop, unfolded on mobile */}
      <div
        className={`${
          expanded ? "mt-2.5 space-y-2.5" : "hidden"
        } border-t border-slate-800/80 pt-2.5 md:mt-3 md:block md:space-y-2.5 md:pt-3`}
      >
        {metricTiles.length > 0 && (
          <div
            className={`grid gap-2 ${
              metricTiles.length === 1 ? "grid-cols-1" : "grid-cols-2"
            }`}
          >
            {metricTiles.map((tile) => (
              <div
                key={tile.key}
                className="flex items-start gap-2 rounded-xl border border-slate-800/70 bg-slate-950/55 px-2.5 py-2"
              >
                <span className="mt-0.5 shrink-0">{tile.icon}</span>
                <div className="min-w-0">
                  <div className="text-[10px] tracking-wide text-slate-500 uppercase">
                    {tile.label}
                  </div>
                  <div className="truncate text-xs font-medium text-slate-200">
                    {tile.value}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5" title="Start date & time">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>{dateTimeText}</span>
          </span>
          {activity.trimmedMeters > 0 && (
            <span
              className="inline-flex items-center gap-1 text-emerald-400/90"
              title="Privacy-trimmed start and end segments"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{Math.round(activity.trimmedMeters)} m trim</span>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
