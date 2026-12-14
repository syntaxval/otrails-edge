import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, MapPin, Sparkles } from "lucide-react";
import { AccountModal } from "./components/AccountModal";
import { AuthScreen, type AuthUser } from "./components/AuthScreen";
import { MapControls } from "./components/MapControls";
import { ShowcasePage } from "./components/ShowcasePage";
import { Sidebar, type GarminSyncState } from "./components/Sidebar";
import { TrackInfoCard } from "./components/TrackInfoCard";
import { type FlyTarget, TrailMap } from "./components/TrailMap";
import { UploadTrackModal } from "./components/UploadTrackModal";
import {
  DEMO_POINTS_GEOJSON,
  DEMO_SUMMARY,
  DEMO_TRACKS_GEOJSON,
  type DemoPreset,
  type LivePointsGeoJson,
} from "./lib/demoDataset";
import {
  type ActivitySummary,
  type BasemapStyleId,
  type DatasetSummary,
  type LiveTracksGeoJson,
  mergeBboxes,
} from "./types";

interface AuthState {
  checked: boolean;
  mode: "static" | "d1";
  user: AuthUser | null;
  hasUsers: boolean;
  inviteRequired: boolean;
}

type AnonView = "showcase" | "demo" | "auth";

export function App() {
  const [auth, setAuth] = useState<AuthState>({
    checked: false,
    mode: "static",
    user: null,
    hasUsers: false,
    inviteRequired: false,
  });
  const [staticHasLocalData, setStaticHasLocalData] = useState<boolean | null>(
    null
  );
  const [urlInviteCode] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("invite")?.trim() ?? "";
  });
  const [anonView, setAnonView] = useState<AnonView>(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("invite")
      ? "auth"
      : "showcase"
  );
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "signup">(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("invite")
        ? "signup"
        : "login"
  );

  const [accountOpen, setAccountOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [garminSync, setGarminSync] = useState<GarminSyncState>({
    phase: "idle",
    message: null,
    runUrl: null,
  });
  const syncPollRef = useRef<number | null>(null);
  const syncClearRef = useRef<number | null>(null);
  const [liveTracksGeoJson, setLiveTracksGeoJson] =
    useState<LiveTracksGeoJson | null>(null);
  const [livePointsGeoJson, setLivePointsGeoJson] =
    useState<LivePointsGeoJson | null>(null);

  const [summary, setSummary] = useState<DatasetSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [styleId, setStyleId] = useState<BasemapStyleId>("positron");
  const [terrain3d, setTerrain3d] = useState(false);

  const [selectedSports, setSelectedSports] = useState<string[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    null
  );
  const [infoCardDismissed, setInfoCardDismissed] = useState(false);
  const [pickingLocation, setPickingLocation] = useState(false);
  const [pinningLocation, setPinningLocation] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [flyTarget, setFlyTarget] = useState<FlyTarget | null>(null);
  const nonceRef = useRef(0);

  function flyTo(bbox: [number, number, number, number] | null) {
    if (!bbox) return;
    nonceRef.current += 1;
    setFlyTarget({ bbox, nonce: nonceRef.current });
  }

  useEffect(() => {
    return () => {
      if (syncPollRef.current !== null) window.clearInterval(syncPollRef.current);
      if (syncClearRef.current !== null) window.clearTimeout(syncClearRef.current);
    };
  }, []);

  function clearSyncTimers() {
    if (syncPollRef.current !== null) {
      window.clearInterval(syncPollRef.current);
      syncPollRef.current = null;
    }
    if (syncClearRef.current !== null) {
      window.clearTimeout(syncClearRef.current);
      syncClearRef.current = null;
    }
  }

  function handleDismissGarminSync() {
    clearSyncTimers();
    setGarminSync({ phase: "idle", message: null, runUrl: null });
  }

  async function handleTriggerGarminSync() {
    if (
      garminSync.phase === "dispatching" ||
      garminSync.phase === "queued" ||
      garminSync.phase === "in_progress"
    ) {
      return;
    }

    clearSyncTimers();
    setGarminSync({
      phase: "dispatching",
      message: "Starting Garmin sync…",
      runUrl: null,
    });

    try {
      const res = await fetch("/api/garmin-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 14, trimMeters: 0 }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        dispatchedAt?: string;
      };

      if (!res.ok) {
        setGarminSync({
          phase: "error",
          message: body.error ?? `Sync failed (HTTP ${res.status})`,
          runUrl: null,
        });
        return;
      }

      const dispatchedMs = Date.parse(body.dispatchedAt ?? "") || Date.now();
      setGarminSync({
        phase: "queued",
        message: "Garmin sync queued…",
        runUrl: null,
      });

      let attempts = 0;
      const maxAttempts = 45;

      const pollOnce = async () => {
        attempts += 1;
        try {
          const statusRes = await fetch("/api/garmin-sync");
          if (!statusRes.ok) {
            if (attempts >= maxAttempts) {
              clearSyncTimers();
              setGarminSync({
                phase: "error",
                message: "Timed out checking sync status",
                runUrl: null,
              });
            }
            return;
          }

          const statusData = (await statusRes.json()) as {
            latestRun?: {
              id: number;
              status: string;
              conclusion: string | null;
              createdAt: string;
              htmlUrl: string;
            } | null;
          };

          const run = statusData.latestRun;
          if (run && Date.parse(run.createdAt) >= dispatchedMs - 15_000) {
            if (run.status === "completed") {
              clearSyncTimers();
              if (run.conclusion === "success") {
                setDataVersion((v) => v + 1);
                setGarminSync({
                  phase: "success",
                  message: "Garmin tracks synced!",
                  runUrl: run.htmlUrl,
                });
                syncClearRef.current = window.setTimeout(() => {
                  setGarminSync({ phase: "idle", message: null, runUrl: null });
                }, 8000);
              } else {
                setGarminSync({
                  phase: "error",
                  message: `Sync failed (${run.conclusion ?? "error"})`,
                  runUrl: run.htmlUrl,
                });
              }
              return;
            }

            setGarminSync({
              phase: run.status === "in_progress" ? "in_progress" : "queued",
              message:
                run.status === "in_progress"
                  ? "Syncing Garmin tracks…"
                  : "Garmin sync queued…",
              runUrl: run.htmlUrl,
            });
          }
        } catch {
          // Transient polling error — retry on next tick
        }

        if (attempts >= maxAttempts) {
          clearSyncTimers();
          setGarminSync((prev) => ({
            phase: "error",
            message: "Sync is still running — check GitHub Actions",
            runUrl: prev.runUrl,
          }));
        }
      };

      syncPollRef.current = window.setInterval(() => {
        void pollOnce();
      }, 4000);
    } catch (err) {
      setGarminSync({
        phase: "error",
        message:
          err instanceof Error ? err.message : "Failed to start Garmin sync",
        runUrl: null,
      });
    }
  }

  // Detect D1 multi-user mode vs local/static mode
  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (!res.ok) {
          setAuth({
            checked: true,
            mode: "static",
            user: null,
            hasUsers: false,
            inviteRequired: false,
          });
          return;
        }
        const ct = res.headers.get("content-type") ?? "";
        if (!ct.includes("application/json")) {
          setAuth({
            checked: true,
            mode: "static",
            user: null,
            hasUsers: false,
            inviteRequired: false,
          });
          return;
        }
        const data = (await res.json()) as {
          mode?: "static" | "d1";
          user?: AuthUser | null;
          hasUsers?: boolean;
          inviteRequired?: boolean;
        };
        setAuth({
          checked: true,
          mode: data.mode ?? "static",
          user: data.user ?? null,
          hasUsers: Boolean(data.hasUsers),
          inviteRequired: Boolean(data.inviteRequired),
        });
      })
      .catch(() => {
        setAuth({
          checked: true,
          mode: "static",
          user: null,
          hasUsers: false,
          inviteRequired: false,
        });
      });
  }, []);

  // In static mode (local vite dev), check if /data/summary.json exists.
  // If not (or if ?showcase is set), fall back to the interactive Showcase & Demo flow.
  useEffect(() => {
    if (!auth.checked || auth.mode !== "static") return;

    const params = new URLSearchParams(window.location.search);
    if (params.has("showcase")) {
      setStaticHasLocalData(false);
      return;
    }

    fetch("/data/summary.json")
      .then((res) => {
        const ct = res.headers.get("content-type") ?? "";
        if (!res.ok || !ct.includes("application/json")) {
          setStaticHasLocalData(false);
          return null;
        }
        return res.json() as Promise<DatasetSummary>;
      })
      .then((data) => {
        if (!data) return;
        setStaticHasLocalData(true);
        setSummary(data);
        if (data.bbox && dataVersion === 0) {
          flyTo(data.bbox);
        }
      })
      .catch(() => {
        setStaticHasLocalData(false);
      });
  }, [auth.checked, auth.mode, dataVersion]);

  const isAnonymousSession =
    (auth.mode === "d1" && !auth.user) ||
    (auth.mode === "static" && staticHasLocalData === false);

  const isDemoMode = isAnonymousSession && anonView === "demo";

  // Load summary + live_tracks for authenticated D1 users
  useEffect(() => {
    if (!auth.checked) return;
    if (auth.mode !== "d1" || !auth.user) return;

    setError(null);
    setLivePointsGeoJson(null);
    fetch("/api/summary")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<DatasetSummary>;
      })
      .then((data) => {
        setSummary(data);
        if (data.bbox && dataVersion === 0) {
          flyTo(data.bbox);
        }
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load summary"
        );
      });

    fetch("/api/tracks")
      .then((res) => (res.ok ? (res.json() as Promise<LiveTracksGeoJson>) : null))
      .then((fc) => {
        if (fc) setLiveTracksGeoJson(fc);
      })
      .catch(() => {
        // ignore if live_tracks table not migrated yet
      });
  }, [auth.checked, auth.mode, auth.user, dataVersion]);

  const activeSummary = isDemoMode ? DEMO_SUMMARY : summary;
  const activeLiveTracks = isDemoMode ? DEMO_TRACKS_GEOJSON : liveTracksGeoJson;
  const activeLivePoints = isDemoMode ? DEMO_POINTS_GEOJSON : livePointsGeoJson;

  const filteredActivities = useMemo(() => {
    if (!activeSummary) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeSummary.activities.filter((a) => {
      if (
        selectedSports.length > 0 &&
        !selectedSports.includes(a.activityType)
      ) {
        return false;
      }
      if (
        selectedCountries.length > 0 &&
        (!a.country || !selectedCountries.includes(a.country))
      ) {
        return false;
      }
      if (selectedUsers.length > 0 && !selectedUsers.includes(a.user)) {
        return false;
      }
      if (q && !a.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    activeSummary,
    selectedSports,
    selectedCountries,
    selectedUsers,
    searchQuery,
  ]);

  const selectedActivity = useMemo(
    () =>
      selectedActivityId
        ? (activeSummary?.activities.find((a) => a.id === selectedActivityId) ??
          null)
        : null,
    [activeSummary, selectedActivityId]
  );

  if (!auth.checked || (auth.mode === "static" && staticHasLocalData === null)) {
    return (
      <div className="grid h-full place-items-center bg-slate-950 text-xs text-slate-400">
        Loading otrails-edge…
      </div>
    );
  }

  function handleExploreDemo(preset?: DemoPreset) {
    setSelectedSports([]);
    setSelectedCountries([]);
    setSelectedUsers([]);
    setSearchQuery("");
    setError(null);
    setAnonView("demo");

    if (preset) {
      setSelectedActivityId(preset.id);
      setInfoCardDismissed(false);
      setTerrain3d(false);
      window.setTimeout(() => flyTo(preset.bbox), 150);
    } else {
      setSelectedActivityId(null);
      setInfoCardDismissed(false);
      setTerrain3d(false);
      window.setTimeout(() => flyTo(DEMO_SUMMARY.bbox), 150);
    }
  }

  function handleOpenAuth(mode: "login" | "signup") {
    setAuthInitialMode(mode);
    setAnonView("auth");
  }

  if (isAnonymousSession && anonView === "showcase") {
    return (
      <ShowcasePage
        hasUsers={auth.mode === "d1" ? auth.hasUsers : true}
        inviteRequired={auth.inviteRequired}
        onExploreDemo={handleExploreDemo}
        onOpenAuth={handleOpenAuth}
      />
    );
  }

  if (isAnonymousSession && anonView === "auth") {
    return (
      <AuthScreen
        hasUsers={auth.mode === "d1" ? auth.hasUsers : true}
        inviteRequired={auth.inviteRequired}
        initialMode={authInitialMode}
        initialInviteCode={urlInviteCode}
        onBack={() => setAnonView("showcase")}
        onAuthenticated={(user) => {
          if (window.location.search.includes("invite=")) {
            window.history.replaceState({}, "", window.location.pathname);
          }
          setAnonView("showcase");
          setAuth((prev) => ({ ...prev, user, hasUsers: true }));
        }}
      />
    );
  }

  function toggleItem(list: string[], value: string): string[] {
    return list.includes(value)
      ? list.filter((v) => v !== value)
      : [...list, value];
  }

  function handleToggleCountry(code: string) {
    const next = toggleItem(selectedCountries, code);
    setSelectedCountries(next);
    if (activeSummary) {
      const matching =
        next.length === 0
          ? activeSummary.activities
          : activeSummary.activities.filter(
              (a) => a.country && next.includes(a.country)
            );
      flyTo(mergeBboxes(matching.map((a) => a.bbox)));
    }
  }

  function handleSelectActivity(act: ActivitySummary) {
    if (selectedActivityId === act.id) {
      setSelectedActivityId(null);
      setInfoCardDismissed(false);
      const visibleBbox = mergeBboxes(filteredActivities.map((a) => a.bbox));
      flyTo(visibleBbox ?? activeSummary?.bbox ?? null);
      return;
    }
    setSelectedActivityId(act.id);
    setInfoCardDismissed(false);
    flyTo(act.bbox);
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  }

  function handleMapSelectActivity(id: string | null) {
    setSelectedActivityId(id);
    setInfoCardDismissed(false);
  }

  function handleRecenter() {
    if (selectedActivity) {
      flyTo(selectedActivity.bbox);
    }
  }

  function handleClearFilters() {
    setSelectedSports([]);
    setSelectedCountries([]);
    setSelectedUsers([]);
    setSearchQuery("");
    setSelectedActivityId(null);
    flyTo(activeSummary?.bbox ?? null);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAccountOpen(false);
    setSummary(null);
    setLiveTracksGeoJson(null);
    setSelectedActivityId(null);
    setAnonView("showcase");
    setAuth((prev) => ({ ...prev, user: null }));
  }

  useEffect(() => {
    setPickingLocation(false);
    setPinError(null);
  }, [selectedActivityId]);

  async function handleSavePinnedLocation(lat: number, lon: number) {
    if (!selectedActivityId || pinningLocation) return;
    setPinningLocation(true);
    setPinError(null);
    try {
      const res = await fetch("/api/tracks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedActivityId, lat, lon }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        bbox?: [number, number, number, number] | null;
      };
      if (!res.ok) {
        setPinError(data.error ?? `Failed to save pin (HTTP ${res.status})`);
        return;
      }
      setPickingLocation(false);
      setDataVersion((v) => v + 1);
      if (data.bbox) {
        flyTo(data.bbox);
      }
    } catch (err) {
      setPinError(
        err instanceof Error ? err.message : "Failed to save location"
      );
    } finally {
      setPinningLocation(false);
    }
  }

  const tilesBaseUrl = isDemoMode
    ? null
    : auth.mode === "d1"
      ? "/api/tiles"
      : "/data/tiles";

  return (
    <div className="relative h-full w-full">
      <TrailMap
        key={`${auth.mode}-${auth.user?.id ?? (isDemoMode ? "demo" : "anon")}`}
        styleId={styleId}
        tilesBaseUrl={tilesBaseUrl}
        liveTracksGeoJson={activeLiveTracks}
        livePointsGeoJson={activeLivePoints}
        terrain3d={terrain3d}
        selectedSports={selectedSports}
        selectedCountries={selectedCountries}
        selectedUsers={selectedUsers}
        selectedActivityId={selectedActivityId}
        selectedActivity={selectedActivity}
        flyTarget={flyTarget}
        onSelectActivity={handleMapSelectActivity}
        pickingLocation={pickingLocation}
        onPickLocation={(lat, lon) => void handleSavePinnedLocation(lat, lon)}
      />

      {pickingLocation && selectedActivity && (
        <div className="fixed top-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-cyan-500/50 bg-slate-900/95 px-4 py-2 text-xs text-cyan-100 shadow-2xl backdrop-blur-md">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="truncate max-w-[16rem] sm:max-w-xs">
            Click map to pin <strong>{selectedActivity.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => setPickingLocation(false)}
            className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 transition hover:bg-slate-700 hover:text-white"
          >
            Cancel
          </button>
        </div>
      )}

      {isDemoMode && (
        <div
          className={`fixed top-3 left-3 z-20 flex items-center gap-2 rounded-xl border border-slate-700/60 bg-slate-900/90 p-1 text-xs text-slate-200 shadow-xl backdrop-blur-md transition-[left] md:top-4 md:px-2.5 md:py-1.5 ${
            sidebarOpen ? "md:left-[24.25rem]" : "md:left-[12.25rem]"
          }`}
        >
          <button
            type="button"
            onClick={() => setAnonView("showcase")}
            aria-label="Back to overview"
            title="Back to overview"
            className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white md:px-2 md:py-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Overview</span>
          </button>
          <span className="hidden h-3.5 w-px bg-slate-700 md:inline-block" />
          <span className="hidden items-center gap-1.5 pr-1 whitespace-nowrap font-medium text-emerald-300 md:inline-flex">
            <Sparkles className="h-3.5 w-3.5" />
            Demo Atlas
          </span>
        </div>
      )}

      <Sidebar
        open={sidebarOpen}
        onToggleOpen={() => setSidebarOpen((v) => !v)}
        summary={activeSummary}
        error={error}
        filteredActivities={filteredActivities}
        selectedSports={selectedSports}
        onToggleSport={(s) => setSelectedSports((prev) => toggleItem(prev, s))}
        selectedCountries={selectedCountries}
        onToggleCountry={handleToggleCountry}
        selectedUsers={selectedUsers}
        onToggleUser={(u) => setSelectedUsers((prev) => toggleItem(prev, u))}
        searchQuery={searchQuery}
        onChangeSearch={setSearchQuery}
        selectedActivityId={selectedActivityId}
        onSelectActivity={handleSelectActivity}
        onClearFilters={handleClearFilters}
        currentUser={auth.user}
        onOpenAccount={() => setAccountOpen(true)}
        onOpenUpload={() => setUploadOpen(true)}
        garminSync={garminSync}
        onTriggerGarminSync={() => void handleTriggerGarminSync()}
        onDismissGarminSync={handleDismissGarminSync}
      />

      <MapControls
        styleId={styleId}
        onChangeStyle={setStyleId}
        terrain3d={terrain3d}
        onToggleTerrain={() => setTerrain3d((v) => !v)}
        showRecenter={selectedActivity !== null}
        onRecenter={handleRecenter}
      />

      {selectedActivity && !infoCardDismissed && (
        <TrackInfoCard
          activity={selectedActivity}
          onClose={() => {
            setPickingLocation(false);
            setInfoCardDismissed(true);
          }}
          hideOnMobile={sidebarOpen}
          canPinLocation={auth.mode === "d1" && Boolean(auth.user)}
          pickingLocation={pickingLocation}
          pinningLocation={pinningLocation}
          pinError={pinError}
          onStartPickLocation={() => {
            setPinError(null);
            setPickingLocation(true);
          }}
          onCancelPickLocation={() => {
            setPinError(null);
            setPickingLocation(false);
          }}
          onSaveLocation={(lat, lon) =>
            void handleSavePinnedLocation(lat, lon)
          }
        />
      )}

      {accountOpen && auth.user && (
        <AccountModal
          user={auth.user}
          onClose={() => setAccountOpen(false)}
          onLogout={handleLogout}
        />
      )}

      {uploadOpen && auth.user && (
        <UploadTrackModal
          onClose={() => setUploadOpen(false)}
          onUploaded={(newId, bbox) => {
            setUploadOpen(false);
            setSelectedActivityId(newId);
            setInfoCardDismissed(false);
            setDataVersion((v) => v + 1);
            flyTo(bbox);
          }}
        />
      )}
    </div>
  );
}
