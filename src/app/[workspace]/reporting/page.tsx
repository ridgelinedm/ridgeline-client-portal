import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO, subYears } from "date-fns";
import { agencyScopedClient, isAgencyAdmin } from "@/lib/auth/admin";
import { compareLabel, makeQs, rangeQuery, resolveRange } from "@/lib/reporting/range";
import {
  bounds,
  fmtMetric,
  inRange,
  loadBrandSplit,
  loadCoverage,
  loadSiteSeries,
  METRICS,
  monthly,
  summarize,
  type MetricKey,
} from "@/lib/reporting/data";
import { buildTrend } from "@/lib/reporting/trend";
import { TrendChart } from "@/components/charts/TrendChart";
import { RangeControls } from "@/components/reporting/RangeControls";
import { BrandSplitCard, DataSourceNote, Delta, KpiRow, TipHead, card, niceDate } from "@/components/reporting/Blocks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reporting" };

export default async function ReportingPage(props: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { workspace: slug } = await props.params;
  const sp = await props.searchParams;
  const supabase = await agencyScopedClient();
  const isAdmin = await isAgencyAdmin();

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, slug, name, brand_regex")
    .eq("slug", slug)
    .maybeSingle();
  if (!workspace) notFound();

  const [series, coverage] = await Promise.all([
    loadSiteSeries(supabase, workspace.id),
    loadCoverage(supabase, workspace.id),
  ]);
  const { earliest, latest } = bounds(series);
  const range = resolveRange(sp, latest, earliest);
  const metric: MetricKey = METRICS.some((m) => m.key === sp.metric) ? (sp.metric as MetricKey) : "clicks";

  const curRows = inRange(series, range.start, range.end);
  const cur = summarize(curRows);
  const cmp = range.cmpStart && range.cmpEnd ? summarize(inRange(series, range.cmpStart, range.cmpEnd)) : null;
  const trend = buildTrend(series, range.start, range.end, range.cmpStart, range.cmpEnd, metric);
  const split = await loadBrandSplit(supabase, workspace.id, workspace.brand_regex, range.start, range.end, cur);

  // Monthly table: months in range, each with its same month a year earlier.
  const allMonths = new Map(monthly(series).map((m) => [m.month, m]));
  const months = monthly(curRows);

  const base = `/${slug}/reporting`;
  const rq = rangeQuery(range);
  const metricParam = metric === "clicks" ? undefined : metric;
  const cmpText = compareLabel(range);
  const queriesHref = (brand: "branded" | "nonbranded") =>
    `/${slug}/explore/queries?${makeQs({ ...rq, brand })}`;

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <header className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Search performance</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {niceDate(range.start)} to {niceDate(range.end)}
            {cmp && range.cmpStart && range.cmpEnd && (
              <>
                {" "}
                · {cmpText} ({niceDate(range.cmpStart)} to {niceDate(range.cmpEnd)})
              </>
            )}
          </p>
        </div>
        <RangeControls basePath={base} range={range} keep={{ metric: metricParam }} />
      </header>

      <div className="mt-6">
        <KpiRow
          cur={cur}
          cmp={range.compare === "none" ? undefined : cmp}
          cmpLabel={range.compare === "yoy" ? "YoY" : "vs. prev."}
          selected={metric}
          metricHref={(m) => `${base}?${makeQs({ ...rq, metric: m === "clicks" ? undefined : m })}`}
        />
      </div>

      <section className={`${card} mt-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-oxford">
            {METRICS.find((m) => m.key === metric)?.label} {trend.weekly ? "by week" : "by day"}
          </h2>
          {trend.points.some((p) => p.compare != null) && (
            <div className="flex items-center gap-4 text-xs text-zinc-500">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-oxford" aria-hidden /> This period
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-dashed border-ash" aria-hidden />
                {range.compare === "yoy" ? "Last year" : "Previous period"}
              </span>
            </div>
          )}
        </div>
        <div className="mt-3">
          <TrendChart points={trend.points} metric={metric} weekly={trend.weekly} />
        </div>
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <section className={`${card} lg:col-span-3`}>
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-oxford">Monthly summary</h2>
            <Link href={`/${slug}/reports`} className="text-xs font-medium text-rust hover:underline">
              Monthly reports
            </Link>
          </div>
          <div className="mt-3 max-h-[28rem] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="pb-2 font-medium">Month</th>
                  <th className="pb-2 text-right font-medium"><TipHead term="clicks">Clicks</TipHead></th>
                  <th className="pb-2 text-right font-medium"><TipHead term="impressions">Impressions</TipHead></th>
                  <th className="pb-2 text-right font-medium"><TipHead term="ctr">CTR</TipHead></th>
                  <th className="pb-2 text-right font-medium"><TipHead term="position">Position</TipHead></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {months.map((m) => {
                  const ly = allMonths.get(format(subYears(parseISO(`${m.month}-01`), 1), "yyyy-MM"));
                  return (
                    <tr key={m.month}>
                      <td className="py-2">
                        <Link href={`/${slug}/reports/${m.month}`} className="hover:text-rust hover:underline">
                          {format(parseISO(`${m.month}-01`), "MMM yyyy")}
                        </Link>
                        {m.partial && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-zinc-500">partial</span>}
                      </td>
                      {(["clicks", "impressions", "ctr", "position"] as const).map((k) => (
                        <td key={k} className="py-2 text-right tabular-nums">
                          <div>{fmtMetric(k === "position" ? m.position : m[k], k)}</div>
                          {ly && !ly.partial && !m.partial && (
                            <Delta cur={k === "position" ? m.position : m[k]} prev={k === "position" ? ly.position : ly[k]} metric={k} label="YoY" />
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {months.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-zinc-500">
                      No data for this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Year-over-year changes show for full months that have a full month a year earlier.</p>
        </section>

        <div className="lg:col-span-2">
          {split ? (
            <BrandSplitCard split={split} queriesHref={queriesHref} />
          ) : (
            <div className={card}>
              <h2 className="text-sm font-semibold text-oxford">Branded and non-branded search</h2>
              <p className="mt-2 text-sm text-zinc-500">
                {isAdmin ? (
                  <>
                    Add a brand pattern in{" "}
                    <Link href={`/admin/${slug}/settings`} className="text-rust hover:underline">
                      client settings
                    </Link>{" "}
                    to split branded and non-branded queries.
                  </>
                ) : (
                  "The branded split isn’t set up for this account yet."
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6">
        <DataSourceNote coverage={coverage} earliest={earliest} />
      </div>
    </main>
  );
}
