import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { type LivePointsGeoJson } from "../lib/demoDataset";
import {
  type ActivitySummary,
  BASEMAP_STYLES,
  type BasemapStyleId,
  DEFAULT_SPORT_COLOR,
  type LiveTracksGeoJson,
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
  tilesBaseUrl: string | null;
  liveTracksGeoJson: LiveTracksGeoJson | null;
  livePointsGeoJson?: LivePointsGeoJson | null;
  terrain3d: boolean;
  selectedSports: string[];
  selectedCountries: string[];
  selectedUsers: string[];
  selectedActivityId: string | null;
  selectedActivity?: ActivitySummary | null;
  flyTarget: FlyTarget | null;
  onSelectActivity: (id: string | null) => void;
  pickingLocation?: boolean;
  onPickLocation?: (lat: number, lon: number) => void;
  scrollZoom?: boolean;
  compact?: boolean;
}

const TRACK_LAYER_IDS = [
  "tracks-casing",
  "tracks-line",
  "tracks-hit",
  "live-tracks-casing",
  "live-tracks-line",
  "live-tracks-hit",
];
const EMPTY_FC: LiveTracksGeoJson = {
  type: "FeatureCollection",
  features: [],
};
const EMPTY_POINTS_FC: LivePointsGeoJson = {
  type: "FeatureCollection",
  features: [],
};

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

const CLOCK_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;color:#94a3b8;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
const MOUNTAIN_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;color:#94a3b8;" aria-hidden="true"><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>`;

interface PopupActivityInfo {
  activityType: string;
  name: string;
  startTime: string;
  distanceM: number;
  durationS: number;
  elevationGainM: number | null;
  country: string | null;
}

function buildActivityPopupHtml(info: PopupActivityInfo): string {
  const sport = info.activityType || "other";
  const color = getSportColor(sport);
  const name = escapeHtml(info.name || "Activity");
  const date = escapeHtml(formatDate(info.startTime || ""));
  const dist = formatDistance(info.distanceM || 0);
  const dur = formatDuration(info.durationS || 0);
  const countryCode = info.country ?? "";
  const countryBadge = countryCode
    ? `<span>${countryFlag(countryCode)} ${escapeHtml(formatCountryName(countryCode))}</span>`
    : "";
  const elevRounded =
    info.elevationGainM != null ? Math.round(info.elevationGainM) : 0;
  const elev =
    elevRounded !== 0
      ? `<span style="display:inline-flex;align-items:center;gap:4px;" title="Elevation gain">${MOUNTAIN_ICON_SVG}<span>${elevRounded > 0 ? `+${elevRounded}` : elevRounded} m</span></span>`
      : "";

  return `
    <div style="min-width:200px;font-family:system-ui,sans-serif;">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;padding-right:20px;">
        <span style="width:9px;height:9px;border-radius:9999px;background:${color};display:inline-block;"></span>
        <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#94a3b8;">${escapeHtml(formatSportLabel(sport))}</span>
      </div>
      <div style="font-weight:600;font-size:14px;color:#f8fafc;margin-bottom:6px;">${name}</div>
      <div style="display:flex;align-items:center;gap:12px;font-size:12px;color:#cbd5e1;">
        <span><strong>${dist}</strong></span>
        <span style="display:inline-flex;align-items:center;gap:4px;" title="Duration">${CLOCK_ICON_SVG}<span>${dur}</span></span>
        ${elev}
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748b;margin-top:6px;">
        <span>${date}</span>
        ${countryBadge}
      </div>
    </div>
  `;
}

function getActivityPopupAnchor(
  activity: ActivitySummary,
  liveTracksGeoJson: LiveTracksGeoJson | null
): [number, number] | null {
  const feature = liveTracksGeoJson?.features.find(
    (f) => String(f.properties?.id ?? "") === activity.id
  );
  if (feature) {
    const geom = feature.geometry;
    if (geom.type === "Point" && geom.coordinates.length >= 2) {
      return [Number(geom.coordinates[0]), Number(geom.coordinates[1])];
    } else if (geom.type === "LineString" && geom.coordinates.length > 0) {
      const mid = geom.coordinates[Math.floor(geom.coordinates.length / 2)] as number[];
      if (mid.length >= 2) return [mid[0], mid[1]];
    } else if (geom.type === "MultiLineString" && geom.coordinates.length > 0) {
      const flat = (geom.coordinates as number[][][]).flat();
      if (flat.length > 0) {
        const mid = flat[Math.floor(flat.length / 2)];
        if (mid.length >= 2) return [mid[0], mid[1]];
      }
    }
  }
  if (!activity.bbox) return null;
  const [minLon, minLat, maxLon, maxLat] = activity.bbox;
  return [(minLon + maxLon) / 2, (minLat + maxLat) / 2];
}

