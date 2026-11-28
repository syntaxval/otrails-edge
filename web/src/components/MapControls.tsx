import { Layers, Maximize2, Mountain } from "lucide-react";
import { BASEMAP_STYLES, type BasemapStyleId } from "../types";

interface MapControlsProps {
  styleId: BasemapStyleId;
  onChangeStyle: (id: BasemapStyleId) => void;
  terrain3d: boolean;
  onToggleTerrain: () => void;
  onResetView: () => void;
}

export function MapControls({
  styleId,
  onChangeStyle,
  terrain3d,
  onToggleTerrain,
  onResetView,
}: MapControlsProps) {
  return (
    <div className="fixed top-4 right-4 z-10 flex flex-wrap items-center gap-2">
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

      <button
        type="button"
        onClick={onResetView}
        title="Fit all visible trails"
        className="flex items-center gap-1.5 rounded-xl border border-slate-700/60 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-300 shadow-xl backdrop-blur-md transition hover:bg-slate-800 hover:text-white"
      >
        <Maximize2 className="h-3.5 w-3.5" />
        Fit
      </button>
    </div>
  );
}
