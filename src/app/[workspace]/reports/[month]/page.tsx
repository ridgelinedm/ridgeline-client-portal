import { MetricTip } from "@/components/MetricTip";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { endOfMonth, format, isValid, parseISO, subMonths, subYears } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agencyScopedClient } from "@/lib/auth/admin";
import {
  bounds,
  inRange,
  loadBrandSplit,
  loadCoverage,
  loadSiteSeries,
  summarize,
} from "@/lib/reporting/data";
import { buildTrend } from "@/lib/reporting/trend";
import { TrendChart } from "@/components/charts/TrendChart";
import { BrandSplitCard, DataSourceNote, Delta, KpiRow, TipHead, card, niceDate } from "@/components/reporting/Blocks";
import { PrintButton } from "@/components/reporting/PrintButton";

export const dynamic = "force-dynamic";

const ISO = "yyyy-MM-dd";

function parseMonth(m: string): Date | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return null;
  const d = parseISO(`${m}-01`);
  return isValid(d) ? d : null;
}

export async function generateMetadata(props: { params: Promise<{ month: string }> }) {
  const { month } = await props.params;
  const d = parseMonth(month);
  return { title: d ? `${format(d, "MMMM yyyy")} report` : "Monthly report" };
}

type QueryRow = { query: string; clicks: number; impressions: number; avg_position: number; prior_clicks: number };
type PageRow = { page_path: string; clicks: number; impressions: number; avg_position: number; prior_clicks: number };

async function ahrefsAt(supabase: SupabaseClient, workspaceId: string, onOrBefore: string) {
  const { data } = await supabase
    .from("ahrefs_domain_daily")
    .select("date, domain_rating, refdomains")
    .eq("workspace_id", workspaceId)
    .lte("date", onOrBefore)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { date: string; domain_rating: number; refdomains: number } | null;
}

