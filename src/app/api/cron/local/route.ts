import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dataForSeoConfigured } from "@/lib/dataforseo/client";
import { collectGridResults, runDueGridScans } from "@/lib/local/scan";

export const maxDuration = 60;

// Daily local SEO job (Vercel Cron, 10:00 UTC, an hour after the refresh).
// Collects finished DataForSEO tasks first, then queues any scans that are
// due. A no-op until DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD are set.
export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  console.log(`[cron/local] triggered by ${request.headers.get("user-agent") ?? "unknown"}`);
  if (!dataForSeoConfigured()) {
    return NextResponse.json({ ok: true, skipped: "DataForSEO isn't connected" });
  }
  const admin = createAdminClient();
  const out: Record<string, unknown> = {};
  try {
    out.collect = await collectGridResults(admin, { maxTasks: 250 });
  } catch (e) {
    out.collectError = e instanceof Error ? e.message : String(e);
  }
  try {
    out.schedule = await runDueGridScans(admin);
  } catch (e) {
    out.scheduleError = e instanceof Error ? e.message : String(e);
  }
  return NextResponse.json({ ok: true, ...out });
}
