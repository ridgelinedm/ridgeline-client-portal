import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { InvoiceSchema, PaymentSchema } from "@/lib/billing/server";

// Imports rows parsed from a spreadsheet (agency admins only; the browser
// parses and previews with src/lib/billing/parse.ts, the server re-validates).
// Invoices are matched by number and updated; payments already in the
// archive (same date, amount, and reference) are left alone.
const Body = z.object({
  invoices: z.array(InvoiceSchema).max(5000),
  payments: z.array(PaymentSchema).max(5000),
});

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const access = await resolveFilesAccess((await ctx.params).workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue ? `${issue.path.join(" ")}: ${issue.message}` : "bad request" }, { status: 400 });
  }
  const ws = access.workspace.id;
  const admin = createAdminClient();
  const now = new Date().toISOString();

  let invoices = 0;
  if (parsed.data.invoices.length) {
    const { data, error } = await admin
      .from("billing_invoices")
      .upsert(parsed.data.invoices.map((i) => ({ ...i, workspace_id: ws, updated_at: now })), { onConflict: "workspace_id,number" })
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    invoices = data?.length ?? 0;
  }
  let payments = 0;
  if (parsed.data.payments.length) {
    const { data, error } = await admin
      .from("billing_payments")
      .upsert(parsed.data.payments.map((p) => ({ ...p, workspace_id: ws })), {
        onConflict: "workspace_id,paid_on,amount_cents,reference",
        ignoreDuplicates: true,
      })
      .select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    payments = data?.length ?? 0;
  }
  return NextResponse.json({ ok: true, invoices, payments });
}
