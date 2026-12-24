import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAgencyAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasBigQueryCredentials } from "@/lib/connectors/gsc-bigquery";
import { SettingsForm } from "./SettingsForm";
import { SetupChecklist, type SetupItem } from "./SetupChecklist";
import { People, type Person } from "./People";
import { isFresh, sectionId } from "@/lib/admin/sections";
import { format, parseISO } from "date-fns";

function noticeLabel(kind: string, period: string, recipients: number, items: number) {
  const people = `${recipients} ${recipients === 1 ? "person" : "people"}`;
  const files = `${items} ${items === 1 ? "file" : "files"}`;
  if (kind === "monthly_report") return `${format(parseISO(`${period}-01`), "MMMM")} report ready, to ${people}`;
  if (kind === "files_to_client") return `New files (${files}), to ${people}`;
  return `Their uploads (${files}), to you`;
}

export const dynamic = "force-dynamic";
export const metadata = { title: "Client settings" };

export default async function ClientSettings(props: { params: Promise<{ workspace: string }> }) {
  await requireAgencyAdmin();
  const { workspace: slug } = await props.params;
  const admin = createAdminClient();
  const { data: ws } = await admin
    .from("workspaces")
    .select("id, slug, name, gsc_property, ga4_property_id, ahrefs_domain, logo_url, bq_project, bq_dataset, brand_regex, client_uploads_enabled, notify_clients")
    .eq("slug", slug)
    .maybeSingle();
  if (!ws) notFound();

  const latest = (table: string) =>
    admin.from(table).select("date").eq("workspace_id", ws.id).order("date", { ascending: false }).limit(1).maybeSingle();
  const [gsc, ga4, ahrefs, { data: grids }, { data: scans }, { data: members }, { data: noticeRows }] = await Promise.all([
    latest("gsc_device_daily"),
    latest("ga4_device_daily"),
    latest("ahrefs_domain_daily"),
    admin.from("local_grid_configs").select("id").eq("workspace_id", ws.id),
    admin.from("local_grid_scans").select("id").eq("workspace_id", ws.id).eq("status", "complete").limit(1),
    admin.from("workspace_members").select("user_id").eq("workspace_id", ws.id).eq("role", "client"),
    admin.from("hub_notices").select("kind, period, recipients, items, sent_at").eq("workspace_id", ws.id).order("sent_at", { ascending: false }).limit(5),
  ]);
  const notices = (noticeRows ?? []).map((n) => ({
    label: noticeLabel(n.kind as string, n.period as string, n.recipients as number, n.items as number),
    when: format(new Date(n.sent_at as string), "MMM d, yyyy"),
  }));
  const people: Person[] = [];
  for (const m of members ?? []) {
    const { data } = await admin.auth.admin.getUserById(m.user_id);
    if (data.user) {
      people.push({
        user_id: m.user_id,
        email: data.user.email ?? "(no email)",
        last_sign_in_at: data.user.last_sign_in_at ?? null,
        invited_at: data.user.invited_at ?? null,
      });
    }
  }
  people.sort((a, b) => a.email.localeCompare(b.email));

  const source = (label: string, set: boolean, row: { date: string } | null, todo: string): SetupItem => ({
    label,
    href: `#${sectionId("Data sources")}`,
    state: !set ? "todo" : isFresh(row) ? "done" : "warn",
    detail: !set ? todo : isFresh(row) ? `Connected, data through ${row!.date}.` : row ? `Set, but the newest data is from ${row.date}.` : "Set, but no data has arrived yet. It comes in with the daily refresh.",
  });
  const items: SetupItem[] = [
    source("Search Console", Boolean(ws.gsc_property), gsc.data, "Add the Search Console property."),
    source("Google Analytics 4", Boolean(ws.ga4_property_id), ga4.data, "Add the GA4 property ID."),
    source("Ahrefs", Boolean(ws.ahrefs_domain), ahrefs.data, "Add the domain to track in Ahrefs."),
    {
      label: "Brand pattern",
      href: `#${sectionId("Branded queries")}`,
      state: ws.brand_regex ? "done" : "todo",
      detail: ws.brand_regex ? "Branded and non-branded searches are split in reports." : "Add the brand names so reports can split branded searches.",
    },
    {
      label: "Logo",
      href: `#${sectionId("Data sources")}`,
      state: ws.logo_url ? "done" : "todo",
      detail: ws.logo_url ? "Shown in the client's sidebar." : "Add a logo URL. Until then the sidebar shows a plain swatch.",
    },
    {
      label: "Local grid",
      href: `/admin/${ws.slug}/local`,
      state: !grids?.length ? "todo" : scans?.length ? "done" : "warn",
      detail: !grids?.length ? "Set up the local search grid." : scans?.length ? "Set up, with finished scans." : "Set up, waiting for the first scan.",
    },
    {
      label: "Client access",
      href: "#people",
      state: people.length === 0 ? "todo" : people.some((p) => p.last_sign_in_at) ? "done" : "warn",
      detail:
        people.length === 0
          ? "Invite someone from the client."
          : people.some((p) => p.last_sign_in_at)
            ? `${people.length} ${people.length === 1 ? "person has" : "people have"} access.`
            : "Invited, but no one has signed in yet.",
    },
    {
      label: "Search Console bulk export",
      href: `#${sectionId("Search Console bulk export (BigQuery)")}`,
      state: ws.bq_dataset && hasBigQueryCredentials() ? "done" : "optional",
      detail: ws.bq_dataset && hasBigQueryCredentials() ? "Connected." : "Optional: keeps full search history beyond Google's 16 months and 1,000 rows.",
    },
  ];

  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <Link href={`/${slug}`} className="text-xs text-zinc-500 hover:text-oxford">
        ← {ws.name}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Client settings</h1>
      <p className="mt-1 text-sm text-zinc-500">Setup, people, data sources, the Search Console bulk export, and the brand pattern for {ws.name}.</p>
      <SetupChecklist items={items} />
      <People workspaceId={ws.id} workspaceName={ws.name ?? ws.slug} people={people} />
      <div className="mt-6" />
      <SettingsForm
        workspace={{
          id: ws.id,
          slug: ws.slug,
          name: ws.name ?? "",
          gsc_property: ws.gsc_property ?? "",
          ga4_property_id: ws.ga4_property_id ?? "",
          ahrefs_domain: ws.ahrefs_domain ?? "",
          logo_url: ws.logo_url ?? "",
          bq_project: ws.bq_project ?? "",
          bq_dataset: ws.bq_dataset ?? "",
          brand_regex: ws.brand_regex ?? "",
          client_uploads_enabled: Boolean(ws.client_uploads_enabled),
          notify_clients: ws.notify_clients !== false,
        }}
        bqCredentials={hasBigQueryCredentials()}
        notices={notices}
      />
    </main>
  );
}
