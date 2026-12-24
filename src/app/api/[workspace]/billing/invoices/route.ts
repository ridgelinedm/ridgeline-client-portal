import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { InvoiceSchema } from "@/lib/billing/server";

// Adds one invoice by hand (agency admins only).
export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const access = await resolveFilesAccess((await ctx.params).workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = InvoiceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "bad request" }, { status: 400 });
  const { data, error } = await createAdminClient()
    .from("billing_invoices")
    .insert({ ...parsed.data, workspace_id: access.workspace.id })
    .select("id")
    .single();
  if (error?.code === "23505") return NextResponse.json({ error: `Invoice ${parsed.data.number} is already in the archive.` }, { status: 409 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: data.id });
}
