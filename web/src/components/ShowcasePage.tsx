import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Compass,
  Flame,
  Footprints,
  Globe,
  Layers,
  Lock,
  Maximize2,
  Mountain,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Upload,
} from "lucide-react";
import {
  DEMO_POINTS_GEOJSON,
  DEMO_PRESETS,
  DEMO_SUMMARY,
  DEMO_TRACKS_GEOJSON,
  type DemoPreset,
} from "../lib/demoDataset";
import {
  BASEMAP_STYLES,
  type BasemapStyleId,
  countryFlag,
  formatDistance,
  getSportColor,
} from "../types";
import { type FlyTarget, TrailMap } from "./TrailMap";

interface ShowcasePageProps {
  hasUsers: boolean;
  inviteRequired: boolean;
  onExploreDemo: (initialPreset?: DemoPreset) => void;
  onOpenAuth: (mode: "login" | "signup") => void;
}

export function ShowcasePage({
  hasUsers,
  inviteRequired,
  onExploreDemo,
  onOpenAuth,
}: ShowcasePageProps) {
  const [styleId, setStyleId] = useState<BasemapStyleId>("positron");
  const [terrain3d, setTerrain3d] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>(
    DEMO_PRESETS[0].id
  );
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    DEMO_PRESETS[0].id
  );
  const [flyTarget, setFlyTarget] = useState<FlyTarget | null>(null);
  const nonceRef = useRef(0);

  function triggerFly(bbox: [number, number, number, number]) {
    nonceRef.current += 1;
    setFlyTarget({ bbox, nonce: nonceRef.current });
  }

  // Fly to the initial demo walk once mounted
  useEffect(() => {
    const timer = window.setTimeout(() => {
      triggerFly(DEMO_PRESETS[0].bbox);
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);

  function handleSelectPreset(preset: DemoPreset) {
    setActivePresetId(preset.id);
    setSelectedActivityId(preset.id);
    triggerFly(preset.bbox);
  }

  const activePreset =
    DEMO_PRESETS.find((p) => p.id === activePresetId) ?? DEMO_PRESETS[0];

  return (
    <div className="h-full w-full overflow-x-hidden overflow-y-auto scroll-smooth bg-slate-950 text-slate-100">
      {/* Subtle radial background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.14),transparent_65%)]"
      />

      {/* Sticky Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/otrails.svg" alt="otrails-edge" className="h-8 w-8" />
            <span className="text-sm font-semibold tracking-tight text-slate-100">
              otrails-edge
            </span>
          </div>

          <div className="flex items-center gap-2">
            {hasUsers && (
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-slate-100"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenAuth("signup")}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-emerald-950 transition hover:bg-emerald-400"
            >
              {hasUsers ? "Create account" : "Set up admin"}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero + Live Interactive Map */}
        <section
          id="demo"
          className="mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-6 lg:pt-14 lg:pb-20"
        >
          <div className="grid items-center gap-8 sm:gap-10 lg:grid-cols-12">
            {/* Left Copy */}
            <div className="min-w-0 lg:col-span-5">
              <div className="mb-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
                <Footprints className="h-3.5 w-3.5" />
                Personal trail map on Cloudflare Pages
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
                Your walks, hikes, and runs on a{" "}
                <span className="text-emerald-400">private</span> map.
              </h1>

              <p className="mt-4 text-sm leading-relaxed text-slate-400 sm:text-base">
                Import Garmin Connect exports and GPX files into a searchable
                personal map. Each import trims start and end segments for
                privacy, tags countries offline, and serves vector tiles from
                Cloudflare D1 on the free tier.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onExploreDemo(activePreset)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                >
                  Open full demo map
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth(hasUsers ? "login" : "signup")}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                >
                  <Lock className="h-3.5 w-3.5 text-slate-400" />
                  {hasUsers ? "Sign in" : "Create admin account"}
                </button>
              </div>

              {/* Quick Demo Stats */}
              <div className="mt-7 grid grid-cols-3 gap-2.5 border-t border-slate-800/80 pt-5 sm:gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100 sm:text-base">
                    {DEMO_SUMMARY.totalActivities} routes
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Sample tracks loaded
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100 sm:text-base">
                    {formatDistance(DEMO_SUMMARY.totalDistanceM)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Across {DEMO_SUMMARY.countries.length} countries
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-emerald-400 sm:text-base">
                    150 m trim
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Start and end cut on import
                  </div>
                </div>
              </div>
            </div>

            {/* Right Interactive Map Preview */}
            <div className="min-w-0 lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl shadow-black/50">
                {/* Preview Map Canvas */}
                <div className="relative h-[300px] w-full sm:h-[420px]">
                  <TrailMap
                    styleId={styleId}
                    tilesBaseUrl={null}
                    liveTracksGeoJson={DEMO_TRACKS_GEOJSON}
                    livePointsGeoJson={DEMO_POINTS_GEOJSON}
                    terrain3d={terrain3d}
                    selectedSports={[]}
                    selectedCountries={[]}
                    selectedUsers={[]}
                    selectedActivityId={selectedActivityId}
                    flyTarget={flyTarget}
                    onSelectActivity={setSelectedActivityId}
                    scrollZoom={false}
                    compact
                  />

                  {/* Top-left floating preview controls */}
                  <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 z-10 flex flex-wrap items-center justify-between gap-2 sm:top-3 sm:right-3 sm:left-3">
                    <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1 backdrop-blur-md">
                      {BASEMAP_STYLES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setStyleId(s.id)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-medium transition sm:px-2.5 ${
                            styleId === s.id
                              ? "bg-emerald-500 text-emerald-950"
                              : "text-slate-300 hover:bg-slate-800"
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setTerrain3d((v) => !v)}
                        className={`ml-0.5 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition sm:px-2.5 ${
                          terrain3d
                            ? "bg-purple-600/95 text-white hover:bg-purple-500"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <Mountain className="h-3 w-3" />
                        3D
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onExploreDemo(activePreset)}
                      className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/85 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-md transition hover:border-emerald-500/50 hover:text-emerald-300 sm:px-3"
                    >
                      <Maximize2 className="h-3 w-3" />
                      Full screen
                    </button>
                  </div>
                </div>

                {/* Preset Switcher Bar */}
                <div className="border-t border-slate-800 bg-slate-900/95 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                      Sample routes
                    </span>
                    <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      Click a track for stats, or pick a route below
                    </span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {DEMO_PRESETS.map((preset) => {
                      const active = preset.id === activePresetId;
                      const dotColor = getSportColor(preset.activityType);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectPreset(preset)}
                          className={`shrink-0 rounded-xl border px-3 py-2 text-left transition ${
                            active
                              ? "border-emerald-500/60 bg-emerald-500/10 text-slate-100"
                              : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span>{countryFlag(preset.country)}</span>
                            <span>{preset.label}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {preset.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section
          id="features"
          className="border-t border-slate-800/80 bg-slate-900/30 py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-emerald-400 uppercase">
                What it does
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
                Private trail maps without a server bill
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                No Docker containers, no PostGIS database, and no public social
                feed. Your tracks stay in your own account.
              </p>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-3 inline-flex rounded-xl bg-emerald-500/15 p-2.5 text-emerald-400">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Privacy trimming on import
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Cuts the first and last 150 meters from every track so your
                  home, hotel, or office never appears on the map.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-3 inline-flex rounded-xl bg-amber-500/15 p-2.5 text-amber-400">
                  <Flame className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Color-coded trails and heatmaps
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Renders walking, hiking, running, and cycling as vector lines.
                  Court sports and long stops render as thermal heatmaps instead
                  of dense GPS loops.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-3 inline-flex rounded-xl bg-purple-500/15 p-2.5 text-purple-400">
                  <Globe className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Offline country filters and 3D terrain
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Detects countries offline during import so you can filter by
                  flag and jump straight there. Toggle AWS Terrarium terrain to
                  inspect elevation in 3D.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-3 inline-flex rounded-xl bg-sky-500/15 p-2.5 text-sky-400">
                  <Layers className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Vector tiles baked in Rust
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  The CLI parses 10,000 Garmin{" "}
                  <code className="text-slate-300">.fit</code> files in about 1
                  second across CPU cores, bakes MVT tiles with{" "}
                  <code className="text-slate-300">tippecanoe</code>, and stores
                  them per user in Cloudflare D1.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Three Ways to Fill Your Atlas */}
        <section id="workflow" className="border-t border-slate-800/80 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-emerald-400 uppercase">
                How it works
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
                Three ways to add tracks
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                    <Upload className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-semibold text-slate-100">
                    1. Upload in the browser
                  </h3>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  Click <strong className="text-slate-200">+</strong> next to
                  your username to drop a{" "}
                  <code className="text-slate-300">.gpx</code>,{" "}
                  <code className="text-slate-300">.tcx</code>, or{" "}
                  <code className="text-slate-300">.geojson</code> file onto
                  your map. The app applies privacy trimming before saving.
                </p>
              </div>

              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
                    <Terminal className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-semibold text-slate-100">
                    2. Sync archives with the Rust CLI
                  </h3>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  Export a Garmin Connect{" "}
                  <code className="text-slate-300">.zip</code> archive, then
                  parse, bake, and upload it in one command using a personal
                  access token:
                </p>
                <pre className="mt-3 max-w-full overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-[11px] text-emerald-300">
                  otrails-edge sync ~/Downloads/garmin.zip
                </pre>
              </div>

              <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 text-purple-400">
                    <RefreshCw className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-semibold text-slate-100">
                    3. Schedule weekly Garmin sync
                  </h3>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  Enable the GitHub Action in this repository to pull new Garmin
                  Connect activities every Sunday at 04:00 UTC.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="border-t border-slate-800/80 py-16">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
            <div className="rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950 px-6 py-12 shadow-2xl">
              <div className="mx-auto mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <Compass className="h-5 w-5" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
                Try the demo or sign in to your map
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-sm text-slate-400">
                {inviteRequired
                  ? "This instance requires an invite code for new accounts. Sign in if you have access, or open the full demo map to test filters and 3D terrain."
                  : "Sign in to open your private map, create an account, or launch the full demo map with sidebar filters and 3D terrain."}
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onExploreDemo()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400"
                >
                  Open full demo map
                  <ArrowRight className="h-4 w-4" />
                </button>
                {hasUsers && (
                  <button
                    type="button"
                    onClick={() => onOpenAuth("login")}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
                  >
                    Sign in
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenAuth("signup")}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  {inviteRequired ? "Sign up with invite" : "Create account"}
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-8 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <img src="/otrails.svg" alt="" className="h-5 w-5 shrink-0 opacity-80" />
            <span>
              otrails-edge, BSD-2-Clause. Rust, MapLibre GL, OpenFreeMap, and
              Cloudflare Pages with D1.
            </span>
          </div>
          <span>Demo tracks are synthetic sample routes.</span>
        </div>
      </footer>
    </div>
  );
}
