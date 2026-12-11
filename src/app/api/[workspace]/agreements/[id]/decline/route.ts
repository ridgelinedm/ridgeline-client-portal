import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { agencyScopedClient } from "@/lib/auth/admin";
import { resolveFilesAccess } from "@/lib/files";
import { agencyNotifyEmails, emailLayout, escapeHtml, hubUrl, sendEmail } from "@/lib/agreements";

// A client member declines a document, with an optional reason.
const Body = z.object({ reason: z.string().trim().max(2000).optional().default("") });

export async function POST(request: Request, ctx: { params: Promise<{ workspace: string; id: string }> }) {
  const { workspace: slug, id } = await ctx.params;
  const access = await resolveFilesAccess(slug);
  if (!access) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (access.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const { data: doc } = await (await agencyScopedClient())
    .from("agreements")
    .select("id, title")
    .eq("id", id)
    .eq("workspace_id", access.workspace.id)
    .maybeSingle();
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });

  const now = new Date().toISOString();
  const { data: updated } = await createAdminClient()
    .from("agreements")
    .update({ status: "declined", declined_at: now, decline_reason: parsed.data.reason || null, updated_at: now })
    .eq("id", id)
    .in("status", ["sent", "viewed"])
    .select("id");
  if (!updated?.length) return NextResponse.json({ error: "This document can’t be declined right now." }, { status: 409 });

  const reason = parsed.data.reason ? `Reason: ${escapeHtml(parsed.data.reason)}` : "No reason given.";
  await sendEmail(
    await agencyNotifyEmails(),
    `Declined: ${doc.title} (${access.workspace.name})`,
    emailLayout(`${access.workspace.name} declined`, [`<strong>${escapeHtml(doc.title)}</strong> was declined by ${escapeHtml(access.email ?? "a client")}.`, reason], {
      label: "View it",
      href: hubUrl(request, `/${slug}/agreements/${id}`),
    }),
    `${doc.title} was declined by ${access.email}. ${parsed.data.reason}`,
  );
  return NextResponse.json({ ok: true });
}
