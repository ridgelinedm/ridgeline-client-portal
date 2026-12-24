import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { BILLING_BUCKET, InvoiceSchema } from "@/lib/billing/server";

type Ctx = { params: Promise<{ workspace: string; id: string }> };

// Edit or delete one invoice (agency admins only).
export async function PATCH(request: Request, ctx: Ctx) {
  const { workspace, id } = await ctx.params;
  const access = await resolveFilesAccess(workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = InvoiceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "bad request" }, { status: 400 });
  const { data, error } = await createAdminClient()
    .from("billing_invoices")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .select("id")
    .maybeSingle();
  if (error?.code === "23505") return NextResponse.json({ error: `Invoice ${parsed.data.number} is already in the archive.` }, { status: 409 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const { workspace, id } = await ctx.params;
  const access = await resolveFilesAccess(workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const admin = createAdminClient();
  const { data } = await admin
    .from("billing_invoices")
    .delete()
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .select("pdf_path")
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (data.pdf_path) await admin.storage.from(BILLING_BUCKET).remove([data.pdf_path]);
  return NextResponse.json({ ok: true });
}