export default async function MonthlyReport(props: { params: Promise<{ workspace: string; month: string }> }) {
  const { workspace: slug, month } = await props.params;
  const monthStart = parseMonth(month);
  if (!monthStart) notFound();

  const supabase = await agencyScopedClient();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, slug, name, logo_url, brand_regex, ahrefs_domain")
    .eq("slug", slug)
    .maybeSingle();
  if (!workspace) notFound();

  const [series, coverage] = await Promise.all([
    loadSiteSeries(supabase, workspace.id),
    loadCoverage(supabase, workspace.id),
  ]);
  const { earliest, latest } = bounds(series);

  const start = format(monthStart, ISO);
  const fullEnd = format(endOfMonth(monthStart), ISO);
  const end = fullEnd < latest ? fullEnd : latest;
  const partial = end < fullEnd;
  const prevStart = format(subMonths(monthStart, 1), ISO);
  const prevEnd = format(endOfMonth(subMonths(monthStart, 1)), ISO);
  const lyStart = format(subYears(monthStart, 1), ISO);
  const lyEnd = format(endOfMonth(subYears(monthStart, 1)), ISO);

  const cur = summarize(inRange(series, start, end));
  const prev = summarize(inRange(series, prevStart, prevEnd));
  const ly = summarize(inRange(series, lyStart, lyEnd));
  const trend = buildTrend(series, start, fullEnd, lyStart, lyEnd, "clicks");

  const [split, queriesRes, pagesRes, ahrefsNow, ahrefsPrev] = await Promise.all([
    loadBrandSplit(supabase, workspace.id, workspace.brand_regex, start, end, cur),
    supabase.rpc("gsc_queries_agg", {
      p_workspace_id: workspace.id, p_start: start, p_end: end, p_prior_start: prevStart, p_prior_end: prevEnd,
      p_search: "", p_sort: "clicks", p_dir: "desc", p_limit: 10, p_offset: 0,
    }),
    supabase.rpc("gsc_pages_agg", {
      p_workspace_id: workspace.id, p_start: start, p_end: end, p_prior_start: prevStart, p_prior_end: prevEnd,
      p_search: "", p_sort: "clicks", p_dir: "desc", p_limit: 10, p_offset: 0,
    }),
    workspace.ahrefs_domain ? ahrefsAt(supabase, workspace.id, fullEnd) : null,
    workspace.ahrefs_domain ? ahrefsAt(supabase, workspace.id, prevEnd) : null,
  ]);
  const queries = (queriesRes.data ?? []) as QueryRow[];
  const pages = (pagesRes.data ?? []) as PageRow[];

  const prevMonth = format(subMonths(monthStart, 1), "yyyy-MM");
  const nextMonth = format(subMonths(monthStart, -1), "yyyy-MM");
  const hasPrev = earliest.slice(0, 7) <= prevMonth;
  const hasNext = latest.slice(0, 7) >= nextMonth;
  const title = format(monthStart, "MMMM yyyy");

  return (
    <main data-report className="mx-auto max-w-5xl px-6 py-10 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3 text-sm">
          <Link href={`/${slug}/reports`} className="text-zinc-500 hover:text-oxford">
            ← All reports
          </Link>
          {hasPrev && (
            <Link href={`/${slug}/reports/${prevMonth}`} className="text-zinc-500 hover:text-oxford">
              ‹ {format(parseISO(`${prevMonth}-01`), "MMM yyyy")}
            </Link>
          )}
          {hasNext && (
            <Link href={`/${slug}/reports/${nextMonth}`} className="text-zinc-500 hover:text-oxford">
              {format(parseISO(`${nextMonth}-01`), "MMM yyyy")} ›
            </Link>
          )}
        </div>
        <PrintButton />
      </div>

      <article className="flex flex-col gap-4">
        <header className="flex items-center justify-between gap-4 rounded-2xl bg-oxford px-6 py-5 text-white [print-color-adjust:exact]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-rust-300">Monthly search report</p>
            <h1 className="mt-1 text-2xl font-semibold">{title}</h1>
            <p className="mt-0.5 text-sm text-ash">
              {workspace.name}
              {partial && ` · month to date, through ${niceDate(end)}`}
            </p>
          </div>
          <div className="flex items-center gap-4">
            {workspace.logo_url && (
              <span className="flex h-12 items-center rounded-lg bg-white px-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={workspace.logo_url} alt={workspace.name} className="max-h-10 max-w-32 object-contain" />
              </span>
            )}
            <Image src="/brand/ridgeline-logo-white.png" alt="Ridgeline Digital Marketing" width={1032} height={166} className="hidden h-auto w-[150px] sm:block" />
          </div>
        </header>

        <KpiRow cur={cur} cmp={prev} cmpLabel="vs. last month" cmp2={ly} cmp2Label="vs. last year" />

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-oxford">Clicks by day</h2>
            <div className="flex items-center gap-4 text-xs text-zinc-500">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-oxford" aria-hidden /> {format(monthStart, "MMM yyyy")}
              </span>
              {ly.days > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-4 border-t-2 border-dashed border-ash" aria-hidden />
                  {format(subYears(monthStart, 1), "MMM yyyy")}
                </span>
              )}
            </div>
          </div>
          <div className="mt-3">
            <TrendChart points={trend.points} metric="clicks" height={200} />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 print:grid-cols-2">
          <TopTable
            title="Top queries"
            rows={queries.map((q) => ({ key: q.query, label: q.query, clicks: Number(q.clicks), impressions: Number(q.impressions), prior: Number(q.prior_clicks) }))}
          />
          <TopTable
            title="Top pages"
            rows={pages.map((p) => ({ key: p.page_path, label: p.page_path, clicks: Number(p.clicks), impressions: Number(p.impressions), prior: Number(p.prior_clicks) }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 print:grid-cols-2">
          {split && <BrandSplitCard split={split} />}
          {ahrefsNow && (
            <section className={card}>
              <h2 className="text-sm font-semibold text-oxford">Authority (Ahrefs)</h2>
              <p className="mt-0.5 text-xs text-zinc-500">As of {niceDate(ahrefsNow.date)}</p>
              <dl className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-zinc-500"><MetricTip term="domainRating">Domain Rating</MetricTip></dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{Number(ahrefsNow.domain_rating).toFixed(0)}</dd>
                  {ahrefsPrev && ahrefsPrev.date !== ahrefsNow.date && (
                    <dd className="text-xs text-zinc-500">
                      {Number(ahrefsPrev.domain_rating).toFixed(0)} at the end of last month
                    </dd>
                  )}
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-zinc-500"><MetricTip term="refdomains">Referring domains</MetricTip></dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{Number(ahrefsNow.refdomains).toLocaleString()}</dd>
                  {ahrefsPrev && ahrefsPrev.date !== ahrefsNow.date && (
                    <dd className="text-xs text-zinc-500">
                      {Number(ahrefsPrev.refdomains).toLocaleString()} at the end of last month
                    </dd>
                  )}
                </div>
              </dl>
            </section>
          )}
        </div>

        <DataSourceNote coverage={coverage} earliest={earliest} />
        <p className="hidden text-xs text-zinc-500 print:block">
          Prepared by Ridgeline Digital Marketing · hub.ridgelinedigitalmarketing.com
        </p>
      </article>
    </main>
  );
}

function TopTable({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; label: string; clicks: number; impressions: number; prior: number }[];
}) {
  return (
    <section className={card}>
      <h2 className="text-sm font-semibold text-oxford">{title}</h2>
      <p className="mt-0.5 text-xs text-zinc-500">By clicks, with the change from last month</p>
      <table className="mt-3 w-full table-fixed text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="pb-2 font-medium">{title.replace("Top ", "")}</th>
            <th className="w-20 pb-2 text-right font-medium"><TipHead term="clicks">Clicks</TipHead></th>
            <th className="w-20 pb-2 text-right font-medium"><TipHead term="impressions">Impr.</TipHead></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="truncate py-1.5 pr-2" title={r.label}>
                {r.label}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                <div>{r.clicks.toLocaleString()}</div>
                <Delta cur={r.clicks} prev={r.prior} metric="clicks" />
              </td>
              <td className="py-1.5 text-right tabular-nums">{r.impressions.toLocaleString()}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="py-4 text-center text-zinc-500">
                No data for this month.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
