import { MetricTip } from "@/components/MetricTip";
import type { GlossaryKey } from "@/lib/glossary";
import { notFound } from "next/navigation";
import Link from "next/link";
import { agencyScopedClient } from "@/lib/auth/admin";
import { delta, fmtPct } from "@/lib/format";
import { parsePageSort, type PageSortKey, type SortDir } from "@/lib/explore";
import { compareLabel, makeQs, rangeQuery, resolveRange, NO_PRIOR } from "@/lib/reporting/range";
import { bounds, loadSiteSeries } from "@/lib/reporting/data";
import { RangeControls } from "@/components/reporting/RangeControls";
import { niceDate } from "@/components/reporting/Blocks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pages" };

type Params = Record<string, string | undefined>;

const PAGE_SIZE = 100;

type Row = {
  page_path: string;
  clicks: number;
  impressions: number;
  ctr: number;
  avg_position: number;
  sessions: number;
  total_users: number;
  engaged_sessions: number;
  conversions: number;
  engagement_rate: number;
  prior_clicks: number;
  prior_impressions: number;
  prior_ctr: number;
  prior_avg_position: number;
  prior_sessions: number;
  prior_engaged_sessions: number;
  prior_conversions: number;
  prior_engagement_rate: number;
  total_count: number;
};

function fmtRate(n: number) {
  return `${(n * 100).toFixed(2)}%`;
}
function fmtPos(n: number) {
  return n.toFixed(1);
}

export default async function PagesExplorer(props: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Params>;
}) {
  const { workspace: slug } = await props.params;
  const sp = await props.searchParams;

  const supabase = await agencyScopedClient();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!workspace) notFound();

  const { earliest, latest } = bounds(await loadSiteSeries(supabase, workspace.id));
  const range = resolveRange(sp, latest, earliest);
  const { start, end } = range;
  const priorStart = range.cmpStart ?? NO_PRIOR;
  const priorEnd = range.cmpEnd ?? NO_PRIOR;
  const showDeltas = range.compare !== "none";

  const search = sp.search?.trim() ?? "";
  const { key: sortKey, dir: sortDir } = parsePageSort(sp.sort);
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;

  const { data: rpcData } = await supabase.rpc("gsc_pages_agg", {
    p_workspace_id: workspace.id,
    p_start: start,
    p_end: end,
    p_prior_start: priorStart,
    p_prior_end: priorEnd,
    p_search: search,
    p_sort: sortKey,
    p_dir: sortDir,
    p_limit: PAGE_SIZE,
    p_offset: offset,
  });
  const rows = (rpcData ?? []) as Row[];
  const total = Number(rows[0]?.total_count ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstRow = total === 0 ? 0 : offset + 1;
  const lastRow = Math.min(offset + rows.length, total);

  const keep: Params = { search: search || undefined };
  const baseParams: Params = { ...rangeQuery(range), ...keep };
  const exportQs = makeQs({ ...baseParams, sort: `${sortKey}_${sortDir}` });

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <header className="flex items-baseline justify-between">
        <div>
          <Link
            href={`/${slug}`}
            className="text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
          >
            ← {workspace.name}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Pages</h1>
          <p className="text-sm text-zinc-500">
            {niceDate(start)} to {niceDate(end)}
            {showDeltas && range.cmpStart && range.cmpEnd && (
              <> · {compareLabel(range)} ({niceDate(range.cmpStart)} to {niceDate(range.cmpEnd)})</>
            )}
          </p>
        </div>
        <a
          href={`/api/${slug}/export/pages?${exportQs}`}
          className="rounded border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          Download CSV
        </a>
      </header>

      <div className="mt-6 flex flex-col gap-3">
        <RangeControls basePath={`/${slug}/explore/pages`} range={range} keep={keep} />
        <form className="flex flex-wrap items-center gap-2">
          {Object.entries(rangeQuery(range)).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <input type="hidden" name="sort" value={`${sortKey}_${sortDir}`} />
          <input
            type="search"
            name="search"
            defaultValue={search}
            placeholder="Filter pages"
            aria-label="Filter pages"
            className="w-56 rounded-lg border border-ash bg-white px-3 py-1.5 text-sm"
          />
          <button type="submit" className="rounded-lg border border-ash bg-white px-3 py-1.5 text-sm hover:border-oxford">
            Apply
          </button>
        </form>
      </div>

      <div className="mt-4 flex items-center justify-between text-xs text-zinc-500">
        <span>
          {total.toLocaleString()} pages
          {total > 0 ? ` · showing ${firstRow.toLocaleString()}–${lastRow.toLocaleString()}` : ""}
        </span>
        <Pager slug={slug} params={baseParams} sort={`${sortKey}_${sortDir}`} page={page} totalPages={totalPages} />
      </div>

      <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
        <table className="min-w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
            <tr>
              <SortHeader label="Page" col="page_path" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} />
              <SortHeader tip="clicks" label="Clicks" col="clicks" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
              <SortHeader tip="impressions" label="Impr." col="impressions" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
              <SortHeader tip="ctr" label="CTR" col="ctr" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
              <SortHeader tip="position" label="Avg pos" col="avg_position" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
              <SortHeader tip="sessions" label="Sessions" col="sessions" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
              <SortHeader tip="engagement" label="Engagement" col="engagement_rate" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
              <SortHeader tip="conversions" label="Conv." col="conversions" slug={slug} params={baseParams} sortKey={sortKey} sortDir={sortDir} align="right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {rows.map((r) => (
              <tr key={r.page_path}>
                <td className="max-w-md truncate px-3 py-2" title={r.page_path}>
                  {r.page_path}
                </td>
                <Cell value={r.clicks.toLocaleString()} delta={showDeltas ? delta(r.clicks, r.prior_clicks) : undefined} />
                <Cell value={r.impressions.toLocaleString()} delta={showDeltas ? delta(r.impressions, r.prior_impressions) : undefined} />
                <Cell value={fmtRate(r.ctr)} delta={showDeltas ? delta(r.ctr, r.prior_ctr) : undefined} />
                <Cell value={fmtPos(r.avg_position)} delta={showDeltas && r.prior_avg_position ? delta(r.avg_position, r.prior_avg_position) : undefined} invert />
                <Cell value={r.sessions.toLocaleString()} delta={showDeltas ? delta(r.sessions, r.prior_sessions) : undefined} />
                <Cell value={fmtRate(r.engagement_rate)} delta={showDeltas ? delta(r.engagement_rate, r.prior_engagement_rate) : undefined} />
                <Cell value={r.conversions.toLocaleString()} delta={showDeltas ? delta(r.conversions, r.prior_conversions) : undefined} />
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-sm text-zinc-500">
                  No pages for this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex justify-end">
        <Pager slug={slug} params={baseParams} sort={`${sortKey}_${sortDir}`} page={page} totalPages={totalPages} />
      </div>
    </main>
  );
}

