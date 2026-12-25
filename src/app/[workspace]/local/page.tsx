import { MetricTip } from "@/components/MetricTip";
import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO } from "date-fns";
import { MapPin } from "lucide-react";
import { agencyScopedClient, isAgencyAdmin } from "@/lib/auth/admin";
import { loadLocalView } from "@/lib/local/data";
import { spacingMiles } from "@/lib/local/geo";
import type { GridScan } from "@/lib/local/types";
import { TipHead, card } from "@/components/reporting/Blocks";
import { LocalGrid } from "@/components/local/LocalGrid";
import { LocalTrend } from "@/components/local/LocalTrend";
import { ParamSelect } from "@/components/local/ParamSelect";

export const dynamic = "force-dynamic";
export const metadata = { title: "Local" };

const scanDate = (s: GridScan) => format(parseISO(s.completed_at ?? s.started_at), "MMM d, yyyy");
const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);
const rank = (v: number | null) => (v == null ? "–" : v.toFixed(1));

// Change from the previous scan. For ranks lower is better; for shares higher is.
function Change({ cur, prev, kind }: { cur: number | null; prev: number | null | undefined; kind: "rank" | "share" }) {
  if (cur == null || prev == null) return <span className="text-xs text-zinc-500">–</span>;
  const diff = cur - prev;
  if (Math.abs(diff) < (kind === "rank" ? 0.05 : 0.005)) return <span className="text-xs text-zinc-500">No change</span>;
  const good = kind === "rank" ? diff < 0 : diff > 0;
  const text = kind === "rank" ? `${diff > 0 ? "+" : ""}${diff.toFixed(1)}` : `${diff > 0 ? "+" : ""}${Math.round(diff * 100)} pts`;
  return (
    <span className={`text-xs font-medium ${good ? "text-fern" : "text-rust"}`}>
      {text} <span className="font-normal text-zinc-500">vs last scan</span>
    </span>
  );
}

