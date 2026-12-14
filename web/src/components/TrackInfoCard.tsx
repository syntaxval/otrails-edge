import { useEffect, useId, useState } from "react";
import {
  ArrowLeftRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Footprints,
  Gauge,
  HeartPulse,
  MapPin,
  Mountain,
  Route,
  ShieldCheck,
  Timer,
  TrendingUp,
  X,
} from "lucide-react";
import {
  type ActivitySummary,
  countryFlag,
  formatAltitude,
  formatCadence,
  formatClimbRate,
  formatCountryName,
  formatDate,
  formatDistance,
  formatDuration,
  formatMaxSpeed,
  formatSpeedOrPace,
  formatSportLabel,
  formatTimeOfDay,
  getSportColor,
} from "../types";

interface TrackInfoCardProps {
  activity: ActivitySummary;
  onClose: () => void;
  hideOnMobile?: boolean;
  canPinLocation?: boolean;
  pickingLocation?: boolean;
  pinningLocation?: boolean;
  pinError?: string | null;
  onStartPickLocation?: () => void;
  onCancelPickLocation?: () => void;
  onSaveLocation?: (lat: number, lon: number) => void;
}

function ElevationSparkline({
  profile,
  minElevationM,
  maxElevationM,
  accentColor,
}: {
  profile: number[];
  minElevationM?: number | null;
  maxElevationM?: number | null;
  accentColor: string;
}) {
  const gradId = useId();
  const min = Math.min(...profile);
  const max = Math.max(...profile);
  const range = Math.max(max - min, 1);

  const width = 300;
  const height = 44;
  const padY = 4;
  const usableH = height - padY * 2;

  const coords = profile.map((val, i) => {
    const x = (i / (profile.length - 1)) * width;
    const y = padY + usableH - ((val - min) / range) * usableH;
    return [x, y] as const;
  });

  const linePath = coords
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  const displayMin = minElevationM ?? min;
  const displayMax = maxElevationM ?? max;

  return (
    <div className="rounded-xl border border-slate-800/70 bg-slate-950/55 px-2.5 pt-2 pb-1.5">
      <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
        <span className="tracking-wide text-slate-500 uppercase">
          Elevation profile
        </span>
        <span
          className="inline-flex items-center gap-1.5 font-medium text-slate-300"
          title="Lowest to highest altitude"
        >
          <span>{formatAltitude(displayMin)}</span>
          <ArrowLeftRight className="h-3 w-3 text-slate-500" />
          <span>{formatAltitude(displayMax)}</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-11 w-full overflow-visible"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Elevation profile from ${formatAltitude(displayMin)} to ${formatAltitude(displayMax)}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.35" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={accentColor}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

export function TrackInfoCard({
  activity,
  onClose,
  hideOnMobile = false,
  canPinLocation = false,
  pickingLocation = false,
  pinningLocation = false,
  pinError = null,
  onStartPickLocation,
  onCancelPickLocation,
  onSaveLocation,
}: TrackInfoCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [coordsInput, setCoordsInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);

  // Reset mobile accordion when switching to another track
  useEffect(() => {
    setExpanded(false);
    setCoordsInput("");
    setInputError(null);
  }, [activity.id]);

  const showPinControls =
    canPinLocation && (!activity.bbox || Boolean(activity.locationPinned));

  function handleSubmitCoords(e: React.FormEvent) {
    e.preventDefault();
    if (!onSaveLocation) return;
    const parts = coordsInput
      .trim()
      .split(/[\s,;]+/)
      .filter(Boolean);
    if (parts.length !== 2) {
      setInputError("Enter lat, lon (e.g. 52.5200, 13.4050)");
      return;
    }
    const lat = Number(parts[0]);
    const lon = Number(parts[1]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      setInputError("Invalid coordinates");
      return;
    }
    setInputError(null);
    onSaveLocation(lat, lon);
  }

  const sportColor = getSportColor(activity.activityType);
  const elevRounded =
    activity.elevationGainM != null ? Math.round(activity.elevationGainM) : 0;
  const descentRounded =
    activity.elevationLossM != null && activity.elevationLossM > 0
      ? Math.round(activity.elevationLossM)
      : 0;
  const speedOrPace = formatSpeedOrPace(
    activity.distanceM,
    activity.durationS,
    activity.activityType
  );
  const climbRate = formatClimbRate(activity.elevationGainM, activity.distanceM);
  const dateLabel = formatDate(activity.startTime);
  const timeLabel = formatTimeOfDay(activity.startTime);
  const dateTimeText = timeLabel ? `${dateLabel} · ${timeLabel}` : dateLabel;

  const hasSparkline =
    Array.isArray(activity.elevationProfile) &&
    activity.elevationProfile.length >= 4;

  const pauseSeconds =
    activity.elapsedDurationS != null &&
    activity.elapsedDurationS - activity.durationS >= 60
      ? Math.round(activity.elapsedDurationS - activity.durationS)
      : 0;

  const metricTiles: Array<{
    key: string;
    label: string;
    value: string;
    sub?: string;
    icon: React.ReactNode;
  }> = [];

  if (speedOrPace) {
    metricTiles.push({
      key: "speed",
      label: speedOrPace.label,
      value: speedOrPace.value,
      sub:
        activity.maxSpeedMps != null && activity.maxSpeedMps > 0
          ? `max ${formatMaxSpeed(activity.maxSpeedMps)}`
          : undefined,
      icon: <Gauge className="h-3.5 w-3.5 text-cyan-400" />,
    });
  } else if (activity.maxSpeedMps != null && activity.maxSpeedMps > 0) {
    metricTiles.push({
      key: "maxSpeed",
      label: "Max speed",
      value: formatMaxSpeed(activity.maxSpeedMps),
      icon: <Gauge className="h-3.5 w-3.5 text-cyan-400" />,
    });
  }

  if (activity.avgHr != null && activity.avgHr > 0) {
    const hrSubParts: string[] = [];
    if (activity.minHr != null && activity.minHr > 0) {
      hrSubParts.push(`min ${activity.minHr}`);
    }
    if (activity.maxHr != null && activity.maxHr > 0) {
      hrSubParts.push(`max ${activity.maxHr}`);
    }
    metricTiles.push({
      key: "hr",
      label: "Avg heart rate",
      value: `${activity.avgHr} bpm`,
      sub: hrSubParts.length > 0 ? hrSubParts.join(" · ") : undefined,
      icon: <HeartPulse className="h-3.5 w-3.5 text-rose-400" />,
    });
  }

  if (activity.calories != null && activity.calories > 0) {
    metricTiles.push({
      key: "calories",
      label: "Calories",
      value: `${activity.calories.toLocaleString()} kcal`,
      icon: <Flame className="h-3.5 w-3.5 text-orange-400" />,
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

  if (activity.avgCadence != null && activity.avgCadence > 0) {
    metricTiles.push({
      key: "cadence",
      label: "Avg cadence",
      value: formatCadence(activity.avgCadence, activity.activityType),
      sub:
        activity.maxCadence != null && activity.maxCadence > 0
          ? `max ${formatCadence(activity.maxCadence, activity.activityType)}`
          : undefined,
      icon: <Footprints className="h-3.5 w-3.5 text-purple-400" />,
    });
  }

  if (pauseSeconds > 0 && activity.elapsedDurationS != null) {
    metricTiles.push({
      key: "pause",
      label: "Rest / paused",
      value: formatDuration(pauseSeconds),
      sub: `${formatDuration(activity.elapsedDurationS)} elapsed`,
      icon: <Timer className="h-3.5 w-3.5 text-sky-400" />,
    });
  }

  // If there's no sparkline but we have min/max altitude, show peak altitude tile
  if (!hasSparkline && activity.maxElevationM != null) {
    metricTiles.push({
      key: "peak",
      label: "Peak altitude",
      value: formatAltitude(activity.maxElevationM),
      sub:
        activity.minElevationM != null
          ? `min ${formatAltitude(activity.minElevationM)}`
          : undefined,
      icon: <Mountain className="h-3.5 w-3.5 text-emerald-400" />,
    });
  }

  return (
    <section
      aria-label="Selected track details"
      className={`tab-panel-in fixed right-14 bottom-[6.25rem] left-3 z-20 max-h-[65dvh] overflow-y-auto rounded-2xl border border-slate-700/60 bg-slate-900/92 p-3.5 text-slate-100 shadow-2xl backdrop-blur-md md:right-14 md:bottom-4 md:left-auto md:max-h-[calc(100dvh-6rem)] md:w-[352px] md:p-4 ${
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
        <span className="inline-flex items-center gap-1.5" title="Moving duration">
          <Clock className="h-3.5 w-3.5 text-sky-400" />
          {formatDuration(activity.durationS)}
        </span>
        {elevRounded !== 0 && (
          <span
            className="inline-flex items-center gap-1.5"
            title={
              descentRounded > 0
                ? "Cumulative ascent / descent"
                : "Cumulative elevation gain"
            }
          >
            <Mountain className="h-3.5 w-3.5 text-amber-400" />
            <span>
              {elevRounded > 0 ? `+${elevRounded}` : elevRounded} m
              {descentRounded > 0 && (
                <span className="text-slate-400"> / −{descentRounded} m</span>
              )}
            </span>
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

      {/* Elevation sparkline + derived/FIT metrics + footer: always open on desktop, unfolded on mobile */}
      <div
        className={`${
          expanded ? "mt-2.5 space-y-2.5" : "hidden"
        } border-t border-slate-800/80 pt-2.5 md:mt-3 md:block md:space-y-2.5 md:pt-3`}
      >
        {hasSparkline && activity.elevationProfile && (
          <ElevationSparkline
            profile={activity.elevationProfile}
            minElevationM={activity.minElevationM}
            maxElevationM={activity.maxElevationM}
            accentColor={sportColor}
          />
        )}

        {metricTiles.length > 0 && (
          <div
            className={`grid gap-2 ${
              metricTiles.length === 1 ? "grid-cols-1" : "grid-cols-2"
            }`}
          >
            {metricTiles.map((tile, idx) => {
              const spanFull =
                metricTiles.length > 1 &&
                metricTiles.length % 2 === 1 &&
                idx === metricTiles.length - 1;
              return (
                <div
                  key={tile.key}
                  className={`flex items-start gap-2 rounded-xl border border-slate-800/70 bg-slate-950/55 px-2.5 py-2 ${
                    spanFull ? "col-span-2" : ""
                  }`}
                >
                  <span className="mt-0.5 shrink-0">{tile.icon}</span>
                  <div className="min-w-0">
                    <div className="text-[10px] tracking-wide text-slate-500 uppercase">
                      {tile.label}
                    </div>
                    <div className="truncate text-xs font-medium text-slate-200">
                      {tile.value}
                    </div>
                    {tile.sub && (
                      <div className="truncate text-[10px] text-slate-500">
                        {tile.sub}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-400">
          <span
            className="inline-flex items-center gap-1.5"
            title="Start date & time"
          >
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>{dateTimeText}</span>
          </span>
          {!activity.bbox ? (
            <span className="text-amber-300/90" title="Indoor / non-GPS activity">
              No GPS
            </span>
          ) : activity.locationPinned ? (
            <span
              className="inline-flex items-center gap-1 text-cyan-300/90"
              title="Pinned manual location"
            >
              <MapPin className="h-3 w-3 shrink-0" />
              <span>Pinned</span>
            </span>
          ) : activity.trimmedMeters > 0 ? (
            <span
              className="inline-flex items-center gap-1 text-emerald-400/90"
              title="Privacy-trimmed start and end segments"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{Math.round(activity.trimmedMeters)} m trim</span>
            </span>
          ) : (
            <span
              className="text-slate-500"
              title="No start/end privacy trimming applied"
            >
              Full track
            </span>
          )}
        </div>

        {showPinControls && (
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5">
            {pickingLocation ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-cyan-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                    Click map to place pin
                  </span>
                  <button
                    type="button"
                    onClick={onCancelPickLocation}
                    disabled={pinningLocation}
                    className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
                <form
                  onSubmit={handleSubmitCoords}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={coordsInput}
                    onChange={(e) => {
                      setCoordsInput(e.target.value);
                      if (inputError) setInputError(null);
                    }}
                    placeholder="or paste lat, lon"
                    disabled={pinningLocation}
                    className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={pinningLocation || !coordsInput.trim()}
                    className="shrink-0 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-medium text-cyan-200 ring-1 ring-cyan-500/40 transition hover:bg-cyan-500/30 disabled:opacity-50"
                  >
                    {pinningLocation ? "Saving…" : "Save"}
                  </button>
                </form>
                {(inputError || pinError) && (
                  <p className="text-[11px] text-rose-300">
                    {inputError ?? pinError}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {activity.bbox
                    ? `${activity.bbox[1].toFixed(4)}, ${activity.bbox[0].toFixed(4)}`
                    : "No GPS location yet"}
                </span>
                <button
                  type="button"
                  onClick={onStartPickLocation}
                  disabled={pinningLocation}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-medium text-cyan-200 ring-1 ring-cyan-500/40 transition hover:bg-cyan-500/30"
                >
                  <MapPin className="h-3 w-3" />
                  <span>{activity.bbox ? "Move pin" : "Pin location"}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