function buildColorExpression(): maplibregl.ExpressionSpecification {
  const expr: unknown[] = ["match", ["get", "activityType"]];
  for (const [sport, color] of Object.entries(SPORT_COLORS)) {
    expr.push(sport, color);
  }
  expr.push(DEFAULT_SPORT_COLOR);
  return expr as maplibregl.ExpressionSpecification;
}

function buildFilterExpression(
  sports: string[],
  countries: string[],
  users: string[],
  onlyActivityId?: string | null
): maplibregl.FilterSpecification | null {
  const clauses: unknown[] = ["all"];
  if (onlyActivityId) {
    clauses.push(["==", ["get", "id"], onlyActivityId]);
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
  return clauses.length > 1
    ? (clauses as maplibregl.FilterSpecification)
    : null;
}

function getStyleUrl(styleId: BasemapStyleId): string {
  return (
    BASEMAP_STYLES.find((s) => s.id === styleId)?.url ?? BASEMAP_STYLES[0].url
  );
}

export function TrailMap({
  styleId,
  tilesBaseUrl,
  liveTracksGeoJson,
  livePointsGeoJson = null,
  terrain3d,
  selectedSports,
  selectedCountries,
  selectedUsers,
  selectedActivityId,
  selectedActivity = null,
  flyTarget,
  onSelectActivity,
  pickingLocation = false,
  onPickLocation,
  scrollZoom = true,
  compact = false,
}: TrailMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const lastMapClickIdRef = useRef<string | null>(null);
  const styleReadyRef = useRef(false);
  const currentStyleRef = useRef<BasemapStyleId>(styleId);
  const latestPropsRef = useRef({
    tilesBaseUrl,
    liveTracksGeoJson,
    livePointsGeoJson,
    terrain3d,
    selectedSports,
    selectedCountries,
    selectedUsers,
    selectedActivityId,
    onSelectActivity,
    pickingLocation,
    onPickLocation,
  });
  latestPropsRef.current = {
    tilesBaseUrl,
    liveTracksGeoJson,
    livePointsGeoJson,
    terrain3d,
    selectedSports,
    selectedCountries,
    selectedUsers,
    selectedActivityId,
    onSelectActivity,
    pickingLocation,
    onPickLocation,
  };

  function syncFiltersAndOpacity(map: maplibregl.Map) {
    const {
      selectedSports: sp,
      selectedCountries: co,
      selectedUsers: us,
      selectedActivityId: actId,
    } = latestPropsRef.current;

    const filter = buildFilterExpression(sp, co, us);
    for (const id of TRACK_LAYER_IDS) {
      if (map.getLayer(id)) {
        map.setFilter(id, filter);
      }
    }
    for (const heatmapId of ["tracks-heatmap", "live-points-heatmap"]) {
      if (map.getLayer(heatmapId)) {
        // When a track is selected, focus heatmap on that track's dwell/court points (if any)
        map.setFilter(
          heatmapId,
          buildFilterExpression(sp, co, us, actId)
        );
      }
    }
    const selectedFilter: maplibregl.FilterSpecification = [
      "==",
      ["get", "id"],
      actId ?? "",
    ];
    for (const id of [
      "tracks-selected-casing",
      "tracks-selected",
      "live-tracks-selected-casing",
      "live-tracks-selected",
    ]) {
      if (map.getLayer(id)) {
        map.setFilter(id, selectedFilter);
      }
    }
    if (map.getLayer("live-point-activities")) {
      const pointFilter = (
        filter
          ? ["all", ["==", ["geometry-type"], "Point"], filter]
          : ["==", ["geometry-type"], "Point"]
      ) as maplibregl.FilterSpecification;
      map.setFilter("live-point-activities", pointFilter);
      map.setPaintProperty(
        "live-point-activities",
        "circle-opacity",
        actId ? 0.5 : 0.92
      );
    }
    if (map.getLayer("live-point-activities-selected")) {
      map.setFilter("live-point-activities-selected", [
        "all",
        ["==", ["geometry-type"], "Point"],
        ["==", ["get", "id"], actId ?? ""],
      ]);
    }
    for (const id of ["tracks-line", "live-tracks-line"]) {
      if (map.getLayer(id)) {
        map.setPaintProperty(
          id,
          "line-opacity",
          actId ? TRACK_STYLE.dimmedOpacity : TRACK_STYLE.defaultOpacity
        );
      }
    }
    for (const id of ["tracks-casing", "live-tracks-casing"]) {
      if (map.getLayer(id)) {
        map.setPaintProperty(
          id,
          "line-opacity",
          actId
            ? TRACK_STYLE.dimmedCasingOpacity
            : TRACK_STYLE.defaultCasingOpacity
        );
      }
    }
  }

  function ensureOverlaysAndTerrain(map: maplibregl.Map) {
    if (latestPropsRef.current.tilesBaseUrl && !map.getSource("otrails")) {
      map.addSource("otrails", {
        type: "vector",
        tiles: [`${window.location.origin}${latestPropsRef.current.tilesBaseUrl}/{z}/{x}/{y}.pbf`],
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

      // Thermal heatmap for court sports (tennis) and auto-detected stationary/cafe dwell clusters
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

      map.addLayer({
        id: "live-point-activities",
        type: "circle",
        source: "live-tracks",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            5,
            10,
            7,
            15,
            9,
          ],
          "circle-color": buildColorExpression(),
          "circle-opacity": 0.92,
          "circle-stroke-color": "#0f172a",
          "circle-stroke-width": 2,
        },
      });

      map.addLayer({
        id: "live-point-activities-selected",
        type: "circle",
        source: "live-tracks",
        filter: [
          "all",
          ["==", ["geometry-type"], "Point"],
          ["==", ["get", "id"], ""],
        ],
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            7,
            10,
            9,
            15,
            12,
          ],
          "circle-color": TRACK_STYLE.selectedColor,
          "circle-opacity": 1,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2.5,
        },
      });
    }

    // Incremental live_tracks GeoJSON source (from weekly Garmin sync or browser upload)
    if (!map.getSource("live-tracks")) {
      map.addSource("live-tracks", {
        type: "geojson",
        data: latestPropsRef.current.liveTracksGeoJson ?? EMPTY_FC,
      });

      map.addLayer({
        id: "live-tracks-casing",
        type: "line",
        source: "live-tracks",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#0f172a",
          "line-opacity": TRACK_STYLE.defaultCasingOpacity,
          "line-width": TRACK_CASING_WIDTH,
        },
      });

      map.addLayer({
        id: "live-tracks-line",
        type: "line",
        source: "live-tracks",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": buildColorExpression(),
          "line-opacity": TRACK_STYLE.defaultOpacity,
          "line-width": TRACK_LINE_WIDTH,
        },
      });

      map.addLayer({
        id: "live-tracks-selected-casing",
        type: "line",
        source: "live-tracks",
        filter: ["==", ["get", "id"], ""],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": TRACK_STYLE.selectedCasingColor,
          "line-opacity": 0.9,
          "line-width": TRACK_CASING_WIDTH,
        },
      });

      map.addLayer({
        id: "live-tracks-selected",
        type: "line",
        source: "live-tracks",
        filter: ["==", ["get", "id"], ""],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": TRACK_STYLE.selectedColor,
          "line-opacity": 1,
          "line-width": TRACK_LINE_WIDTH,
        },
      });

      map.addLayer({
        id: "live-tracks-hit",
        type: "line",
        source: "live-tracks",
        paint: {
          "line-color": "#ffffff",
          "line-opacity": 0,
          "line-width": 16,
        },
      });

      map.addLayer({
        id: "live-point-activities",
        type: "circle",
        source: "live-tracks",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            5,
            10,
            7,
            15,
            9,
          ],
          "circle-color": buildColorExpression(),
          "circle-opacity": 0.92,
          "circle-stroke-color": "#0f172a",
          "circle-stroke-width": 2,
        },
      });

      map.addLayer({
        id: "live-point-activities-selected",
        type: "circle",
        source: "live-tracks",
        filter: [
          "all",
          ["==", ["geometry-type"], "Point"],
          ["==", ["get", "id"], ""],
        ],
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            7,
            10,
            9,
            15,
            12,
          ],
          "circle-color": TRACK_STYLE.selectedColor,
          "circle-opacity": 1,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2.5,
        },
      });
    }

    if (!map.getSource("live-points")) {
      map.addSource("live-points", {
        type: "geojson",
        data: latestPropsRef.current.livePointsGeoJson ?? EMPTY_POINTS_FC,
      });

      map.addLayer({
        id: "live-points-heatmap",
        type: "heatmap",
        source: "live-points",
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
    }

    syncFiltersAndOpacity(map);
    syncTerrain(map, false);
  }

  function syncTerrain(map: maplibregl.Map, animate: boolean) {
    const enabled = latestPropsRef.current.terrain3d;
    const beforeTrackId = map.getLayer("tracks-casing")
      ? "tracks-casing"
      : map.getLayer("live-tracks-casing")
        ? "live-tracks-casing"
        : undefined;

    if (enabled) {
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
      if (!map.getSource("terrain-hillshade-dem")) {
        map.addSource("terrain-hillshade-dem", {
          type: "raster-dem",
          tiles: [
            "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
          ],
          encoding: "terrarium",
          tileSize: 256,
          maxzoom: 15,
        });
      }
      if (!map.getLayer("terrain-hillshade")) {
        map.addLayer(
          {
            id: "terrain-hillshade",
            type: "hillshade",
            source: "terrain-hillshade-dem",
            layout: { visibility: "visible" },
            paint: {
              "hillshade-exaggeration": 0.45,
              "hillshade-shadow-color": "#334155",
              "hillshade-highlight-color": "#ffffff",
              "hillshade-accent-color": "#64748b",
            },
          },
          beforeTrackId
        );
      } else {
        map.setLayoutProperty("terrain-hillshade", "visibility", "visible");
      }
      map.setTerrain({ source: "terrain-dem", exaggeration: 1.25 });
      if (animate) {
        map.easeTo({ pitch: 48, duration: 500 });
      }
    } else {
      if (map.getTerrain()) {
        map.setTerrain(null);
      }
      if (map.getLayer("terrain-hillshade")) {
        map.setLayoutProperty("terrain-hillshade", "visibility", "none");
      }
      if (animate) {
        map.easeTo({ pitch: 0, duration: 450 });
      }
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
      scrollZoom,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.addControl(
      new maplibregl.ScaleControl({ unit: "metric" }),
      "bottom-left"
    );

    map.on("style.load", () => {
      styleReadyRef.current = true;
      ensureOverlaysAndTerrain(map);
    });

    // Keep the compact attribution control collapsed by default (still toggleable via the (i) icon)
    const collapseAttribution = () => {
      const attrib = containerRef.current?.querySelector<HTMLDetailsElement>(
        "details.maplibregl-ctrl-attrib"
      );
      if (attrib) {
        attrib.removeAttribute("open");
        attrib.classList.remove("maplibregl-compact-show");
      }
    };
    map.once("load", collapseAttribution);

    map.on("click", (e) => {
      if (latestPropsRef.current.pickingLocation) {
        latestPropsRef.current.onPickLocation?.(e.lngLat.lat, e.lngLat.lng);
      }
    });

    for (const hitLayer of [
      "tracks-hit",
      "live-tracks-hit",
      "live-point-activities",
    ]) {
      map.on("mouseenter", hitLayer, () => {
        if (!latestPropsRef.current.pickingLocation) {
          map.getCanvas().style.cursor = "pointer";
        }
      });

      map.on("mouseleave", hitLayer, () => {
        map.getCanvas().style.cursor = latestPropsRef.current.pickingLocation
          ? "crosshair"
          : "";
      });

      map.on("click", hitLayer, (e) => {
        if (latestPropsRef.current.pickingLocation) return;
        const feature = e.features?.[0];
        if (!feature?.properties) return;

        const p = feature.properties;
        const id = String(p.id ?? "");
        lastMapClickIdRef.current = id || null;
        latestPropsRef.current.onSelectActivity(id || null);

        if (!compact) return;

        const html = buildActivityPopupHtml({
          activityType: String(p.activityType ?? "other"),
          name: String(p.name ?? "Activity"),
          startTime: String(p.startTime ?? ""),
          distanceM: Number(p.distanceM ?? 0),
          durationS: Number(p.durationS ?? 0),
          elevationGainM:
            p.elevationGainM != null ? Number(p.elevationGainM) : null,
          country: p.country ? String(p.country) : null,
        });

        popupRef.current?.remove();
        const popup = new maplibregl.Popup({ offset: 10 })
          .setLngLat(e.lngLat)
          .setHTML(html)
          .addTo(map);
        popup.on("close", () => {
          if (popupRef.current === popup) {
            popupRef.current = null;
          }
        });
        popupRef.current = popup;
      });
    }

    mapRef.current = map;

    const handleResize = () => {
      map.resize();
    };
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;
    resizeObserver?.observe(containerRef.current);
    window.visualViewport?.addEventListener("resize", handleResize);
    const rafId = window.requestAnimationFrame(() => {
      handleResize();
      collapseAttribution();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.visualViewport?.removeEventListener("resize", handleResize);
      popupRef.current?.remove();
      popupRef.current = null;
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap style
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentStyleRef.current === styleId) return;
    currentStyleRef.current = styleId;
    styleReadyRef.current = false;
    map.setStyle(getStyleUrl(styleId));
  }, [styleId]);

  // Sync live_tracks GeoJSON data when updated (e.g. after browser upload)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource("live-tracks") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (src) {
      src.setData(liveTracksGeoJson ?? EMPTY_FC);
    }
    const pointsSrc = map.getSource("live-points") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (pointsSrc) {
      pointsSrc.setData(livePointsGeoJson ?? EMPTY_POINTS_FC);
    }
  }, [liveTracksGeoJson, livePointsGeoJson]);

  // Update filters & selected highlight live
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncFiltersAndOpacity(map);
  }, [selectedSports, selectedCountries, selectedUsers, selectedActivityId]);

  // Auto-open floating popup only in compact preview mode; full map uses docked TrackInfoCard
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !compact) return;

    if (!selectedActivity) {
      lastMapClickIdRef.current = null;
      popupRef.current?.remove();
      popupRef.current = null;
      return;
    }

    if (lastMapClickIdRef.current === selectedActivity.id) {
      lastMapClickIdRef.current = null;
      return;
    }

    const anchor = getActivityPopupAnchor(
      selectedActivity,
      latestPropsRef.current.liveTracksGeoJson
    );
    if (!anchor) return;
    const html = buildActivityPopupHtml(selectedActivity);

    popupRef.current?.remove();
    const popup = new maplibregl.Popup({ offset: 10 })
      .setLngLat(anchor)
      .setHTML(html)
      .addTo(map);
    popup.on("close", () => {
      if (popupRef.current === popup) {
        popupRef.current = null;
      }
    });
    popupRef.current = popup;
  }, [selectedActivity, compact]);

  // Update cursor when picking a pin location on the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pickingLocation ? "crosshair" : "";
  }, [pickingLocation]);

  // Toggle 3D terrain
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncTerrain(map, true);
  }, [terrain3d]);

  // Fly to target bbox
  useEffect(() => {
    if (!flyTarget || !mapRef.current) return;
    const map = mapRef.current;
    const [minLon, minLat, maxLon, maxLat] = flyTarget.bbox;
    const isDesktop = window.innerWidth >= 768;
    const padding = compact
      ? { top: 56, bottom: 40, left: 40, right: 40 }
      : isDesktop
        ? { top: 80, bottom: 60, left: 390, right: 60 }
        : { top: 72, bottom: 110, left: 32, right: 32 };

    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      {
        padding,
        maxZoom: 15.2,
        duration: 750,
        pitch: latestPropsRef.current.terrain3d ? 48 : 0,
      }
    );
  }, [flyTarget, compact]);

  return <div ref={containerRef} className="h-full w-full" />;
}
