import { useEffect, useState } from "react";
import { TrailMap } from "./components/TrailMap";
import { type DatasetSummary, formatDistance } from "./types";

export function App() {
  const [summary, setSummary] = useState<DatasetSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/data/summary.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<DatasetSummary>;
      })
      .then(setSummary)
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load summary.json"
        );
      });
  }, []);

  return (
    <div className="relative h-full w-full">
      <TrailMap bbox={summary?.bbox ?? null} />

      <header className="pointer-events-auto fixed top-4 left-4 z-10 flex items-center gap-3 rounded-2xl border border-slate-700/60 bg-slate-900/90 px-4 py-2.5 shadow-xl backdrop-blur-md">
        <img
          src="/otrails.svg"
          alt="otrails-edge"
          className="h-8 w-8 rounded-lg"
        />
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-slate-100">
            otrails-edge
          </h1>
          {summary ? (
            <p className="text-xs text-slate-400">
              {summary.totalActivities} trails ·{" "}
              {formatDistance(summary.totalDistanceM)}
            </p>
          ) : error ? (
            <p className="text-xs text-amber-400">
              No dataset found ({error})
            </p>
          ) : (
            <p className="text-xs text-slate-400">Loading trails…</p>
          )}
        </div>
      </header>
    </div>
  );
}
