import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKET, logActivity, resolveFilesAccess } from "@/lib/files";

// Rename / move (PATCH) and delete (DELETE) a file or link. Agency admins only.

const Patch = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  folder_id: z.string().uuid().nullable().optional(),
});

async function loadItem(slug: string, id: string) {
  const access = await resolveFilesAccess(slug);
  if (!access) return { error: NextResponse.json({ error: "not found" }, { status: 404 }) } as const;
  if (!access.isAdmin) return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  const admin = createAdminClient();
  const { data: item } = await admin
    .from("file_items")
    .select("id, name, folder_id, kind")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!item) return { error: NextResponse.json({ error: "not found" }, { status: 404 }) } as const;
  return { access, admin, item } as const;
}

export async function PATCH(request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const r = await loadItem(slug, id);
  if ("error" in r) return r.error;
  const { access, admin, item } = r;

  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { name, folder_id } = parsed.data;

  if (folder_id) {
    const { data: f } = await admin
      .from("file_folders")
      .select("id")
      .eq("id", folder_id)
      .eq("workspace_id", access.workspace.id)
      .maybeSingle();
    if (!f) return NextResponse.json({ error: "folder not found" }, { status: 404 });
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (name !== undefined) update.name = name;
  if (folder_id !== undefined) update.folder_id = folder_id;
  const { error } = await admin.from("file_items").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (name !== undefined && name !== item.name) await logActivity(access, { id, name }, "rename");
  if (folder_id !== undefined && folder_id !== item.folder_id) await logActivity(access, { id, name: name ?? item.name }, "move");
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const r = await loadItem(slug, id);
  if ("error" in r) return r.error;
  const { access, admin, item } = r;

  // Remove every stored version, then the record (versions cascade).
  if (item.kind === "file") {
    const { data: versions } = await admin.from("file_versions").select("storage_path").eq("item_id", id);
    const paths = (versions ?? []).map((v) => v.storage_path);
    if (paths.length) {
      const { error } = await admin.storage.from(BUCKET).remove(paths);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }
  const { error } = await admin.from("file_items").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logActivity(access, { id: null, name: item.name }, "delete");
  return NextResponse.json({ ok: true });
}
