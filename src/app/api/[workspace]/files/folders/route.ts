import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";

// Folder create (POST), rename (PATCH), and delete (DELETE). Agency admins
// only. Deleting a folder keeps its files: they move to the top level.

const Create = z.object({ name: z.string().trim().min(1).max(120) });
const Rename = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(120) });
const Remove = z.object({ id: z.string().uuid() });

async function gate(slug: string) {
  const access = await resolveFilesAccess(slug);
  if (!access) return { error: NextResponse.json({ error: "not found" }, { status: 404 }) } as const;
  if (!access.isAdmin) return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  return { access, admin: createAdminClient() } as const;
}

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const g = await gate((await ctx.params).workspace);
  if ("error" in g) return g.error;
  const parsed = Create.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Folder name required" }, { status: 400 });
  const { data, error } = await g.admin
    .from("file_folders")
    .insert({ workspace_id: g.access.workspace.id, name: parsed.data.name })
    .select("id, name")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, folder: data });
}

export async function PATCH(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const g = await gate((await ctx.params).workspace);
  if ("error" in g) return g.error;
  const parsed = Rename.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { error, count } = await g.admin
    .from("file_folders")
    .update({ name: parsed.data.name }, { count: "exact" })
    .eq("id", parsed.data.id)
    .eq("workspace_id", g.access.workspace.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!count) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const g = await gate((await ctx.params).workspace);
  if ("error" in g) return g.error;
  const parsed = Remove.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { error, count } = await g.admin
    .from("file_folders")
    .delete({ count: "exact" })
    .eq("id", parsed.data.id)
    .eq("workspace_id", g.access.workspace.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!count) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
