import { useEffect, useMemo, useRef, useState } from "react";
import { MapControls } from "./components/MapControls";
import { Sidebar } from "./components/Sidebar";
import { type FlyTarget, TrailMap } from "./components/TrailMap";
import {
  type ActivitySummary,
  type BasemapStyleId,
  type DatasetSummary,
  mergeBboxes,
} from "./types";

export function App() {
  const [summary, setSummary] = useState<DatasetSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [styleId, setStyleId] = useState<BasemapStyleId>("positron");
  const [heatmapMode, setHeatmapMode] = useState(false);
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

  useEffect(() => {
    fetch("/data/summary.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<DatasetSummary>;
      })
      .then((data) => {
        setSummary(data);
        if (data.bbox) {
          flyTo(data.bbox);
        }
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load summary.json"
        );
      });
  }, []);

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

  return (
    <div className="relative h-full w-full">
      <TrailMap
        styleId={styleId}
        heatmapMode={heatmapMode}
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
      />

      <MapControls
        styleId={styleId}
        onChangeStyle={setStyleId}
        heatmapMode={heatmapMode}
        onToggleHeatmap={() => setHeatmapMode((v) => !v)}
        terrain3d={terrain3d}
        onToggleTerrain={() => setTerrain3d((v) => !v)}
        showRecenter={selectedActivity !== null}
        onRecenter={handleRecenter}
      />
    </div>
  );
}
