import { NextResponse } from "next/server";
import { agencyScopedClient } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess, SIGNED_URL_TTL } from "@/lib/files";
import { AGREEMENTS_BUCKET } from "@/lib/agreements";

// Redirects to a signed URL for the document's PDF (expires in two minutes).
// Clients reach it only through RLS, which hides drafts. ?download=1 saves it.
export async function GET(request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const access = await resolveFilesAccess(slug);
  if (!access) return new Response("not found", { status: 404 });
  const { data: doc } = await (await agencyScopedClient())
    .from("agreements")
    .select("storage_path, file_name")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!doc) return new Response("not found", { status: 404 });
  const download = new URL(request.url).searchParams.get("download") === "1";
  const { data, error } = await createAdminClient()
    .storage.from(AGREEMENTS_BUCKET)
    .createSignedUrl(doc.storage_path, SIGNED_URL_TTL, download ? { download: doc.file_name } : undefined);
  if (error || !data) return new Response("couldn’t open document", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
