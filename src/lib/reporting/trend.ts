import { addDays, differenceInDays, format, parseISO } from "date-fns";
import type { TrendPoint } from "@/components/charts/TrendChart";
import { metricValue, summarize, type DailyRow, type MetricKey } from "./data";

// Ranges longer than this are charted by week so the line stays readable.
const WEEKLY_AFTER_DAYS = 180;

function bucketize(rows: DailyRow[], start: string, end: string, size: number) {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const total = differenceInDays(parseISO(end), parseISO(start)) + 1;
  const buckets: { date: string; rows: DailyRow[] }[] = [];
  for (let i = 0; i < total; i += size) {
    const bStart = addDays(parseISO(start), i);
    const items: DailyRow[] = [];
    for (let j = 0; j < size && i + j < total; j++) {
      const r = byDate.get(format(addDays(bStart, j), "yyyy-MM-dd"));
      if (r) items.push(r);
    }
    buckets.push({ date: format(bStart, "yyyy-MM-dd"), rows: items });
  }
  return buckets;
}

// Chart points for the current range, with the comparison range aligned by
// position (day 1 against day 1). Days with no stored data chart as 0 for
// counts and are skipped (null) for CTR and position.
export function buildTrend(
  series: DailyRow[],
  start: string,
  end: string,
  cmpStart: string | null,
  cmpEnd: string | null,
  metric: MetricKey,
): { points: TrendPoint[]; weekly: boolean } {
  const days = differenceInDays(parseISO(end), parseISO(start)) + 1;
  const weekly = days > WEEKLY_AFTER_DAYS;
  const size = weekly ? 7 : 1;
  const value = (rows: DailyRow[]) => {
    if (rows.length === 0) return metric === "clicks" || metric === "impressions" ? 0 : null;
    return metricValue(summarize(rows), metric);
  };

  const cur = bucketize(series, start, end, size);
  const cmp = cmpStart && cmpEnd ? bucketize(series, cmpStart, cmpEnd, size) : [];
  const hasCmpData = cmpStart && cmpEnd && series.some((r) => r.date >= cmpStart && r.date <= cmpEnd);

  const points = cur.map((b, i) => ({
    date: b.date,
    value: value(b.rows) ?? 0,
    compare: hasCmpData && cmp[i] ? value(cmp[i].rows) : null,
    compareDate: hasCmpData && cmp[i] ? cmp[i].date : null,
  }));
  return { points, weekly };
}
