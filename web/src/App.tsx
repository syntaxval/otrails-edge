import { useEffect, useMemo, useRef, useState } from "react";
import { AccountModal } from "./components/AccountModal";
import { AuthScreen, type AuthUser } from "./components/AuthScreen";
import { MapControls } from "./components/MapControls";
import { Sidebar } from "./components/Sidebar";
import { type FlyTarget, TrailMap } from "./components/TrailMap";
import { UploadTrackModal } from "./components/UploadTrackModal";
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

export function App() {
  const [auth, setAuth] = useState<AuthState>({
    checked: false,
    mode: "static",
    user: null,
    hasUsers: false,
    inviteRequired: false,
  });
  const [accountOpen, setAccountOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [liveTracksGeoJson, setLiveTracksGeoJson] =
    useState<LiveTracksGeoJson | null>(null);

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
  const [flyTarget, setFlyTarget] = useState<FlyTarget | null>(null);
  const nonceRef = useRef(0);

  function flyTo(bbox: [number, number, number, number] | null) {
    if (!bbox) return;
    nonceRef.current += 1;
    setFlyTarget({ bbox, nonce: nonceRef.current });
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

  // Load summary + live_tracks once auth state is ready
  useEffect(() => {
    if (!auth.checked) return;
    if (auth.mode === "d1" && !auth.user) return;

    const summaryUrl =
      auth.mode === "d1" ? "/api/summary" : "/data/summary.json";

    setError(null);
    fetch(summaryUrl)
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

    if (auth.mode === "d1") {
      fetch("/api/tracks")
        .then((res) => (res.ok ? (res.json() as Promise<LiveTracksGeoJson>) : null))
        .then((fc) => {
          if (fc) setLiveTracksGeoJson(fc);
        })
        .catch(() => {
          // ignore if live_tracks table not migrated yet
        });
    }
  }, [auth.checked, auth.mode, auth.user, dataVersion]);

  const filteredActivities = useMemo(() => {
    if (!summary) return [];
    const q = searchQuery.trim().toLowerCase();
    return summary.activities.filter((a) => {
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
  }, [summary, selectedSports, selectedCountries, selectedUsers, searchQuery]);

  const selectedActivity = useMemo(
    () =>
      selectedActivityId
        ? (summary?.activities.find((a) => a.id === selectedActivityId) ?? null)
        : null,
    [summary, selectedActivityId]
  );

  if (!auth.checked) {
    return (
      <div className="grid h-full place-items-center bg-slate-950 text-xs text-slate-400">
        Loading otrails-edge…
      </div>
    );
  }

  if (auth.mode === "d1" && !auth.user) {
    return (
      <AuthScreen
        hasUsers={auth.hasUsers}
        inviteRequired={auth.inviteRequired}
        onAuthenticated={(user) =>
          setAuth((prev) => ({ ...prev, user, hasUsers: true }))
        }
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
    if (summary) {
      const matching =
        next.length === 0
          ? summary.activities
          : summary.activities.filter(
              (a) => a.country && next.includes(a.country)
            );
      flyTo(mergeBboxes(matching.map((a) => a.bbox)));
    }
  }

  function handleSelectActivity(act: ActivitySummary) {
    if (selectedActivityId === act.id) {
      setSelectedActivityId(null);
      const visibleBbox = mergeBboxes(filteredActivities.map((a) => a.bbox));
      flyTo(visibleBbox ?? summary?.bbox ?? null);
      return;
    }
    setSelectedActivityId(act.id);
    flyTo(act.bbox);
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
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
    flyTo(summary?.bbox ?? null);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAccountOpen(false);
    setSummary(null);
    setSelectedActivityId(null);
    setAuth((prev) => ({ ...prev, user: null }));
  }

  const tilesBaseUrl = auth.mode === "d1" ? "/api/tiles" : "/data/tiles";

  return (
    <div className="relative h-full w-full">
      <TrailMap
        key={`${auth.mode}-${auth.user?.id ?? "anon"}`}
        styleId={styleId}
        tilesBaseUrl={tilesBaseUrl}
        liveTracksGeoJson={liveTracksGeoJson}
        terrain3d={terrain3d}
        selectedSports={selectedSports}
        selectedCountries={selectedCountries}
        selectedUsers={selectedUsers}
        selectedActivityId={selectedActivityId}
        flyTarget={flyTarget}
        onSelectActivity={setSelectedActivityId}
      />

      <Sidebar
        open={sidebarOpen}
        onToggleOpen={() => setSidebarOpen((v) => !v)}
        summary={summary}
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
      />

      <MapControls
        styleId={styleId}
        onChangeStyle={setStyleId}
        terrain3d={terrain3d}
        onToggleTerrain={() => setTerrain3d((v) => !v)}
        showRecenter={selectedActivity !== null}
        onRecenter={handleRecenter}
      />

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
            setDataVersion((v) => v + 1);
            flyTo(bbox);
          }}
        />
      )}
    </div>
  );
}
