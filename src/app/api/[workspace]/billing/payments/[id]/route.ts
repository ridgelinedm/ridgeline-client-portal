import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";

// Deletes one payment (agency admins only).
export async function DELETE(_request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace, id } = await ctx.params;
  const access = await resolveFilesAccess(workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data } = await createAdminClient()
    .from("billing_payments")
    .delete()
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .select("id")
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
