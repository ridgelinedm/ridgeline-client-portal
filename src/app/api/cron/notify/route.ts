import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { agencyNotifyEmails, emailConfigured } from "@/lib/agreements";
import { runNotices } from "@/lib/notify/run";

export const maxDuration = 60;

// Daily client email notices (monthly report ready, new files), scheduled in
// vercel.json for 11:00 UTC, after the 09:00 refresh. Gated by CRON_SECRET.
// ?dry=1 reports what would be sent without sending or recording anything.
// ?preview=<workspace slug> sends that client's emails to the agency address
// only, marked [Preview], and records nothing.
export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sp = new URL(request.url).searchParams;
  const dryRun = sp.get("dry") === "1";
  const preview = sp.get("preview");
  if (!emailConfigured() && !dryRun) {
    return NextResponse.json({ ok: true, skipped: "email isn't set up" });
  }
  const results = await runNotices(
    createAdminClient(),
    preview ? { previewTo: await agencyNotifyEmails(), workspace: preview } : { dryRun },
  );
  console.log(`[cron/notify] ${dryRun ? "dry run, " : ""}${results.length} notice(s)`, JSON.stringify(results));
  return NextResponse.json({ ok: true, dryRun, results });
}
