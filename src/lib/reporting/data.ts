import { format } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";

// Search Console site-level data for the reporting views. Reads the
// gsc_site_daily RPC, which already switches from API data to the BigQuery
// bulk export at the workspace's first BigQuery date.

export type DailyRow = {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  avg_position: number;
  source: "api" | "bigquery";
};

export type Totals = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  days: number;
};

export type MonthRow = Totals & {
  month: string; // yyyy-MM
  partial: boolean;
};

export type Coverage = { first: string; last: string } | null;

export type BrandSplit = {
  branded: { clicks: number; impressions: number; queries: number };
  nonbranded: { clicks: number; impressions: number; queries: number };
  // Site total minus named queries: anonymized queries Google withholds.
  unclassified: { clicks: number; impressions: number };
};

const EPOCH = "2000-01-01";

// Every stored day for the workspace (a few hundred rows per year).
export async function loadSiteSeries(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<DailyRow[]> {
  const { data, error } = await supabase.rpc("gsc_site_daily", {
    p_workspace_id: workspaceId,
    p_start: EPOCH,
    p_end: format(new Date(), "yyyy-MM-dd"),
  });
  if (error) throw new Error(`gsc_site_daily: ${error.message}`);
  return ((data ?? []) as DailyRow[]).map((r) => ({
    ...r,
    clicks: Number(r.clicks),
    impressions: Number(r.impressions),
    ctr: Number(r.ctr),
    avg_position: Number(r.avg_position),
  }));
}

// Newest and oldest dates with data (falls back to today if there's none).
export function bounds(series: DailyRow[]): { earliest: string; latest: string } {
  const today = format(new Date(), "yyyy-MM-dd");
  if (series.length === 0) return { earliest: today, latest: today };
  return { earliest: series[0].date, latest: series[series.length - 1].date };
}

export function inRange(series: DailyRow[], start: string, end: string): DailyRow[] {
  return series.filter((r) => r.date >= start && r.date <= end);
}

export function summarize(rows: DailyRow[]): Totals {
  let clicks = 0;
  let impressions = 0;
  let posWeighted = 0;
  for (const r of rows) {
    clicks += r.clicks;
    impressions += r.impressions;
    posWeighted += r.avg_position * r.impressions;
  }
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    position: impressions > 0 ? posWeighted / impressions : 0,
    days: rows.length,
  };
}

function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

// Calendar-month rollup, newest first. A month is partial when fewer days are
// stored than the month has (the current month, or the first stored month).
export function monthly(rows: DailyRow[]): MonthRow[] {
  const groups = new Map<string, DailyRow[]>();
  for (const r of rows) {
    const k = r.date.slice(0, 7);
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  return [...groups.entries()]
    .map(([month, g]) => ({
      month,
      ...summarize(g),
      partial: g.length < daysInMonth(month),
    }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

export async function loadCoverage(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<Coverage> {
  const { data } = await supabase
    .from("gsc_bq_coverage")
    .select("first_date, last_date")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data ? { first: data.first_date, last: data.last_date } : null;
}

export async function loadBrandSplit(
  supabase: SupabaseClient,
  workspaceId: string,
  regex: string | null,
  start: string,
  end: string,
  siteTotals: Totals,
): Promise<BrandSplit | null> {
  if (!regex) return null;
  const { data, error } = await supabase.rpc("gsc_brand_split", {
    p_workspace_id: workspaceId,
    p_start: start,
    p_end: end,
    p_regex: regex,
  });
  if (error || !data?.[0]) return null;
  const d = data[0] as Record<string, number>;
  const b = {
    clicks: Number(d.branded_clicks),
    impressions: Number(d.branded_impressions),
    queries: Number(d.branded_queries),
  };
  const n = {
    clicks: Number(d.nonbranded_clicks),
    impressions: Number(d.nonbranded_impressions),
    queries: Number(d.nonbranded_queries),
  };
  return {
    branded: b,
    nonbranded: n,
    unclassified: {
      clicks: Math.max(0, siteTotals.clicks - b.clicks - n.clicks),
      impressions: Math.max(0, siteTotals.impressions - b.impressions - n.impressions),
    },
  };
}

export const METRICS = [
  { key: "clicks", label: "Clicks" },
  { key: "impressions", label: "Impressions" },
  { key: "ctr", label: "CTR" },
  { key: "position", label: "Avg position" },
] as const;
export type MetricKey = (typeof METRICS)[number]["key"];

export function metricValue(t: Pick<Totals, "clicks" | "impressions" | "ctr" | "position">, m: MetricKey) {
  return m === "clicks" ? t.clicks : m === "impressions" ? t.impressions : m === "ctr" ? t.ctr : t.position;
}

export function fmtMetric(v: number, m: MetricKey): string {
  if (m === "ctr") return `${(v * 100).toFixed(2)}%`;
  if (m === "position") return v ? v.toFixed(1) : "–";
  return Math.round(v).toLocaleString();
}
