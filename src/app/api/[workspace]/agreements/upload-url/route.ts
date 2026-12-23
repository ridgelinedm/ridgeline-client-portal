import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { AGREEMENTS_BUCKET, MAX_AGREEMENT_BYTES, agreementPath } from "@/lib/agreements";

// Step 1 of adding a document (agency admins only): a one-time signed upload
// URL for the PDF. Step 2 is POST /api/[workspace]/agreements.
const Body = z.object({ size: z.number().int().positive() });

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const access = await resolveFilesAccess((await ctx.params).workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (parsed.data.size > MAX_AGREEMENT_BYTES) return NextResponse.json({ error: "PDFs can be up to 25 MB." }, { status: 400 });

  const id = randomUUID();
  const { data, error } = await createAdminClient()
    .storage.from(AGREEMENTS_BUCKET)
    .createSignedUploadUrl(agreementPath(access.workspace.id, id));
  if (error || !data) return NextResponse.json({ error: error?.message ?? "couldn’t start upload" }, { status: 500 });
  return NextResponse.json({ id, path: data.path, token: data.token });
}
