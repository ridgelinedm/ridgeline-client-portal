import { NextResponse } from "next/server";
import { z } from "zod";
import { agencyScopedClient } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess, SIGNED_URL_TTL } from "@/lib/files";
import { BILLING_BUCKET, storedBillingFileIsPdf } from "@/lib/billing/server";

type Ctx = { params: Promise<{ workspace: string; id: string }> };

// GET: redirects any member of the workspace to a signed URL for the invoice
// PDF (expires in two minutes). The row is read through RLS for clients.
// ?download=1 saves it instead of opening it.
export async function GET(request: Request, ctx: Ctx) {
  const { workspace, id } = await ctx.params;
  const access = await resolveFilesAccess(workspace);
  if (!access) return new Response("not found", { status: 404 });
  const { data: inv } = await (await agencyScopedClient())
    .from("billing_invoices")
    .select("number, pdf_path, pdf_name")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!inv?.pdf_path) return new Response("not found", { status: 404 });
  const download = new URL(request.url).searchParams.get("download") === "1";
  const { data, error } = await createAdminClient()
    .storage.from(BILLING_BUCKET)
    .createSignedUrl(inv.pdf_path, SIGNED_URL_TTL, download ? { download: inv.pdf_name ?? `Invoice ${inv.number}.pdf` } : undefined);
  if (error || !data) return new Response("couldn’t open the invoice", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

// POST (agency admins): attaches a PDF uploaded through /billing/upload-url.
// The path must be one issued for this invoice, and the file must be a PDF.
const Body = z.object({ path: z.string().min(1).max(300), name: z.string().trim().min(1).max(255) });

export async function POST(request: Request, ctx: Ctx) {
  const { workspace, id } = await ctx.params;
  const access = await resolveFilesAccess(workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { path, name } = parsed.data;
  const prefix = `${access.workspace.id}/${id}/`;
  if (!path.startsWith(prefix) || !/^[0-9a-f-]{36}\.pdf$/.test(path.slice(prefix.length))) {
    return NextResponse.json({ error: "bad path" }, { status: 400 });
  }
  const admin = createAdminClient();
  const { data: inv } = await admin
    .from("billing_invoices")
    .select("pdf_path")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!inv) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await storedBillingFileIsPdf(path))) {
    await admin.storage.from(BILLING_BUCKET).remove([path]);
    return NextResponse.json({ error: "That file isn’t a PDF." }, { status: 400 });
  }
  const { error } = await admin
    .from("billing_invoices")
    .update({ pdf_path: path, pdf_name: name, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (inv.pdf_path && inv.pdf_path !== path) await admin.storage.from(BILLING_BUCKET).remove([inv.pdf_path]);
  return NextResponse.json({ ok: true });
}
