import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import {
  BASEMAP_STYLES,
  type BasemapStyleId,
  DEFAULT_SPORT_COLOR,
  SPORT_COLORS,
  countryFlag,
  formatCountryName,
  formatDate,
  formatDistance,
  formatDuration,
  formatSportLabel,
  getSportColor,
} from "../types";

export interface FlyTarget {
  bbox: [number, number, number, number];
  nonce: number;
}

interface TrailMapProps {
  styleId: BasemapStyleId;
  heatmapMode: boolean;
  terrain3d: boolean;
  selectedSports: string[];
  selectedCountries: string[];
  selectedUsers: string[];
  selectedActivityId: string | null;
  flyTarget: FlyTarget | null;
  onSelectActivity: (id: string | null) => void;
}

const TRACK_LAYER_IDS = ["tracks-casing", "tracks-line", "tracks-hit"];
const LINE_VISIBILITY_LAYERS = [
  "tracks-casing",
  "tracks-line",
  "tracks-selected-casing",
  "tracks-selected",
];
/** Sports rendered as a heatmap automatically even in normal line mode (e.g. court sports) */
const AUTO_HEATMAP_SPORTS = ["tennis_v2"];

// Tweak track appearance here:
const TRACK_STYLE = {
  /** Default opacity of unselected tracks (0 = invisible, 1 = solid) */
  defaultOpacity: 0.68,
  /** Opacity of other tracks while one track is selected */
  dimmedOpacity: 0.38,
  /** Subtle dark halo behind unselected tracks */
  defaultCasingOpacity: 0.25,
  dimmedCasingOpacity: 0.12,
  /** Selected track highlight color & outer casing */
  selectedColor: "#00d4ff",
  selectedCasingColor: "#083344",
};

const TRACK_LINE_WIDTH: maplibregl.ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  4,
  1.1,
  10,
  2.0,
  15,
  3.0,
];

const TRACK_CASING_WIDTH: maplibregl.ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  4,
  2.0,
  10,
  3.2,
  15,
  4.6,
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildColorExpression(): maplibregl.ExpressionSpecification {
  const expr: unknown[] = ["match", ["get", "activityType"]];
  for (const [sport, color] of Object.entries(SPORT_COLORS)) {
    expr.push(sport, color);
  }
  expr.push(DEFAULT_SPORT_COLOR);
  return expr as maplibregl.ExpressionSpecification;
}

function buildLineFilterExpression(
  sports: string[],
  countries: string[],
  users: string[]
): maplibregl.FilterSpecification | null {
  const clauses: unknown[] = ["all"];
  // Hide auto-heatmap court sports from tangled line rendering
  clauses.push([
    "!",
    ["in", ["get", "activityType"], ["literal", AUTO_HEATMAP_SPORTS]],
  ]);
  if (sports.length > 0) {
    clauses.push(["in", ["get", "activityType"], ["literal", sports]]);
  }
  if (countries.length > 0) {
    clauses.push(["in", ["get", "country"], ["literal", countries]]);
  }
  if (users.length > 0) {
    clauses.push(["in", ["get", "user"], ["literal", users]]);
  }
  return clauses as maplibregl.FilterSpecification;
}

function buildHeatmapFilterExpression(
  heatmapMode: boolean,
  sports: string[],
  countries: string[],
  users: string[],
  selectedActivityId: string | null
): maplibregl.FilterSpecification {
  const clauses: unknown[] = ["all"];
  if (heatmapMode) {
    if (selectedActivityId) {
      clauses.push(["==", ["get", "id"], selectedActivityId]);
    }
  } else {
    // In normal line mode, automatically render court sports (e.g. tennis) as a heatmap
    clauses.push([
      "in",
      ["get", "activityType"],
      ["literal", AUTO_HEATMAP_SPORTS],
    ]);
    if (selectedActivityId) {
      clauses.push(["==", ["get", "id"], selectedActivityId]);
    }
  }
  if (sports.length > 0) {
    clauses.push(["in", ["get", "activityType"], ["literal", sports]]);
  }
  if (countries.length > 0) {
    clauses.push(["in", ["get", "country"], ["literal", countries]]);
  }
  if (users.length > 0) {
    clauses.push(["in", ["get", "user"], ["literal", users]]);
  }
  return clauses as maplibregl.FilterSpecification;
}

