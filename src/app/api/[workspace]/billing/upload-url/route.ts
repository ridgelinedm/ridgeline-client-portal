import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { BILLING_BUCKET, MAX_BILLING_PDF_BYTES, newPdfPath } from "@/lib/billing/server";

// Step 1 of attaching an invoice PDF (agency admins only): a one-time signed
// upload URL. Step 2 is POST /api/[workspace]/billing/invoices/[id]/pdf.
const Body = z.object({ invoice_id: z.string().uuid(), size: z.number().int().positive() });

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const access = await resolveFilesAccess((await ctx.params).workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (parsed.data.size > MAX_BILLING_PDF_BYTES) return NextResponse.json({ error: "PDFs can be up to 25 MB." }, { status: 400 });
  const admin = createAdminClient();
  const { data: inv } = await admin
    .from("billing_invoices")
    .select("id")
    .eq("id", parsed.data.invoice_id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!inv) return NextResponse.json({ error: "invoice not found" }, { status: 404 });
  const { data, error } = await admin.storage
    .from(BILLING_BUCKET)
    .createSignedUploadUrl(newPdfPath(access.workspace.id, inv.id));
  if (error || !data) return NextResponse.json({ error: error?.message ?? "couldn’t start upload" }, { status: 500 });
  return NextResponse.json({ path: data.path, token: data.token });
}
