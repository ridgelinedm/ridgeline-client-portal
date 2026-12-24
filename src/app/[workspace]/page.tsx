import { notFound } from "next/navigation";
import Link from "next/link";
import { agencyScopedClient, isAgencyAdmin } from "@/lib/auth/admin";
import { ClientHeader } from "@/components/ClientHeader";
import { loadDashboardData } from "@/lib/widgets/data";
import { renderWidget } from "@/components/widgets";
import { DEFAULT_LAYOUT, widthClass, type Layout } from "@/lib/widgets/types";
import { BRAND } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { Welcome } from "@/components/overview/Welcome";

export const dynamic = "force-dynamic";

export const metadata = { title: "Overview" };

export default async function WorkspaceDashboard(props: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { workspace: slug } = await props.params;
  const sp = await props.searchParams;
  const supabase = await agencyScopedClient();
  const isAdmin = await isAgencyAdmin();
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!workspace) notFound();

  const [{ data: layoutRow }, data, { data: waiting }, { count: gridCount }] = await Promise.all([
    supabase
      .from("workspace_layouts")
      .select("layout")
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
    loadDashboardData(supabase, workspace.id),
    supabase
      .from("agreements")
      .select("id, title")
      .eq("workspace_id", workspace.id)
      .in("status", ["sent", "viewed"])
      .order("sent_at", { ascending: false }),
    supabase.from("local_grid_configs").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
  ]);
  const showWelcome = isAdmin ? sp.welcome === "1" : !user?.user_metadata?.hub_welcome_dismissed;
  const waitingDocs = waiting ?? [];

  // Fall back to the default layout when there's no saved row (or it's empty).
  const saved = layoutRow?.layout as Layout | undefined;
  const layout = saved && saved.widgets?.length ? saved : DEFAULT_LAYOUT;
  // Charts use the Ridgeline palette; the client's own colour is reserved for
  // their logo swatch so the Hub stays consistent across clients.
  const color = BRAND.oxford;

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <ClientHeader
        workspace={workspace}
        subtitle={`Last 30 days · ${data.rangeStart} → ${data.rangeEnd}`}
      >
        {isAdmin && !showWelcome && (
          <Link href={`/${slug}?welcome=1`} className="text-sm font-medium text-rust hover:underline">
            Preview the client welcome
          </Link>
        )}
        {isAdmin && (
          <Link
            href={`/admin/${slug}/layout`}
            className="rounded-lg border border-ash px-3 py-1.5 text-oxford hover:border-oxford"
          >
            Edit layout
          </Link>
        )}
      </ClientHeader>

      {waitingDocs.length > 0 && (
        <section
          aria-labelledby="waiting-heading"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rust/30 bg-rust/5 px-5 py-4"
        >
          <div className="min-w-0">
            <h2 id="waiting-heading" className="text-sm font-semibold text-oxford">
              {isAdmin
                ? `Waiting on ${workspace.name}: ${waitingDocs.length === 1 ? "1 document" : `${waitingDocs.length} documents`} to review`
                : waitingDocs.length === 1
                  ? "1 document is waiting for you to review"
                  : `${waitingDocs.length} documents are waiting for you to review`}
            </h2>
            <p className="mt-0.5 truncate text-sm text-zinc-600">{waitingDocs.map((d) => d.title).join(", ")}</p>
          </div>
          <Link
            href={waitingDocs.length === 1 ? `/${slug}/agreements/${waitingDocs[0].id}` : `/${slug}/agreements`}
            className="shrink-0 rounded-lg bg-oxford px-3 py-1.5 text-sm font-medium text-white hover:bg-oxford/90"
          >
            {waitingDocs.length === 1 ? "Review it" : "Review them"}
          </Link>
        </section>
      )}

      {showWelcome && (
        <Welcome
          slug={slug}
          clientName={workspace.name}
          hasLocal={(gridCount ?? 0) > 0}
          canUpload={Boolean(workspace.client_uploads_enabled)}
          preview={isAdmin}
        />
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        {layout.widgets.map((w) => (
          <div key={w.id} className={widthClass(w.w)}>
            {renderWidget(w.type, data, color)}
          </div>
        ))}
      </div>
    </main>
  );
}