function getStyleUrl(styleId: BasemapStyleId): string {
  return (
    BASEMAP_STYLES.find((s) => s.id === styleId)?.url ?? BASEMAP_STYLES[0].url
  );
}

export function TrailMap({
  styleId,
  heatmapMode,
  terrain3d,
  selectedSports,
  selectedCountries,
  selectedUsers,
  selectedActivityId,
  flyTarget,
  onSelectActivity,
}: TrailMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const currentStyleRef = useRef<BasemapStyleId>(styleId);
  const latestPropsRef = useRef({
    heatmapMode,
    terrain3d,
    selectedSports,
    selectedCountries,
    selectedUsers,
    selectedActivityId,
    onSelectActivity,
  });
  latestPropsRef.current = {
    heatmapMode,
    terrain3d,
    selectedSports,
    selectedCountries,
    selectedUsers,
    selectedActivityId,
    onSelectActivity,
  };

  function ensureOverlaysAndTerrain(map: maplibregl.Map) {
    if (!map.getSource("otrails")) {
      map.addSource("otrails", {
        type: "vector",
        tiles: [`${window.location.origin}/data/tiles/{z}/{x}/{y}.pbf`],
        minzoom: 0,
        maxzoom: 14,
      });

      map.addLayer({
        id: "tracks-casing",
        type: "line",
        source: "otrails",
        "source-layer": "tracks",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#0f172a",
          "line-opacity": TRACK_STYLE.defaultCasingOpacity,
          "line-width": TRACK_CASING_WIDTH,
        },
      });

      map.addLayer({
        id: "tracks-line",
        type: "line",
        source: "otrails",
        "source-layer": "tracks",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": buildColorExpression(),
          "line-opacity": TRACK_STYLE.defaultOpacity,
          "line-width": TRACK_LINE_WIDTH,
        },
      });

      map.addLayer({
        id: "tracks-selected-casing",
        type: "line",
        source: "otrails",
        "source-layer": "tracks",
        filter: ["==", ["get", "id"], ""],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": TRACK_STYLE.selectedCasingColor,
          "line-opacity": 0.9,
          "line-width": TRACK_CASING_WIDTH,
        },
      });

      map.addLayer({
        id: "tracks-selected",
        type: "line",
        source: "otrails",
        "source-layer": "tracks",
        filter: ["==", ["get", "id"], ""],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": TRACK_STYLE.selectedColor,
          "line-opacity": 1,
          "line-width": TRACK_LINE_WIDTH,
        },
      });

      map.addLayer({
        id: "tracks-heatmap",
        type: "heatmap",
        source: "otrails",
        "source-layer": "points",
        paint: {
          "heatmap-weight": 1,
          "heatmap-intensity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            0.7,
            12,
            1.4,
            17,
            2.2,
          ],
          "heatmap-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            6,
            12,
            14,
            16,
            22,
          ],
          "heatmap-opacity": 0.85,
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(37, 99, 235, 0)",
            0.15,
            "rgba(59, 130, 246, 0.55)",
            0.35,
            "rgba(6, 182, 212, 0.75)",
            0.55,
            "rgba(16, 185, 129, 0.85)",
            0.75,
            "rgba(250, 204, 21, 0.92)",
            0.9,
            "rgba(249, 115, 22, 0.96)",
            1,
            "rgba(239, 68, 68, 1)",
          ],
        },
      });

      map.addLayer({
        id: "tracks-hit",
        type: "line",
        source: "otrails",
        "source-layer": "tracks",
        paint: {
          "line-color": "#ffffff",
          "line-opacity": 0,
          "line-width": 16,
        },
      });
    }

    const {
      heatmapMode: hm,
      selectedSports: sp,
      selectedCountries: co,
      selectedUsers: us,
      selectedActivityId: actId,
      terrain3d: t3d,
    } = latestPropsRef.current;

    const lineFilter = buildLineFilterExpression(sp, co, us);
    for (const id of TRACK_LAYER_IDS) {
      if (map.getLayer(id)) {
        map.setFilter(id, id === "tracks-hit" ? null : lineFilter);
      }
    }
    const lineVis = hm ? "none" : "visible";
    for (const id of LINE_VISIBILITY_LAYERS) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", lineVis);
      }
    }
    if (map.getLayer("tracks-heatmap")) {
      map.setFilter(
        "tracks-heatmap",
        buildHeatmapFilterExpression(hm, sp, co, us, actId)
      );
    }
    const selectedFilter: maplibregl.FilterSpecification = [
      "all",
      ["==", ["get", "id"], actId ?? ""],
      [
        "!",
        ["in", ["get", "activityType"], ["literal", AUTO_HEATMAP_SPORTS]],
      ],
    ];
    if (map.getLayer("tracks-selected-casing")) {
      map.setFilter("tracks-selected-casing", selectedFilter);
    }
    if (map.getLayer("tracks-selected")) {
      map.setFilter("tracks-selected", selectedFilter);
    }
    if (map.getLayer("tracks-line")) {
      map.setPaintProperty(
        "tracks-line",
        "line-opacity",
        actId ? TRACK_STYLE.dimmedOpacity : TRACK_STYLE.defaultOpacity
      );
    }
    if (map.getLayer("tracks-casing")) {
      map.setPaintProperty(
        "tracks-casing",
        "line-opacity",
        actId ? TRACK_STYLE.dimmedCasingOpacity : TRACK_STYLE.defaultCasingOpacity
      );
    }

    if (t3d) {
      if (!map.getSource("terrain-dem")) {
        map.addSource("terrain-dem", {
          type: "raster-dem",
          tiles: [
            "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
          ],
          encoding: "terrarium",
          tileSize: 256,
          maxzoom: 15,
        });
      }
      map.setTerrain({ source: "terrain-dem", exaggeration: 1.4 });
    } else if (map.getTerrain()) {
      map.setTerrain(null);
    }
  }

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getStyleUrl(styleId),
      center: [13.4, 52.52],
      zoom: 6,
      maxPitch: 70,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.addControl(
      new maplibregl.ScaleControl({ unit: "metric" }),
      "bottom-left"
    );

    map.on("style.load", () => {
      ensureOverlaysAndTerrain(map);
    });

    map.on("mouseenter", "tracks-hit", () => {
      map.getCanvas().style.cursor = "pointer";
    });

    map.on("mouseleave", "tracks-hit", () => {
      map.getCanvas().style.cursor = "";
    });

    map.on("click", "tracks-hit", (e) => {
      const feature = e.features?.[0];
      if (!feature?.properties) return;

      const p = feature.properties;
      const id = String(p.id ?? "");
      latestPropsRef.current.onSelectActivity(id || null);

      const sport = String(p.activityType ?? "other");
      const color = getSportColor(sport);
      const name = escapeHtml(String(p.name ?? "Activity"));
      const date = escapeHtml(formatDate(String(p.startTime ?? "")));
      const dist = formatDistance(Number(p.distanceM ?? 0));
      const dur = formatDuration(Number(p.durationS ?? 0));
      const user = escapeHtml(String(p.user ?? ""));
      const countryCode = p.country ? String(p.country) : "";
      const countryBadge = countryCode
        ? `<span>${countryFlag(countryCode)} ${escapeHtml(formatCountryName(countryCode))}</span>`
        : "";
      const elev =
        p.elevationGainM != null && Number(p.elevationGainM) > 0
          ? `<span>↑ ${Math.round(Number(p.elevationGainM))} m</span>`
          : "";

      const html = `
        <div style="min-width:200px;font-family:system-ui,sans-serif;">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
            <span style="width:9px;height:9px;border-radius:9999px;background:${color};display:inline-block;"></span>
            <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#94a3b8;">${escapeHtml(formatSportLabel(sport))}</span>
            <span style="margin-left:auto;font-size:11px;color:#64748b;">@${user}</span>
          </div>
          <div style="font-weight:600;font-size:14px;color:#f8fafc;margin-bottom:6px;">${name}</div>
          <div style="display:flex;gap:12px;font-size:12px;color:#cbd5e1;">
            <span><strong>${dist}</strong></span>
            <span>${dur}</span>
            ${elev}
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748b;margin-top:6px;">
            <span>${date}</span>
            ${countryBadge}
          </div>
        </div>
      `;

      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(html)
        .addTo(map);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap style
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentStyleRef.current === styleId) return;
    currentStyleRef.current = styleId;
    map.setStyle(getStyleUrl(styleId));
  }, [styleId]);

  // Update filters, heatmap mode & selected highlight live
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const lineFilter = buildLineFilterExpression(
      selectedSports,
      selectedCountries,
      selectedUsers
    );
    for (const id of TRACK_LAYER_IDS) {
      if (map.getLayer(id)) {
        map.setFilter(id, id === "tracks-hit" ? null : lineFilter);
      }
    }
    const lineVis = heatmapMode ? "none" : "visible";
    for (const id of LINE_VISIBILITY_LAYERS) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", lineVis);
      }
    }
    if (map.getLayer("tracks-heatmap")) {
      map.setFilter(
        "tracks-heatmap",
        buildHeatmapFilterExpression(
          heatmapMode,
          selectedSports,
          selectedCountries,
          selectedUsers,
          selectedActivityId
        )
      );
    }
    const selectedFilter: maplibregl.FilterSpecification = [
      "all",
      ["==", ["get", "id"], selectedActivityId ?? ""],
      [
        "!",
        ["in", ["get", "activityType"], ["literal", AUTO_HEATMAP_SPORTS]],
      ],
    ];
    if (map.getLayer("tracks-selected-casing")) {
      map.setFilter("tracks-selected-casing", selectedFilter);
    }
    if (map.getLayer("tracks-selected")) {
      map.setFilter("tracks-selected", selectedFilter);
    }
    if (map.getLayer("tracks-line")) {
      map.setPaintProperty(
        "tracks-line",
        "line-opacity",
        selectedActivityId
          ? TRACK_STYLE.dimmedOpacity
          : TRACK_STYLE.defaultOpacity
      );
    }
    if (map.getLayer("tracks-casing")) {
      map.setPaintProperty(
        "tracks-casing",
        "line-opacity",
        selectedActivityId
          ? TRACK_STYLE.dimmedCasingOpacity
          : TRACK_STYLE.defaultCasingOpacity
      );
    }
  }, [
    heatmapMode,
    selectedSports,
    selectedCountries,
    selectedUsers,
    selectedActivityId,
  ]);

  // Toggle 3D terrain
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    if (terrain3d) {
      if (!map.getSource("terrain-dem")) {
        map.addSource("terrain-dem", {
          type: "raster-dem",
          tiles: [
            "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
          ],
          encoding: "terrarium",
          tileSize: 256,
          maxzoom: 15,
        });
      }
      map.setTerrain({ source: "terrain-dem", exaggeration: 1.4 });
      map.easeTo({ pitch: 55, duration: 500 });
    } else {
      if (map.getTerrain()) {
        map.setTerrain(null);
      }
      map.easeTo({ pitch: 0, duration: 500 });
    }
  }, [terrain3d]);

  // Fly to target bbox
  useEffect(() => {
    if (!flyTarget || !mapRef.current) return;
    const [minLon, minLat, maxLon, maxLat] = flyTarget.bbox;
    const isDesktop = window.innerWidth >= 768;
    mapRef.current.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      {
        padding: isDesktop
          ? { top: 80, bottom: 60, left: 390, right: 60 }
          : { top: 72, bottom: 110, left: 32, right: 32 },
        maxZoom: 14.5,
        duration: 650,
      }
    );
  }, [flyTarget]);

  return <div ref={containerRef} className="h-full w-full" />;
}
