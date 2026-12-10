import { notFound } from "next/navigation";
import { agencyScopedClient, isAgencyAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/shell/AppShell";
import { workspaceNav } from "@/lib/nav";

// Shell for every client-workspace page. Resolves the workspace through the
// same agency-scoped client the pages use (RLS for clients, service role for
// agency admins), so a client can never load another client's shell.
export default async function WorkspaceLayout(props: {
  children: React.ReactNode;
  params: Promise<{ workspace: string }>;
}) {
  const { workspace: slug } = await props.params;
  const [supabase, isAdmin, auth] = await Promise.all([
    agencyScopedClient(),
    isAgencyAdmin(),
    createClient().then((c) => c.auth.getUser()),
  ]);

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("name, logo_url, primary_color")
    .eq("slug", slug)
    .maybeSingle();
  if (!workspace) notFound();

  return (
    <AppShell
      sections={workspaceNav(slug, isAdmin)}
      workspace={workspace}
      email={auth.data.user?.email}
    >
      {props.children}
    </AppShell>
  );
}
