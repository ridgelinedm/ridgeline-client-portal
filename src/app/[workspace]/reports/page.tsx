import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO } from "date-fns";
import { FileBarChart } from "lucide-react";
import { agencyScopedClient } from "@/lib/auth/admin";
import { loadSiteSeries, monthly } from "@/lib/reporting/data";
import { card } from "@/components/reporting/Blocks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Monthly reports" };

export default async function ReportsIndex(props: { params: Promise<{ workspace: string }> }) {
  const { workspace: slug } = await props.params;
  const supabase = await agencyScopedClient();
  const { data: workspace } = await supabase.from("workspaces").select("id").eq("slug", slug).maybeSingle();
  if (!workspace) notFound();

  const months = monthly(await loadSiteSeries(supabase, workspace.id));
  const byYear = new Map<string, typeof months>();
  for (const m of months) {
    const y = m.month.slice(0, 4);
    byYear.set(y, [...(byYear.get(y) ?? []), m]);
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Monthly reports</h1>
      <p className="mt-1 text-sm text-zinc-500">
        A one-page search summary for each month, ready to print or save as a PDF.
      </p>
      {months.length === 0 && <p className="mt-8 text-sm text-zinc-500">Monthly reports appear here once search data has arrived for a month.</p>}
      {[...byYear.entries()].map(([year, ms]) => (
        <section key={year} className="mt-8">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-500">{year}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ms.map((m) => (
              <Link key={m.month} href={`/${slug}/reports/${m.month}`} className={`${card} flex items-center gap-3 hover:border-oxford/40`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ash-100 text-oxford">
                  <FileBarChart className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-oxford">
                    {format(parseISO(`${m.month}-01`), "MMMM")}
                    {m.partial && <span className="ml-1.5 text-[10px] font-normal uppercase tracking-wide text-zinc-500">partial</span>}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {m.clicks.toLocaleString()} clicks · {m.impressions.toLocaleString()} impressions
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