export default async function LocalPage(props: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { workspace: slug } = await props.params;
  const sp = await props.searchParams;
  const [supabase, isAdmin] = await Promise.all([agencyScopedClient(), isAgencyAdmin()]);
  const { data: workspace } = await supabase.from("workspaces").select("id, slug, name").eq("slug", slug).maybeSingle();
  if (!workspace) notFound();

  const useSample = isAdmin && sp.sample === "1";
  const view = await loadLocalView(supabase, workspace, sp, useSample);

  if (!view.config) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-center">
        <MapPin className="mx-auto size-10 text-ash" aria-hidden />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-oxford">Local search grid</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">
          {isAdmin
            ? "No grid is set up for this client yet."
            : "This page will show where your business appears in Google Maps searches across your area, once the first scan has run."}
        </p>
        {isAdmin && (
          <div className="mt-6 flex justify-center gap-3">
            <Link href={`/admin/${slug}/local`} className="rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white">
              Set up a grid
            </Link>
            <Link href={`/${slug}/local?sample=1`} className="rounded-lg border border-ash px-4 py-2 text-sm font-medium text-oxford">
              Preview with sample data
            </Link>
          </div>
        )}
      </main>
    );
  }

  const { config, configs, keyword, kwScans, scan, prev, compare, points, comparePoints } = view;
  const business = { name: config.business_name, place_id: config.place_id, cid: config.cid };
  const keep = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const merged = { sample: useSample ? "1" : undefined, grid: configs.length > 1 ? config.id : undefined, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    return `/${slug}/local?${q.toString()}`;
  };
  // Picker labels: add the time when two scans share a date.
  const dateCounts = new Map<string, number>();
  for (const s of kwScans) dateCounts.set(scanDate(s), (dateCounts.get(scanDate(s)) ?? 0) + 1);
  const pickLabel = (s: GridScan) =>
    (dateCounts.get(scanDate(s)) ?? 0) > 1
      ? `${scanDate(s)}, ${format(parseISO(s.completed_at ?? s.started_at), "h:mm a")}`
      : scanDate(s);
  const trend = [...kwScans].reverse().map((s) => ({ date: (s.completed_at ?? s.started_at).slice(0, 10), atrp: s.atrp, solv: s.solv }));
  const competitors = scan?.competitor_metrics ?? [];

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      {useSample && (
        <div className="mb-4 rounded-lg border border-[#B8962E]/40 bg-[#B8962E]/10 px-4 py-2 text-sm text-oxford">
          <strong>Sample data.</strong> These scans are made up so you can see the layout. Only agency admins can see this
          preview. <Link href={`/${slug}/local`} className="underline">Leave the preview</Link>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-oxford">Local search grid</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Where {config.business_name} shows up in Google Maps across a {config.grid_size}×{config.grid_size} grid,{" "}
            {Number(config.radius_miles)} miles out from the business (points {spacingMiles(config.grid_size, Number(config.radius_miles)).toFixed(1)} miles apart).
          </p>
        </div>
        {isAdmin && !useSample && (
          <Link href={`/admin/${slug}/local`} className="text-sm font-medium text-rust hover:underline">
            Grid setup
          </Link>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        {configs.length > 1 && (
          <ParamSelect
            name="grid"
            label="Location"
            value={config.id}
            options={configs.map((c) => ({ value: c.id, label: c.label }))}
            reset={["kw", "scan", "cmp"]}
          />
        )}
        <nav aria-label="Keywords" className="flex flex-wrap gap-1">
          {config.keywords.map((k) => (
            <Link
              key={k}
              href={keep({ kw: k })}
              aria-current={k === keyword ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm ${k === keyword ? "bg-oxford text-white" : "border border-ash text-zinc-700 hover:border-oxford/50"}`}
            >
              {k}
            </Link>
          ))}
        </nav>
      </div>

      {!scan ? (
        <div className={`${card} mt-6 text-sm text-zinc-500`}>
          No finished scans for “{keyword}” yet.{" "}
          {config.schedule === "manual" ? "Scans run when started from Grid setup." : `Scans run ${config.schedule === "biweekly" ? "every two weeks" : config.schedule}.`}
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <ParamSelect
              name="scan"
              label="Scan"
              value={scan.id}
              options={kwScans.map((s) => ({ value: s.id, label: pickLabel(s) }))}
              reset={["cmp"]}
            />
            {kwScans.length > 1 && (
              <ParamSelect
                name="cmp"
                label="Compare with"
                value={compare?.id ?? ""}
                options={[{ value: "", label: "Nothing" }, ...kwScans.filter((s) => s.id !== scan.id).map((s) => ({ value: s.id, label: pickLabel(s) }))]}
              />
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Average rank", term: "localRank" as const, hint: "Where the business appeared", value: rank(scan.arp), change: <Change cur={scan.arp} prev={prev?.arp} kind="rank" /> },
              { label: "Average rank, all points", term: "localRankAll" as const, hint: "Counting not found as 21", value: rank(scan.atrp), change: <Change cur={scan.atrp} prev={prev?.atrp} kind="rank" /> },
              { label: "Share of local voice", term: "solv" as const, hint: "Points ranking in the top 3", value: pct(scan.solv), change: <Change cur={scan.solv} prev={prev?.solv} kind="share" /> },
              { label: "Found", term: "found" as const, hint: `In the top 20 at ${scan.found ?? 0} of ${scan.points_total} points`, value: pct(scan.found_pct), change: <Change cur={scan.found_pct} prev={prev?.found_pct} kind="share" /> },
            ].map((m) => (
              <div key={m.label} className={card}>
                <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  <MetricTip term={m.term}>{m.label}</MetricTip>
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-oxford">{m.value}</div>
                <div className="text-xs text-zinc-500">{m.hint}</div>
                <div className="mt-1">{m.change}</div>
              </div>
            ))}
          </div>

          <section className={`${card} mt-6`} aria-labelledby="grid-heading">
            <h2 id="grid-heading" className="mb-4 text-sm font-semibold text-oxford">
              “{keyword}” on {scanDate(scan)}
            </h2>
            <LocalGrid
              key={`${scan.id}-${compare?.id ?? ""}`}
              size={scan.grid_size}
              business={business}
              primary={{ label: scanDate(scan), points }}
              compare={compare && comparePoints ? { label: scanDate(compare), points: comparePoints } : null}
            />
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className={card} aria-labelledby="trend-heading">
              <h2 id="trend-heading" className="text-sm font-semibold text-oxford">Over time</h2>
              <p className="mb-3 text-xs text-zinc-500">Average rank across all points (lower is better) and share of local voice.</p>
              <LocalTrend points={trend} />
            </section>

            <section className={card} aria-labelledby="comp-heading">
              <h2 id="comp-heading" className="text-sm font-semibold text-oxford">Competitors on this grid</h2>
              <p className="mb-3 text-xs text-zinc-500">Same points, same keyword, same scan.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-zinc-500">
                    <tr>
                      <th className="py-1.5 pr-2 font-medium">Business</th>
                      <th className="px-2 py-1.5 text-right font-medium"><TipHead term="localRank">Avg rank</TipHead></th>
                      <th className="px-2 py-1.5 text-right font-medium"><TipHead term="solv">SoLV</TipHead></th>
                      <th className="py-1.5 pl-2 text-right font-medium"><TipHead term="found">Found</TipHead></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ash/40">
                    <tr className="bg-fern/10 font-medium text-oxford">
                      <td className="py-1.5 pr-2">{config.business_name}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{rank(scan.arp)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{pct(scan.solv)}</td>
                      <td className="py-1.5 pl-2 text-right tabular-nums">{pct(scan.found_pct)}</td>
                    </tr>
                    {competitors.map((c) => (
                      <tr key={c.key}>
                        <td className="py-1.5 pr-2">
                          {c.name}
                          {c.tracked && <span className="ml-1.5 rounded bg-oxford/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">Tracked</span>}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{rank(c.arp)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{pct(c.solv)}</td>
                        <td className="py-1.5 pl-2 text-right tabular-nums">{pct(c.foundPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </main>
  );
}