function Pager({
  slug,
  params,
  sort,
  page,
  totalPages,
}: {
  slug: string;
  params: Params;
  sort: string;
  page: number;
  totalPages: number;
}) {
  const href = (p: number) =>
    `/${slug}/explore/pages?${makeQs({ ...params, sort, page: String(p) })}`;
  const btn =
    "rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";
  const disabled = "pointer-events-none opacity-40";
  return (
    <span className="flex items-center gap-2">
      <span>
        Page {page} of {totalPages}
      </span>
      <Link
        href={href(Math.max(1, page - 1))}
        className={`${btn} ${page <= 1 ? disabled : ""}`}
        aria-disabled={page <= 1 || undefined}
        tabIndex={page <= 1 ? -1 : undefined}
      >
        ← Prev
      </Link>
      <Link
        href={href(Math.min(totalPages, page + 1))}
        className={`${btn} ${page >= totalPages ? disabled : ""}`}
        aria-disabled={page >= totalPages || undefined}
        tabIndex={page >= totalPages ? -1 : undefined}
      >
        Next →
      </Link>
    </span>
  );
}

function SortHeader({
  label,
  tip,
  col,
  slug,
  params,
  sortKey,
  sortDir,
  align = "left",
}: {
  label: string;
  tip?: GlossaryKey;
  col: PageSortKey;
  slug: string;
  params: Params;
  sortKey: PageSortKey;
  sortDir: SortDir;
  align?: "left" | "right";
}) {
  const isActive = sortKey === col;
  const nextDir: SortDir = isActive && sortDir === "desc" ? "asc" : "desc";
  const qs = makeQs({ ...params, sort: `${col}_${nextDir}` });
  const arrow = isActive ? (sortDir === "desc" ? "↓" : "↑") : "";
  return (
    <th className={`px-3 py-2 font-medium ${align === "right" ? "text-right" : ""}`}>
      <span className={`inline-flex items-center gap-1 ${align === "right" ? "justify-end" : ""}`}>
        <Link
          href={`/${slug}/explore/pages?${qs}`}
          className="hover:text-zinc-700 dark:hover:text-zinc-300"
        >
          {label} {arrow}
          </Link>
        {tip && <MetricTip term={tip} name={label} />}
      </span>
    </th>
  );
}

function Cell({
  value,
  delta: d,
  invert = false,
}: {
  value: string;
  delta?: number;
  invert?: boolean;
}) {
  const goodWhenPositive = !invert;
  const isGood = d !== undefined && (goodWhenPositive ? d > 0 : d < 0);
  const isBad = d !== undefined && (goodWhenPositive ? d < 0 : d > 0);
  return (
    <td className="px-3 py-2 text-right tabular-nums">
      <div>{value}</div>
      {d !== undefined && d !== 0 && (
        <div
          className={`text-xs ${
            isGood ? "text-emerald-600" : isBad ? "text-red-600" : "text-zinc-500"
          }`}
        >
          {fmtPct(d)}
        </div>
      )}
    </td>
  );
}
