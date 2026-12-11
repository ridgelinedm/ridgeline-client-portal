import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKET, ensureUploadsFolder, logActivity, objectPath, resolveFilesAccess } from "@/lib/files";

// Records a finished upload (step 2, after /upload-url) or saves a link.
//
// For uploads the server recomputes the storage path from (workspace, item,
// version, name) and reads the object's real size and type from Storage, so
// nothing the browser claims about the file is trusted.
const FileBody = z.object({
  type: z.literal("file"),
  item_id: z.string().uuid(),
  version: z.number().int().positive(),
  name: z.string().trim().min(1).max(255),
  folder_id: z.string().uuid().nullable(),
});
const LinkBody = z.object({
  type: z.literal("link"),
  name: z.string().trim().min(1).max(255),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), "Links must start with http:// or https://"),
  folder_id: z.string().uuid().nullable(),
});
const Body = z.discriminatedUnion("type", [FileBody, LinkBody]);

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const { workspace: slug } = await ctx.params;
  const access = await resolveFilesAccess(slug);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "bad request" }, { status: 400 });
  }
  const body = parsed.data;
  const admin = createAdminClient();
  const wsId = access.workspace.id;

  // Folder rules: admins any folder in this workspace; clients only the
  // uploads folder (and never links).
  let folderId = body.folder_id;
  if (access.isAdmin) {
    if (folderId) {
      const { data: f } = await admin.from("file_folders").select("id").eq("id", folderId).eq("workspace_id", wsId).maybeSingle();
      if (!f) return NextResponse.json({ error: "folder not found" }, { status: 404 });
    }
  } else {
    if (body.type === "link" || !access.workspace.client_uploads_enabled) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    folderId = await ensureUploadsFolder(wsId);
  }

  if (body.type === "link") {
    const { data, error } = await admin
      .from("file_items")
      .insert({ workspace_id: wsId, folder_id: folderId, kind: "link", name: body.name, url: body.url, uploaded_by: access.userId })
      .select("id, name")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logActivity(access, data, "link_add");
    return NextResponse.json({ ok: true, item: data });
  }

  // Upload: the object must exist where this item/version/name says it is.
  const path = objectPath(wsId, body.item_id, body.version, body.name);
  const { data: info, error: infoErr } = await admin.storage.from(BUCKET).info(path);
  if (infoErr || !info) return NextResponse.json({ error: "upload not found" }, { status: 400 });
  const size = (info as { size?: number }).size ?? null;
  const mime = (info as { contentType?: string }).contentType ?? null;

  const { data: existing } = await admin
    .from("file_items")
    .select("id, version, workspace_id, kind, folder_id")
    .eq("id", body.item_id)
    .maybeSingle();

  if (existing) {
    if (!access.isAdmin && existing.folder_id !== folderId) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    if (existing.workspace_id !== wsId || existing.kind !== "file" || body.version !== existing.version + 1) {
      return NextResponse.json({ error: "version conflict, try again" }, { status: 409 });
    }
    const { error } = await admin
      .from("file_items")
      .update({
        storage_path: path,
        size_bytes: size,
        mime_type: mime,
        version: body.version,
        uploaded_by: access.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.item_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else {
    if (body.version !== 1) return NextResponse.json({ error: "version conflict, try again" }, { status: 409 });
    const { error } = await admin.from("file_items").insert({
      id: body.item_id,
      workspace_id: wsId,
      folder_id: folderId,
      kind: "file",
      name: body.name,
      storage_path: path,
      size_bytes: size,
      mime_type: mime,
      version: 1,
      uploaded_by: access.userId,
      uploaded_by_client: !access.isAdmin,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await admin.from("file_versions").insert({
    item_id: body.item_id,
    version: body.version,
    workspace_id: wsId,
    storage_path: path,
    size_bytes: size,
    mime_type: mime,
    uploaded_by: access.userId,
  });
  await logActivity(access, { id: body.item_id, name: body.name }, existing ? "new_version" : "upload");
  return NextResponse.json({ ok: true, item: { id: body.item_id, version: body.version } });
}
