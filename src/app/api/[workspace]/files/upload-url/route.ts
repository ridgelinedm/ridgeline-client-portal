import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKET, MAX_UPLOAD_BYTES, ensureUploadsFolder, objectPath, resolveFilesAccess } from "@/lib/files";

// Step 1 of an upload: returns a one-time signed upload URL. The browser sends
// the file straight to Storage (so large files don't pass through Vercel),
// then calls POST /api/[workspace]/files to record it.
//
// Agency admins may upload to any folder. Clients may upload only into the
// "Uploads from you" folder, and only when the workspace allows it. A file
// with the same name in the same folder becomes a new version.
const Body = z.object({
  name: z.string().trim().min(1).max(255),
  size: z.number().int().positive(),
  folder_id: z.string().uuid().nullable().optional(),
});

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const { workspace: slug } = await ctx.params;
  const access = await resolveFilesAccess(slug);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { name, size } = parsed.data;
  if (size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "Files can be up to 50 MB." }, { status: 400 });
  }

  const admin = createAdminClient();
  const wsId = access.workspace.id;
  let folderId: string | null = parsed.data.folder_id ?? null;

  if (access.isAdmin) {
    if (folderId) {
      const { data: f } = await admin.from("file_folders").select("id").eq("id", folderId).eq("workspace_id", wsId).maybeSingle();
      if (!f) return NextResponse.json({ error: "folder not found" }, { status: 404 });
    }
  } else {
    if (!access.workspace.client_uploads_enabled) {
      return NextResponse.json({ error: "Uploads aren’t turned on for this account." }, { status: 403 });
    }
    folderId = await ensureUploadsFolder(wsId);
  }

  // Same name in the same folder → next version of that file.
  let q = admin.from("file_items").select("id, version").eq("workspace_id", wsId).eq("kind", "file").eq("name", name);
  q = folderId ? q.eq("folder_id", folderId) : q.is("folder_id", null);
  const { data: existing } = await q.maybeSingle();

  const itemId = existing?.id ?? randomUUID();
  const version = existing ? existing.version + 1 : 1;
  const path = objectPath(wsId, itemId, version, name);

  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: error?.message ?? "couldn’t start upload" }, { status: 500 });

  return NextResponse.json({
    path: data.path,
    token: data.token,
    item_id: itemId,
    version,
    folder_id: folderId,
    is_new_version: Boolean(existing),
  });
}
