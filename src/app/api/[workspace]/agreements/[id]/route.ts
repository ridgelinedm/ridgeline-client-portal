import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFilesAccess } from "@/lib/files";
import {
  AGREEMENTS_BUCKET,
  KIND_LABEL,
  type AgreementKind,
  emailLayout,
  escapeHtml,
  hubUrl,
  sendEmail,
  workspaceClientEmails,
} from "@/lib/agreements";

// Agency admins only.
//   PATCH { action: "send" }      draft → sent (emails the client when email is set up)
//   PATCH { action: "unsend" }    sent/viewed → draft (to fix something before they accept)
//   PATCH { title?, message? }    edit a draft
//   DELETE                        remove a document that hasn't been accepted
const Patch = z.object({
  action: z.enum(["send", "unsend"]).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  message: z.string().trim().max(2000).optional(),
});

async function load(slug: string, id: string) {
  const access = await resolveFilesAccess(slug);
  if (!access) return { error: NextResponse.json({ error: "not found" }, { status: 404 }) } as const;
  if (!access.isAdmin) return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  const admin = createAdminClient();
  const { data: doc } = await admin
    .from("agreements")
    .select("id, kind, title, status, storage_path")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!doc) return { error: NextResponse.json({ error: "not found" }, { status: 404 }) } as const;
  return { access, admin, doc } as const;
}

export async function PATCH(request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const r = await load(slug, id);
  if ("error" in r) return r.error;
  const { access, admin, doc } = r;
  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { action, title, message } = parsed.data;
  const now = new Date().toISOString();

  if (action === "send") {
    if (doc.status !== "draft") return NextResponse.json({ error: "Only drafts can be sent." }, { status: 409 });
    const { error } = await admin.from("agreements").update({ status: "sent", sent_at: now, updated_at: now }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const to = await workspaceClientEmails(access.workspace.id);
    const kind = KIND_LABEL[doc.kind as AgreementKind].toLowerCase();
    const emailed = await sendEmail(
      to,
      `New ${kind} to review: ${doc.title}`,
      emailLayout(
        `A new ${kind} is ready for you`,
        [`<strong>${escapeHtml(doc.title)}</strong> is waiting in your Client Hub. You can read it there and accept it when you’re ready.`],
        { label: "Review it", href: hubUrl(request, `/${slug}/agreements/${id}`) },
      ),
      `${doc.title} is waiting in your Client Hub: ${hubUrl(request, `/${slug}/agreements/${id}`)}`,
    );
    return NextResponse.json({ ok: true, emailed });
  }

  if (action === "unsend") {
    if (doc.status !== "sent" && doc.status !== "viewed") {
      return NextResponse.json({ error: "Only documents waiting for review can be moved back to draft." }, { status: 409 });
    }
    const { error } = await admin
      .from("agreements")
      .update({ status: "draft", sent_at: null, first_viewed_at: null, first_viewed_by: null, updated_at: now })
      .eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (doc.status !== "draft") return NextResponse.json({ error: "Move it back to draft before editing." }, { status: 409 });
  const update: Record<string, unknown> = { updated_at: now };
  if (title !== undefined) update.title = title;
  if (message !== undefined) update.message = message || null;
  const { error } = await admin.from("agreements").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const r = await load(slug, id);
  if ("error" in r) return r.error;
  const { admin, doc } = r;
  if (doc.status === "accepted") {
    return NextResponse.json({ error: "Accepted documents are kept as a record." }, { status: 409 });
  }
  await admin.storage.from(AGREEMENTS_BUCKET).remove([doc.storage_path]);
  const { error } = await admin.from("agreements").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
