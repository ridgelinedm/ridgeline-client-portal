import Link from "next/link";
import { notFound } from "next/navigation";
import { format, parseISO, startOfMonth } from "date-fns";
import { requireAgencyAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { dataForSeoAccount, dataForSeoConfigured } from "@/lib/dataforseo/client";
import { loadConfigs, loadScans } from "@/lib/local/data";
import { GridSetup } from "./GridSetup";

export const dynamic = "force-dynamic";
export const metadata = { title: "Local grid setup" };

const statusCls = { pending: "text-[#8A6D1F]", complete: "text-fern", failed: "text-rust" } as const;

export default async function LocalSetup(props: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAgencyAdmin();
  const { workspace: slug } = await props.params;
  const sp = await props.searchParams;
  const admin = createAdminClient();
  const { data: ws } = await admin.from("workspaces").select("id, slug, name").eq("slug", slug).maybeSingle();
  if (!ws) notFound();

  const configs = await loadConfigs(admin, ws.id);
  const adding = sp.new === "1" || configs.length === 0;
  const config = adding ? null : configs.find((c) => c.id === sp.grid) ?? configs[0];
  const scans = config ? await loadScans(admin, config.id, { completeOnly: false, limit: 30, withCost: true }) : [];
  const { data: usage } = await admin
    .from("dataforseo_usage")
    .select("cost_usd")
    .eq("workspace_id", ws.id)
    .gte("created_at", startOfMonth(new Date()).toISOString());
  const spend = (usage ?? []).reduce((s, u) => s + Number(u.cost_usd), 0);
  const connected = dataForSeoConfigured();
  const account = connected ? await dataForSeoAccount() : null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <Link href={`/${slug}/local`} className="text-xs text-zinc-500 hover:text-oxford">
        ← {ws.name} · Local
      </Link>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Local grid setup</h1>
          <p className="mt-1 text-sm text-zinc-500">
            DataForSEO spend for {ws.name} this month: ${spend.toFixed(2)}
            {!connected && " · DataForSEO isn't connected yet"}
          </p>
          {account?.ok && (
            <p className="mt-0.5 text-sm text-fern">
              DataForSEO connected
              {account.balance != null && ` · account balance $${account.balance.toFixed(2)}`}
            </p>
          )}
          {account && !account.ok && (
            <p className="mt-0.5 text-sm text-rust" role="alert">
              DataForSEO didn&apos;t accept the connection: {account.error}. Check DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD in Vercel.
            </p>
          )}
        </div>
        <Link href={`/${slug}/local?sample=1`} className="text-sm font-medium text-rust hover:underline">
          Preview with sample data
        </Link>
      </div>

      {configs.length > 0 && (
        <nav aria-label="Locations" className="mt-5 flex flex-wrap gap-1">
          {configs.map((c) => (
            <Link
              key={c.id}
              href={`/admin/${slug}/local?grid=${c.id}`}
              aria-current={config?.id === c.id ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm ${config?.id === c.id ? "bg-oxford text-white" : "border border-ash text-zinc-700"}`}
            >
              {c.label}
            </Link>
          ))}
          <Link
            href={`/admin/${slug}/local?new=1`}
            aria-current={adding ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm ${adding ? "bg-oxford text-white" : "border border-dashed border-ash text-zinc-600"}`}
          >
            + Add location
          </Link>
        </nav>
      )}

      <div className="mt-5">
        <GridSetup key={config?.id ?? "new"} workspaceId={ws.id} workspaceName={ws.name} config={config} connected={connected} />
      </div>

      {config && (
        <section className="mt-6 rounded-2xl border border-ash/60 bg-white p-5">
          <h2 className="text-sm font-semibold text-oxford">Recent scans</h2>
          {scans.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">
              No scans yet.{" "}
              {config.next_run_at && config.enabled && config.schedule !== "manual"
                ? `The first scheduled scan starts with the daily job on or after ${format(parseISO(config.next_run_at), "MMM d")}.`
                : ""}
            </p>
          ) : (
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 font-medium">Started</th>
                  <th className="py-1.5 font-medium">Keyword</th>
                  <th className="py-1.5 font-medium">Status</th>
                  <th className="py-1.5 text-right font-medium">ATRP</th>
                  <th className="py-1.5 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ash/40">
                {scans.map((s) => (
                  <tr key={s.id}>
                    <td className="py-1.5">{format(parseISO(s.started_at), "MMM d, h:mm a")}</td>
                    <td className="py-1.5">{s.keyword}</td>
                    <td className={`py-1.5 ${statusCls[s.status]}`} title={s.error ?? undefined}>
                      {s.status === "pending" ? `Waiting (${s.points_done}/${s.points_total})` : s.status === "failed" ? "Failed" : "Done"}
                      {s.mode === "live" && <span className="ml-1 text-xs text-zinc-400">live</span>}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{s.atrp != null ? s.atrp.toFixed(2) : "–"}</td>
                    <td className="py-1.5 text-right tabular-nums">${(s.cost_usd ?? 0).toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {config.next_run_at && config.enabled && config.schedule !== "manual" && scans.length > 0 && (
            <p className="mt-3 text-xs text-zinc-500">Next scheduled scan: {format(parseISO(config.next_run_at), "MMM d")}.</p>
          )}
        </section>
      )}
    </main>
  );
}
