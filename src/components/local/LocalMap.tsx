"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { rankColor, rankLabel } from "@/lib/local/colors";
import type { GridPointRow } from "@/lib/local/types";

// Street-map version of the grid: MapLibre GL over OpenFreeMap's free
// vector tiles (commercial use allowed, no key; MapLibre adds the required
// OpenMapTiles / OpenStreetMap attribution). Loaded only in the browser, by
// next/dynamic with ssr: false in LocalGrid. If the tiles can't load, onFail
// switches LocalGrid back to the plain grid.

const STYLE = "https://tiles.openfreemap.org/styles/positron";
const FONT = ["Noto Sans Bold"];

type Props = {
  points: GridPointRow[];
  size: number;
  selected: string | null;
  onSelect: (key: string) => void;
  onFail: () => void;
  label: string;
};

function toGeoJSON(points: GridPointRow[], size: number, selected: string | null): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const mid = (size - 1) / 2;
  return {
    type: "FeatureCollection",
    features: points.map((p) => {
      const key = `${p.row}:${p.col}`;
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
        properties: {
          key,
          color: p.done ? rankColor(p.rank) : "#D4D8D1",
          label: p.done ? rankLabel(p.rank) : "…",
          selected: key === selected ? 1 : 0,
          center: p.row === mid && p.col === mid ? 1 : 0,
        },
      };
    }),
  };
}

export default function LocalMap({ points, size, selected, onSelect, onFail, label }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  // Latest values for handlers registered once.
  const latest = useRef({ points, size, selected, onSelect, onFail });
  useEffect(() => {
    latest.current = { points, size, selected, onSelect, onFail };
  });

  useEffect(() => {
    let cancelled = false;
    let m: MlMap | null = null;
    (async () => {
      const ml = (await import("maplibre-gl")).default;
      if (cancelled || !el.current) return;
      const { points: pts } = latest.current;
      const lngs = pts.map((p) => p.lng);
      const lats = pts.map((p) => p.lat);
      m = new ml.Map({
        container: el.current,
        style: STYLE,
        bounds: [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        fitBoundsOptions: { padding: 32 },
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      map.current = m;
      m.touchZoomRotate.disableRotation();
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");

      const failTimer = setTimeout(() => {
        if (!m?.isStyleLoaded()) latest.current.onFail();
      }, 15000);
      m.on("error", (e) => {
        // Tile hiccups are recoverable; only a style that never loads is fatal.
        if (!m?.isStyleLoaded() && /style|Failed to fetch/i.test(String(e.error?.message ?? ""))) {
          clearTimeout(failTimer);
          latest.current.onFail();
        }
      });

      m.on("load", () => {
        clearTimeout(failTimer);
        if (!m) return;
        const { points: p, size: s, selected: sel } = latest.current;
        m.addSource("grid", { type: "geojson", data: toGeoJSON(p, s, sel) });
        const radius = ["interpolate", ["linear"], ["zoom"], 9, 5, 11, 9, 13, 14, 15, 20, 17, 26] as const;
        m.addLayer({
          id: "grid-points",
          type: "circle",
          source: "grid",
          paint: {
            "circle-color": ["get", "color"],
            "circle-radius": radius as unknown as number,
            "circle-opacity": 0.92,
            "circle-stroke-color": ["case", ["==", ["get", "selected"], 1], "#01172F", "#FFFFFF"],
            "circle-stroke-width": ["case", ["==", ["get", "selected"], 1], 3, ["==", ["get", "center"], 1], 2.5, 1],
          },
        });
        m.addLayer({
          id: "grid-labels",
          type: "symbol",
          source: "grid",
          minzoom: 10.5,
          layout: {
            "text-field": ["get", "label"],
            "text-font": FONT,
            "text-size": ["interpolate", ["linear"], ["zoom"], 11, 9, 13, 12, 15, 15, 17, 18],
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: { "text-color": "#FFFFFF" },
        });
        m.on("click", "grid-points", (e) => {
          const key = e.features?.[0]?.properties?.key;
          if (typeof key === "string") latest.current.onSelect(key);
        });
        m.on("mouseenter", "grid-points", () => {
          if (m) m.getCanvas().style.cursor = "pointer";
        });
        m.on("mouseleave", "grid-points", () => {
          if (m) m.getCanvas().style.cursor = "";
        });
        setReady(true);
      });
    })().catch(() => latest.current.onFail());
    return () => {
      cancelled = true;
      m?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("grid") as GeoJSONSource | undefined)?.setData(toGeoJSON(points, size, selected));
  }, [ready, points, size, selected]);

  return (
    <figure className="min-w-0 flex-1">
      <figcaption className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</figcaption>
      <div
        ref={el}
        className="aspect-square w-full overflow-hidden rounded-xl border border-ash/60 bg-[#F4F5F2]"
        role="region"
        aria-label={`${label}: street map of ${size} by ${size} search points. Drag to move, scroll or use the plus and minus buttons to zoom. The Grid view lists the same points for keyboard use.`}
      />
    </figure>
  );
}
