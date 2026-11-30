import { useMemo, useState } from "react";
import { Upload, X } from "lucide-react";
import {
  type ParsedTrackFile,
  computeTrackStats,
  parseTrackFile,
  trimTrackPoints,
} from "../lib/trackParser";
import { formatDistance, formatDuration } from "../types";

interface UploadTrackModalProps {
  onClose: () => void;
  onUploaded: (newActivityId: string, bbox: [number, number, number, number]) => void;
}

const SPORT_OPTIONS = [
  { value: "walking", label: "Walking" },
  { value: "running", label: "Running" },
  { value: "hiking", label: "Hiking" },
  { value: "cycling", label: "Cycling" },
  { value: "tennis_v2", label: "Tennis" },
];

export function UploadTrackModal({
  onClose,
  onUploaded,
}: UploadTrackModalProps) {
  const [parsed, setParsed] = useState<ParsedTrackFile | null>(null);
  const [name, setName] = useState("");
  const [sport, setSport] = useState("walking");
  const [trimMeters, setTrimMeters] = useState(150);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileChange(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const result = await parseTrackFile(file);
      setParsed(result);
      setName(result.name);
      setSport(result.activityType);
    } catch (err: unknown) {
      setParsed(null);
      setError(err instanceof Error ? err.message : "Failed to parse file");
    }
  }

  const trimmedPoints = useMemo(() => {
    if (!parsed) return [];
    return trimTrackPoints(parsed.points, trimMeters);
  }, [parsed, trimMeters]);

  const previewStats = useMemo(() => {
    if (trimmedPoints.length < 2) return null;
    return computeTrackStats(trimmedPoints);
  }, [trimmedPoints]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed || !previewStats || trimmedPoints.length < 2) {
      setError("Track is too short after privacy trimming. Try lowering trim meters.");
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const id = `upload-${Date.now()}`;
      const coordinates = trimmedPoints.map((p) => [p.lon, p.lat]);

      const payload = {
        tracks: [
          {
            summary: {
              id,
              name: name.trim() || parsed.name,
              activityType: sport,
              country: null,
              startTime: parsed.startTime,
              distanceM: previewStats.distanceM,
              durationS: previewStats.durationS,
              elevationGainM: previewStats.elevationGainM,
              pointCount: trimmedPoints.length,
              trimmedMeters: trimMeters,
              visibility: "private",
              bbox: previewStats.bbox,
            },
            feature: {
              type: "Feature" as const,
              properties: { id },
              geometry: {
                type: "LineString" as const,
                coordinates,
              },
            },
          },
        ],
      };

      const res = await fetch("/api/tracks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Upload failed");
        return;
      }

      onUploaded(id, previewStats.bbox);
    } catch {
      setError("Network error while uploading track.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 grid place-items-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel-in w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Upload className="h-4 w-4 text-emerald-400" />
            Add Track
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label
              htmlFor="track-file-input"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/70 px-4 py-6 text-center transition hover:border-emerald-500/60"
            >
              <Upload className="mb-2 h-6 w-6 text-slate-400" />
              <span className="text-xs font-medium text-slate-200">
                Choose a .gpx, .tcx, or .geojson file
              </span>
              <span className="mt-1 text-[11px] text-slate-500">
                Parsed locally in your browser before uploading
              </span>
              <input
                id="track-file-input"
                type="file"
                accept=".gpx,.tcx,.geojson,.json"
                onChange={(e) => void handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
            </label>
          </div>

          {parsed && (
            <>
              <div>
                <label
                  htmlFor="track-name"
                  className="mb-1 block text-xs text-slate-400"
                >
                  Activity name
                </label>
                <input
                  id="track-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="track-sport"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Sport
                  </label>
                  <select
                    id="track-sport"
                    value={sport}
                    onChange={(e) => setSport(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {SPORT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="track-trim"
                    className="mb-1 block text-xs text-slate-400"
                  >
                    Privacy trim (m)
                  </label>
                  <input
                    id="track-trim"
                    type="number"
                    min={0}
                    max={2000}
                    step={50}
                    value={trimMeters}
                    onChange={(e) => setTrimMeters(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {previewStats ? (
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-800/60 p-2.5 text-center text-xs">
                  <div>
                    <div className="font-semibold text-slate-100">
                      {formatDistance(previewStats.distanceM)}
                    </div>
                    <div className="text-[10px] text-slate-400">Distance</div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100">
                      {previewStats.durationS > 0
                        ? formatDuration(previewStats.durationS)
                        : "-"}
                    </div>
                    <div className="text-[10px] text-slate-400">Duration</div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100">
                      {trimmedPoints.length}
                    </div>
                    <div className="text-[10px] text-slate-400">Points</div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-400">
                  Track is shorter than 2x the privacy trim. Lower trim meters to keep it.
                </p>
              )}
            </>
          )}

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!previewStats || uploading}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {uploading ? "Uploading…" : "Add to Map"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
