import { notFound } from "next/navigation";
import Link from "next/link";
import { agencyScopedClient, isAgencyAdmin } from "@/lib/auth/admin";
import { ClientHeader } from "@/components/ClientHeader";
import { loadDashboardData } from "@/lib/widgets/data";
import { renderWidget } from "@/components/widgets";
import { DEFAULT_LAYOUT, widthClass, type Layout } from "@/lib/widgets/types";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const metadata = { title: "Overview" };

export default async function WorkspaceDashboard(props: {
  params: Promise<{ workspace: string }>;
}) {
  const { workspace: slug } = await props.params;
  const supabase = await agencyScopedClient();
  const isAdmin = await isAgencyAdmin();

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!workspace) notFound();

  const [{ data: layoutRow }, data] = await Promise.all([
    supabase
      .from("workspace_layouts")
      .select("layout")
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
    loadDashboardData(supabase, workspace.id),
  ]);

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
        {isAdmin && (
          <Link
            href={`/admin/${slug}/layout`}
            className="rounded-lg border border-ash px-3 py-1.5 text-oxford hover:border-oxford"
          >
            Edit layout
          </Link>
        )}
      </ClientHeader>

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
