"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format, parseISO } from "date-fns";
import { BRAND } from "@/lib/brand";

export type LocalTrendPoint = { date: string; atrp: number | null; solv: number | null };

// ATRP (lower is better, so the axis is reversed) and SoLV across scans.
export function LocalTrend({ points, height = 240 }: { points: LocalTrendPoint[]; height?: number }) {
  if (points.length < 2) {
    return (
      <div style={{ height }} className="flex items-center justify-center text-sm text-zinc-500">
        The trend appears after the second scan.
      </div>
    );
  }
  const data = points.map((p) => ({ ...p, solvPct: p.solv != null ? Math.round(p.solv * 100) : null }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="#E6E9E4" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(d) => format(parseISO(d), "MMM d")}
          tick={{ fontSize: 11, fill: "#5B6470" }}
          tickLine={false}
          axisLine={false}
          minTickGap={24}
        />
        <YAxis
          yAxisId="atrp"
          reversed
          domain={[1, 21]}
          allowDecimals={false}
          tick={{ fontSize: 11, fill: "#5B6470" }}
          tickLine={false}
          axisLine={false}
          width={36}
        />
        <YAxis
          yAxisId="solv"
          orientation="right"
          domain={[0, 100]}
          tickFormatter={(v) => `${v}%`}
          tick={{ fontSize: 11, fill: "#5B6470" }}
          tickLine={false}
          axisLine={false}
          width={40}
        />
        <Tooltip
          labelFormatter={(d) => format(parseISO(String(d)), "MMM d, yyyy")}
          formatter={(v, name) => (name === "SoLV" ? [`${v}%`, name] : [Number(v).toFixed(2), name])}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line yAxisId="atrp" type="monotone" dataKey="atrp" name="ATRP" stroke={BRAND.oxford} strokeWidth={2} dot={{ r: 2 }} />
        <Line yAxisId="solv" type="monotone" dataKey="solvPct" name="SoLV" stroke={BRAND.fern} strokeWidth={2} dot={{ r: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
