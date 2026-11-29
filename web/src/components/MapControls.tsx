import { Crosshair, Flame, Layers, Mountain } from "lucide-react";
import { BASEMAP_STYLES, type BasemapStyleId } from "../types";

interface MapControlsProps {
  styleId: BasemapStyleId;
  onChangeStyle: (id: BasemapStyleId) => void;
  heatmapMode: boolean;
  onToggleHeatmap: () => void;
  terrain3d: boolean;
  onToggleTerrain: () => void;
  showRecenter: boolean;
  onRecenter: () => void;
}

export function MapControls({
  styleId,
  onChangeStyle,
  heatmapMode,
  onToggleHeatmap,
  terrain3d,
  onToggleTerrain,
  showRecenter,
  onRecenter,
}: MapControlsProps) {
  return (
    <div className="fixed top-3 right-3 z-10 flex flex-wrap items-center justify-end gap-2 md:top-4 md:right-4">
      <div className="flex items-center gap-1 rounded-xl border border-slate-700/60 bg-slate-900/90 p-1 shadow-xl backdrop-blur-md">
        <Layers className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-400" />
        {BASEMAP_STYLES.map((style) => (
          <button
            key={style.id}
            type="button"
            onClick={() => onChangeStyle(style.id)}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              styleId === style.id
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            {style.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onToggleHeatmap}
        title="Toggle Heatmap view"
        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium shadow-xl backdrop-blur-md transition ${
          heatmapMode
            ? "border-orange-500/50 bg-orange-500/20 text-orange-200"
            : "border-slate-700/60 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <Flame className="h-3.5 w-3.5" />
        Heat
      </button>

      <button
        type="button"
        onClick={onToggleTerrain}
        title="Toggle 3D Terrain"
        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium shadow-xl backdrop-blur-md transition ${
          terrain3d
            ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
            : "border-slate-700/60 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <Mountain className="h-3.5 w-3.5" />
        3D
      </button>

      {showRecenter && (
        <button
          type="button"
          onClick={onRecenter}
          title="Re-center selected trail"
          className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-emerald-200 shadow-xl backdrop-blur-md transition hover:bg-slate-800 hover:text-white"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Re-center
        </button>
      )}
    </div>
  );
}
