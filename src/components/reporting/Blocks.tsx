import Link from "next/link";
import { Database } from "lucide-react";
import { MetricTip } from "@/components/MetricTip";
import type { GlossaryKey } from "@/lib/glossary";
import { format, parseISO, subDays } from "date-fns";
import { delta, fmtPct } from "@/lib/format";
import {
  fmtMetric,
  METRICS,
  metricValue,
  type BrandSplit,
  type Coverage,
  type MetricKey,
  type Totals,
} from "@/lib/reporting/data";

export const card = "rounded-2xl border border-ash/60 bg-white p-5 print:break-inside-avoid";

export function niceDate(d: string) {
  return format(parseISO(d), "MMM d, yyyy");
}

// Change against a comparison value, Fern for better and Rust for worse.
// Position is inverted (lower is better).
export function Delta({
  cur,
  prev,
  metric,
  label,
}: {
  cur: number;
  prev: number | null | undefined;
  metric: MetricKey;
  label?: string;
}) {
  if (prev == null || (prev === 0 && cur === 0)) {
    return <span className="text-xs text-zinc-500">{label ? `– ${label}` : "–"}</span>;
  }
  let text: string;
  let good: boolean;
  if (metric === "position") {
    const diff = cur - prev;
    good = diff < 0;
    text = `${diff > 0 ? "+" : ""}${diff.toFixed(1)}`;
    if (Math.abs(diff) < 0.05) return <span className="text-xs text-zinc-500">No change {label}</span>;
  } else if (metric === "ctr") {
    const pts = (cur - prev) * 100;
    good = pts > 0;
    text = `${pts > 0 ? "+" : ""}${pts.toFixed(2)} pts`;
    if (Math.abs(pts) < 0.005) return <span className="text-xs text-zinc-500">No change {label}</span>;
  } else {
    const d = delta(cur, prev);
    if (d === 0) return <span className="text-xs text-zinc-500">No change {label}</span>;
    good = d > 0;
    text = prev === 0 ? "New" : fmtPct(d);
  }
  return (
    <span className={`text-xs font-medium ${good ? "text-fern" : "text-rust"}`}>
      {text}
      {label && <span className="font-normal text-zinc-500"> {label}</span>}
    </span>
  );
}

