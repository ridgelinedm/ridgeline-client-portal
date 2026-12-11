import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { agencyScopedClient } from "@/lib/auth/admin";
import { BUCKET, SIGNED_URL_TTL, logActivity, previewKind, resolveFilesAccess } from "@/lib/files";

// Opens a file or link: checks the caller can see the item (RLS for clients),
// logs the view/download, then redirects to a signed URL that expires in two
// minutes (or to the saved link). ?inline=1 = preview (view), otherwise a
// download with the original file name.
export async function GET(request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const access = await resolveFilesAccess(slug);
  if (!access) return new Response("not found", { status: 404 });

  const scoped = await agencyScopedClient();
  const { data: item } = await scoped
    .from("file_items")
    .select("id, name, kind, storage_path, url, mime_type")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!item) return new Response("not found", { status: 404 });

  if (item.kind === "link") {
    await logActivity(access, item, "open_link");
    return NextResponse.redirect(item.url);
  }

  // Inline only for types the preview page shows (PDF, images); anything else,
  // such as an uploaded HTML file, always downloads.
  const inline = new URL(request.url).searchParams.get("inline") === "1" && previewKind(item.mime_type) !== null;
  const { data, error } = await createAdminClient()
    .storage.from(BUCKET)
    .createSignedUrl(item.storage_path, SIGNED_URL_TTL, inline ? undefined : { download: item.name });
  if (error || !data) return new Response("couldn’t open file", { status: 500 });

  await logActivity(access, item, inline ? "view" : "download");
  return NextResponse.redirect(data.signedUrl);
}
