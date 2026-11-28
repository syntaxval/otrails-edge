import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import {
  DEFAULT_SPORT_COLOR,
  SPORT_COLORS,
  formatDate,
  formatDistance,
  formatDuration,
  formatSportLabel,
  getSportColor,
} from "../types";

interface TrailMapProps {
  bbox: [number, number, number, number] | null;
}

const OPENFREEMAP_LIBERTY = "https://tiles.openfreemap.org/styles/liberty";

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

export function TrailMap({ bbox }: TrailMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const fittedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPENFREEMAP_LIBERTY,
      center: [13.4, 52.52],
      zoom: 6,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

    map.on("style.load", () => {
      if (map.getSource("otrails")) return;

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
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": "#0f172a",
          "line-opacity": 0.55,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            3,
            10,
            5,
            15,
            7.5,
          ],
        },
      });

      map.addLayer({
        id: "tracks-line",
        type: "line",
        source: "otrails",
        "source-layer": "tracks",
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": buildColorExpression(),
          "line-opacity": 0.9,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            1.6,
            10,
            3,
            15,
            4.5,
          ],
        },
      });

      // Invisible wider hit area for effortless clicking/hovering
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
      const sport = String(p.activityType ?? "other");
      const color = getSportColor(sport);
      const name = escapeHtml(String(p.name ?? "Activity"));
      const date = escapeHtml(formatDate(String(p.startTime ?? "")));
      const dist = formatDistance(Number(p.distanceM ?? 0));
      const dur = formatDuration(Number(p.durationS ?? 0));
      const user = escapeHtml(String(p.user ?? ""));
      const elev =
        p.elevationGainM != null && Number(p.elevationGainM) > 0
          ? `<span>↑ ${Math.round(Number(p.elevationGainM))} m</span>`
          : "";

      const html = `
        <div style="min-width:190px;font-family:system-ui,sans-serif;">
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
          <div style="font-size:11px;color:#64748b;margin-top:6px;">${date}</div>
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
      fittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!bbox || !mapRef.current || fittedRef.current) return;
    fittedRef.current = true;
    mapRef.current.fitBounds(
      [
        [bbox[0], bbox[1]],
        [bbox[2], bbox[3]],
      ],
      { padding: 60, maxZoom: 13, duration: 700 }
    );
  }, [bbox]);

  return <div ref={containerRef} className="h-full w-full" />;
}