// Four KPI cards. Each card's metric links to that metric's chart when
// `metricHref` is given; the selected one gets an Oxford top border.
export function KpiRow({
  cur,
  cmp,
  cmpLabel,
  cmp2,
  cmp2Label,
  selected,
  metricHref,
}: {
  cur: Totals;
  cmp?: Totals | null;
  cmpLabel?: string;
  cmp2?: Totals | null;
  cmp2Label?: string;
  selected?: MetricKey;
  metricHref?: (m: MetricKey) => string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {METRICS.map((m) => {
        const body = (
          <>
            <div className="relative z-10 w-fit text-xs font-medium uppercase tracking-wide text-zinc-500">
              <MetricTip term={m.key}>{m.label}</MetricTip>
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-oxford">
              {fmtMetric(metricValue(cur, m.key), m.key)}
            </div>
            <div className="mt-1 flex flex-col gap-0.5">
              {cmp !== undefined && (
                <Delta
                  cur={metricValue(cur, m.key)}
                  prev={cmp && cmp.days > 0 ? metricValue(cmp, m.key) : null}
                  metric={m.key}
                  label={cmpLabel}
                />
              )}
              {cmp2 !== undefined && (
                <Delta
                  cur={metricValue(cur, m.key)}
                  prev={cmp2 && cmp2.days > 0 ? metricValue(cmp2, m.key) : null}
                  metric={m.key}
                  label={cmp2Label}
                />
              )}
            </div>
          </>
        );
        const cls = `${card} block ${selected === m.key ? "border-t-4 border-t-oxford" : ""}`;
        // The whole card is clickable through a stretched link, so the
        // tooltip button isn't nested inside the link.
        return metricHref ? (
          <div key={m.key} className={`${cls} relative transition-colors hover:border-oxford/40`}>
            <Link
              href={metricHref(m.key)}
              aria-label={`Show the ${m.label} chart`}
              className="absolute inset-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-rust"
            />
            {body}
          </div>
        ) : (
          <div key={m.key} className={cls}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function DataSourceNote({ coverage, earliest }: { coverage: Coverage; earliest: string }) {
  return (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-zinc-500">
      <Database className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
      <span>
        {coverage ? (
          <>
            Search Console API data from {niceDate(earliest)} through{" "}
            {niceDate(format(subDays(parseISO(coverage.first), 1), "yyyy-MM-dd"))}, and the BigQuery bulk export from{" "}
            {niceDate(coverage.first)} onward. The export counts clicks on anonymized queries and has no row limits.
          </>
        ) : (
          <>
            Search Console API data, stored daily since {niceDate(earliest)}. Search Console runs about two to three days
            behind.
          </>
        )}
      </span>
    </p>
  );
}

function Bar({ parts }: { parts: { value: number; cls: string; label: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total === 0) return <div className="h-2.5 rounded-full bg-ash-100" />;
  return (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-ash-100" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
      {parts.map((p) => (p.value > 0 ? <div key={p.label} className={p.cls} style={{ width: `${(p.value / total) * 100}%` }} /> : null))}
    </div>
  );
}

export function BrandSplitCard({
  split,
  queriesHref,
}: {
  split: BrandSplit;
  queriesHref?: (brand: "branded" | "nonbranded") => string;
}) {
  const rows = [
    { key: "branded" as const, label: "Branded", cls: "bg-oxford", ...split.branded },
    { key: "nonbranded" as const, label: "Non-branded", cls: "bg-fern", ...split.nonbranded },
  ];
  const un = split.unclassified;
  return (
    <div className={card}>
      <h2 className="text-sm font-semibold text-oxford">Branded and non-branded search</h2>
      <p className="mt-0.5 text-xs text-zinc-500">Share of clicks by query type</p>
      <div className="mt-4">
        <Bar
          parts={[
            ...rows.map((r) => ({ value: r.clicks, cls: r.cls, label: r.label })),
            { value: un.clicks, cls: "bg-ash", label: "Anonymized" },
          ]}
        />
      </div>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="pb-2 font-medium">Type</th>
            <th className="pb-2 text-right font-medium"><TipHead term="clicks">Clicks</TipHead></th>
            <th className="pb-2 text-right font-medium"><TipHead term="impressions">Impressions</TipHead></th>
            <th className="pb-2 text-right font-medium"><TipHead term="queries">Queries</TipHead></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="py-2">
                <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${r.cls}`} aria-hidden />
                {queriesHref ? (
                  <Link href={queriesHref(r.key)} className="hover:text-rust hover:underline">
                    {r.label}
                  </Link>
                ) : (
                  r.label
                )}
                <MetricTip term={r.key} name={r.label} className="ml-1 align-middle" />
              </td>
              <td className="py-2 text-right tabular-nums">{r.clicks.toLocaleString()}</td>
              <td className="py-2 text-right tabular-nums">{r.impressions.toLocaleString()}</td>
              <td className="py-2 text-right tabular-nums">{r.queries.toLocaleString()}</td>
            </tr>
          ))}
          <tr>
            <td className="py-2 text-zinc-500">
              <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-ash" aria-hidden />
              <MetricTip term="anonymized">Anonymized</MetricTip>
            </td>
            <td className="py-2 text-right tabular-nums text-zinc-500">{un.clicks.toLocaleString()}</td>
            <td className="py-2 text-right tabular-nums text-zinc-500">{un.impressions.toLocaleString()}</td>
            <td className="py-2 text-right text-zinc-500">–</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-3 text-xs text-zinc-500">
        Anonymized covers searches Google doesn’t share the query text for, so they can’t be sorted into either group.
      </p>
    </div>
  );
}

// A table header label with its tooltip.
export function TipHead({ term, children }: { term: GlossaryKey; children: string }) {
  return (
    <MetricTip term={term}>
      {children}
    </MetricTip>
  );
}
