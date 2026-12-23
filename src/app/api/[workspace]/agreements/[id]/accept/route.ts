import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { agencyScopedClient } from "@/lib/auth/admin";
import { resolveFilesAccess } from "@/lib/files";
import {
  KIND_LABEL,
  type AgreementKind,
  agencyNotifyEmails,
  emailLayout,
  escapeHtml,
  hashStoredPdf,
  hubUrl,
  sendEmail,
} from "@/lib/agreements";

// Click-to-accept, by a client member (the agency side sends documents and
// can't accept them). Records name, user, email, time, IP, user agent, and
// the SHA-256 of the PDF as stored right now, which must match the hash taken
// at upload, so the record proves exactly which file was accepted.
const Body = z.object({
  full_name: z.string().trim().min(2, "Type your full name").max(200),
  agree: z.literal(true, { message: "Tick the box to agree" }),
});

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const access = await resolveFilesAccess(slug);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (access.isAdmin) return NextResponse.json({ error: "The client accepts documents; you can’t accept on their behalf here." }, { status: 403 });
  if (!access.email) return NextResponse.json({ error: "Your account has no email address." }, { status: 400 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "bad request" }, { status: 400 });

  // Visible to this member through RLS (never drafts).
  const { data: doc } = await (await agencyScopedClient())
    .from("agreements")
    .select("id, kind, title, status, storage_path, sha256")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (doc.status !== "sent" && doc.status !== "viewed") {
    return NextResponse.json({ error: "This document can’t be accepted right now." }, { status: 409 });
  }

  const current = await hashStoredPdf(doc.storage_path);
  if (!current || current.sha256 !== doc.sha256) {
    console.error("[agreements] hash mismatch", id);
    return NextResponse.json({ error: "This document changed since it was sent. Please contact Ridgeline." }, { status: 409 });
  }

  const admin = createAdminClient();
  const h = request.headers;
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  const acceptedAt = new Date().toISOString();
  const { error: insErr } = await admin.from("agreement_acceptances").insert({
    agreement_id: id,
    workspace_id: access.workspace.id,
    user_id: access.userId,
    email: access.email,
    full_name: parsed.data.full_name,
    accepted_at: acceptedAt,
    ip,
    user_agent: h.get("user-agent")?.slice(0, 500) ?? null,
    pdf_sha256: current.sha256,
  });
  if (insErr) {
    if (insErr.code === "23505") return NextResponse.json({ error: "This document was already accepted." }, { status: 409 });
    return NextResponse.json({ error: insErr.message }, { status: 500 });
  }
  const { data: updated } = await admin
    .from("agreements")
    .update({ status: "accepted", updated_at: acceptedAt })
    .eq("id", id)
    .in("status", ["sent", "viewed"])
    .select("id");
  if (!updated?.length) {
    // Moved back to draft in the meantime: undo the acceptance record.
    await admin.from("agreement_acceptances").delete().eq("agreement_id", id);
    return NextResponse.json({ error: "This document can’t be accepted right now." }, { status: 409 });
  }

  // Confirmation to both sides (no-op until email is set up).
  const kind = KIND_LABEL[doc.kind as AgreementKind];
  const when = new Date(acceptedAt).toUTCString();
  const lines = [
    `<strong>${escapeHtml(doc.title)}</strong> (${escapeHtml(kind.toLowerCase())}) was accepted.`,
    `Accepted by ${escapeHtml(parsed.data.full_name)} (${escapeHtml(access.email)}) for ${escapeHtml(access.workspace.name)} on ${escapeHtml(when)}.`,
    `Document fingerprint (SHA-256): <code style="font-size:12px">${current.sha256}</code>`,
  ];
  const link = hubUrl(request, `/${slug}/agreements/${id}`);
  const text = `${doc.title} was accepted by ${parsed.data.full_name} (${access.email}) on ${when}. SHA-256 ${current.sha256}. ${link}`;
  const [toClient, toAgency] = await Promise.all([
    sendEmail([access.email], `You accepted: ${doc.title}`, emailLayout("Thanks, it’s accepted", lines, { label: "View it", href: link }), text),
    agencyNotifyEmails().then((to) =>
      sendEmail(to, `Accepted: ${doc.title} (${access.workspace.name})`, emailLayout(`${access.workspace.name} accepted`, lines, { label: "View it", href: link }), text),
    ),
  ]);
  return NextResponse.json({ ok: true, emailed: toClient && toAgency });
}
