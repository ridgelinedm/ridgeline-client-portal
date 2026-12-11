"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, parseISO } from "date-fns";
import { BRAND } from "@/lib/brand";
import { fmtMetric, type MetricKey } from "@/lib/reporting/data";

export type TrendPoint = {
  date: string; // bucket start, yyyy-MM-dd
  value: number;
  // Same position in the comparison period (aligned by index), if any.
  compare?: number | null;
  compareDate?: string | null;
};

// Current period in Oxford Blue; the comparison period as a dashed Ash line.
export function TrendChart({
  points,
  metric,
  weekly = false,
  height = 260,
}: {
  points: TrendPoint[];
  metric: MetricKey;
  weekly?: boolean;
  height?: number;
}) {
  if (points.length === 0) {
    return (
      <div style={{ height }} className="flex items-center justify-center text-sm text-zinc-500">
        No data for this period.
      </div>
    );
  }
  const hasCompare = points.some((p) => p.compare != null);
  const long = points.length > 0 && points[0].date.slice(0, 4) !== points[points.length - 1].date.slice(0, 4);
  // Round-number ticks for position (lower is better, axis reversed).
  let posTicks: number[] | undefined;
  if (metric === "position") {
    const vals = points.flatMap((p) => [p.value, p.compare ?? 0]).filter((v) => v > 0);
    const lo = Math.floor(Math.min(...vals));
    const hi = Math.ceil(Math.max(...vals));
    const step = [1, 2, 5, 10, 20, 25, 50].find((s) => (hi - lo) / s <= 5) ?? 100;
    const first = Math.max(1, Math.floor(lo / step) * step);
    posTicks = [];
    for (let t = first; t <= Math.ceil(hi / step) * step; t += step) posTicks.push(t);
    if (first === 1 && step > 1 && posTicks[1] !== undefined) posTicks = [1, ...posTicks.slice(1)];
  }
  const tick = (d: string) => format(parseISO(d), long ? "MMM yy" : "MMM d");

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#eef0ec" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={tick}
            tick={{ fontSize: 11, fill: "#67717a" }}
            tickLine={false}
            axisLine={{ stroke: BRAND.ash }}
            minTickGap={32}
          />
          <YAxis
            reversed={metric === "position"}
            tickFormatter={(v: number) => (metric === "position" ? String(v) : fmtMetric(v, metric))}
            tick={{ fontSize: 11, fill: "#67717a" }}
            tickLine={false}
            axisLine={false}
            width={56}
            allowDecimals={metric === "ctr"}
            ticks={posTicks}
            interval={posTicks ? 0 : "preserveEnd"}
            domain={posTicks ? [posTicks[0], posTicks[posTicks.length - 1]] : [0, "auto"]}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as TrendPoint;
              const label = (d: string) =>
                weekly ? `Week of ${format(parseISO(d), "MMM d, yyyy")}` : format(parseISO(d), "EEE, MMM d, yyyy");
              return (
                <div className="rounded-lg border border-ash bg-white px-3 py-2 text-xs shadow-sm">
                  <div className="font-semibold text-oxford">
                    {label(p.date)}: {fmtMetric(p.value, metric)}
                  </div>
                  {p.compare != null && p.compareDate && (
                    <div className="mt-0.5 text-zinc-500">
                      {label(p.compareDate)}: {fmtMetric(p.compare, metric)}
                    </div>
                  )}
                </div>
              );
            }}
          />
          {hasCompare && (
            <Line
              type="monotone"
              dataKey="compare"
              stroke={BRAND.ash}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          )}
          <Line
            type="monotone"
            dataKey="value"
            stroke={BRAND.oxford}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
