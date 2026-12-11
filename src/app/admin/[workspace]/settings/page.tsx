import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAgencyAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasBigQueryCredentials } from "@/lib/connectors/gsc-bigquery";
import { SettingsForm } from "./SettingsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Client settings" };

export default async function ClientSettings(props: { params: Promise<{ workspace: string }> }) {
  await requireAgencyAdmin();
  const { workspace: slug } = await props.params;
  const admin = createAdminClient();
  const { data: ws } = await admin
    .from("workspaces")
    .select("id, slug, name, gsc_property, ga4_property_id, ahrefs_domain, logo_url, bq_project, bq_dataset, brand_regex, client_uploads_enabled")
    .eq("slug", slug)
    .maybeSingle();
  if (!ws) notFound();

  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <Link href={`/${slug}`} className="text-xs text-zinc-500 hover:text-oxford">
        ← {ws.name}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Client settings</h1>
      <p className="mt-1 text-sm text-zinc-500">Data sources, the Search Console bulk export, and the brand pattern for {ws.name}.</p>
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
        }}
        bqCredentials={hasBigQueryCredentials()}
      />
    </main>
  );
}
