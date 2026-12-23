"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Star } from "lucide-react";
import { LEGEND, rankColor, rankLabel } from "@/lib/local/colors";
import { isSameBusiness, type BusinessRef } from "@/lib/local/match";
import type { GridPointRow } from "@/lib/local/types";

// Rank map: a street map (LocalMap, MapLibre + OpenFreeMap) by default, with
// the plain SVG grid as the keyboard-friendly view and the fallback when the
// map tiles can't load.
// Row 0 is north. Click a point to see the top 20 businesses there. With a
// comparison scan, both grids share the selected point.

const LocalMap = dynamic(() => import("./LocalMap"), {
  ssr: false,
  loading: () => <div className="aspect-square w-full flex-1 animate-pulse rounded-xl border border-ash/60 bg-[#F4F5F2]" />,
});

type Side = { label: string; points: GridPointRow[] };

function Heatmap({
  side,
  size,
  selected,
  onSelect,
}: {
  side: Side;
  size: number;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const cell = 100 / size;
  const r = cell * 0.26;
  return (
    <figure className="min-w-0 flex-1">
      <figcaption className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">{side.label}</figcaption>
      <svg
        viewBox="0 0 100 100"
        className="aspect-square w-full rounded-xl border border-ash/60 bg-[#F4F5F2]"
        role="group"
        aria-label={`${side.label}: grid of ${size} by ${size} search points, north at the top`}
      >
        {Array.from({ length: size - 1 }, (_, i) => (
          <g key={i} stroke="#DDE1DA" strokeWidth={0.2}>
            <line x1={(i + 1) * cell} y1={0} x2={(i + 1) * cell} y2={100} />
            <line x1={0} y1={(i + 1) * cell} x2={100} y2={(i + 1) * cell} />
          </g>
        ))}
        {side.points.map((p) => {
          const key = `${p.row}:${p.col}`;
          const cx = (p.col + 0.5) * cell;
          const cy = (p.row + 0.5) * cell;
          const isCenter = p.row === (size - 1) / 2 && p.col === (size - 1) / 2;
          const active = selected === key;
          return (
            <g
              key={key}
              role="button"
              tabIndex={0}
              aria-label={`Row ${p.row + 1}, column ${p.col + 1}: rank ${rankLabel(p.rank)}`}
              aria-pressed={active}
              onClick={() => onSelect(key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(key);
                }
              }}
              className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-oxford"
            >
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill={p.done ? rankColor(p.rank) : "#D4D8D1"}
                stroke={active ? "#01172F" : isCenter ? "#FFFFFF" : "transparent"}
                strokeWidth={active ? 1 : 0.7}
              />
              <text
                x={cx}
                y={cy}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={r * 0.9}
                fontWeight={600}
                fill="#FFFFFF"
                pointerEvents="none"
              >
                {p.done ? rankLabel(p.rank) : "…"}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function LocalGrid({
  size,
  primary,
  compare,
  business,
}: {
  size: number;
  primary: Side;
  compare?: Side | null;
  business: BusinessRef;
}) {
  const center = `${(size - 1) / 2}:${(size - 1) / 2}`;
  const [selected, setSelected] = useState<string | null>(center);
  const point = primary.points.find((p) => `${p.row}:${p.col}` === selected) ?? null;
  const cmpPoint = compare?.points.find((p) => `${p.row}:${p.col}` === selected) ?? null;
  const [view, setView] = useState<"map" | "grid">("map");
  const [mapFailed, setMapFailed] = useState(false);
  const showMap = view === "map" && !mapFailed;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div role="group" aria-label="View" className="inline-flex rounded-full border border-ash p-0.5 text-sm">
            {(["map", "grid"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-full px-3 py-0.5 ${view === v ? "bg-oxford text-white" : "text-zinc-700 hover:text-oxford"}`}
              >
                {v === "map" ? "Map" : "Grid"}
              </button>
            ))}
          </div>
          {view === "map" && mapFailed && (
            <p className="text-xs text-zinc-500" role="status">
              The street map couldn&apos;t load right now, so this is the grid view.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          {showMap ? (
            <>
              <LocalMap
                points={primary.points}
                size={size}
                selected={selected}
                onSelect={setSelected}
                onFail={() => setMapFailed(true)}
                label={primary.label}
              />
              {compare && (
                <LocalMap
                  points={compare.points}
                  size={size}
                  selected={selected}
                  onSelect={setSelected}
                  onFail={() => setMapFailed(true)}
                  label={compare.label}
                />
              )}
            </>
          ) : (
            <>
              <Heatmap side={primary} size={size} selected={selected} onSelect={setSelected} />
              {compare && <Heatmap side={compare} size={size} selected={selected} onSelect={setSelected} />}
            </>
          )}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600" aria-label="Legend">
          {LEGEND.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-full" style={{ background: l.color }} aria-hidden />
              {l.label}
            </li>
          ))}
          <li className="text-zinc-400">North is up. The white ring marks the center of the grid.</li>
        </ul>
      </div>
      <aside className="rounded-xl border border-ash/60 bg-white p-4" aria-live="polite">
        {point ? (
          <>
            <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Row {point.row + 1}, column {point.col + 1}
            </div>
            <div className="mt-0.5 text-sm text-zinc-600">
              {business.name}:{" "}
              <span className="font-semibold text-oxford">
                {point.done ? (point.rank ? `#${point.rank}` : "not in the top 20") : "waiting for results"}
              </span>
              {cmpPoint && compare && (
                <span className="text-zinc-500">
                  {" "}
                  (was {cmpPoint.rank ? `#${cmpPoint.rank}` : "20+"} on {compare.label})
                </span>
              )}
            </div>
            {point.done && (point.top_results?.length ?? 0) > 0 && (point.top_results?.length ?? 0) < 20 && (
              <p className="mt-2 text-xs text-zinc-500">
                Google Maps listed {point.top_results!.length === 1 ? "only 1 business" : `only ${point.top_results!.length} businesses`} for this search at this point, so the list ends there.
              </p>
            )}
            <ol className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto text-sm">
              {(point.top_results ?? []).map((r) => {
                const me = isSameBusiness(business, r);
                return (
                  <li
                    key={`${r.rank}-${r.title}`}
                    className={`flex items-start gap-2 rounded-md px-2 py-1 ${me ? "bg-fern/10 font-medium text-oxford" : ""}`}
                  >
                    <span className="w-6 shrink-0 text-right tabular-nums text-zinc-400">{r.rank}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{r.title}</span>
                      {(r.rating != null || r.category) && (
                        <span className="flex items-center gap-1 text-xs text-zinc-500">
                          {r.rating != null && (
                            <>
                              <Star className="size-3 fill-current text-[#B8962E]" aria-hidden />
                              {r.rating.toFixed(1)}
                              {r.votes != null && ` (${r.votes})`}
                            </>
                          )}
                          {r.category && <span className="truncate">{r.rating != null ? " · " : ""}{r.category}</span>}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
              {point.done && !point.top_results?.length && <li className="text-zinc-500">No businesses returned here.</li>}
            </ol>
          </>
        ) : (
          <p className="text-sm text-zinc-500">Select a point to see who ranks there.</p>
        )}
      </aside>
    </div>
  );
}
