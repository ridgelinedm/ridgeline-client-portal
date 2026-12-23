import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import { AGREEMENTS_BUCKET, agreementPath, hashStoredPdf, storedFileIsPdf } from "@/lib/agreements";

// Step 2 of adding a document (agency admins only): records the uploaded PDF
// as a draft. The server checks the object is really a PDF and hashes it.
const Body = z.object({
  id: z.string().uuid(),
  kind: z.enum(["proposal", "agreement", "sow"]),
  title: z.string().trim().min(1).max(200),
  message: z.string().trim().max(2000).optional().default(""),
  file_name: z.string().trim().min(1).max(255),
});

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string }> }) {
  const access = await resolveFilesAccess((await ctx.params).workspace);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "bad request" }, { status: 400 });
  const b = parsed.data;
  const path = agreementPath(access.workspace.id, b.id);

  if (!(await storedFileIsPdf(path))) {
    await createAdminClient().storage.from(AGREEMENTS_BUCKET).remove([path]);
    return NextResponse.json({ error: "That file isn’t a PDF." }, { status: 400 });
  }
  const hashed = await hashStoredPdf(path);
  if (!hashed) return NextResponse.json({ error: "upload not found" }, { status: 400 });

  const { error } = await createAdminClient().from("agreements").insert({
    id: b.id,
    workspace_id: access.workspace.id,
    kind: b.kind,
    title: b.title,
    message: b.message || null,
    storage_path: path,
    file_name: b.file_name,
    size_bytes: hashed.size,
    sha256: hashed.sha256,
    created_by: access.userId,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: b.id });
}
