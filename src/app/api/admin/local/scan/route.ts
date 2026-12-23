import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAgencyAdminRequest } from "@/lib/auth/admin";
import { dataForSeoConfigured, DataForSeoError } from "@/lib/dataforseo/client";
import { runLiveScan, startStandardScan } from "@/lib/local/scan";
import type { GridConfig } from "@/lib/local/types";

export const maxDuration = 60;

// Start a grid scan for one keyword. "standard" queues it (results arrive
// with the next collection); "live" runs it now at about 3× the cost.
const schema = z.object({
  config_id: z.string().uuid(),
  keyword: z.string().trim().min(1),
  mode: z.enum(["standard", "live"]),
});

export async function POST(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!dataForSeoConfigured()) {
    return NextResponse.json({ error: "DataForSEO isn't connected yet." }, { status: 409 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const admin = createAdminClient();
  const { data: config } = await admin
    .from("local_grid_configs")
    .select("*")
    .eq("id", parsed.data.config_id)
    .maybeSingle();
  if (!config) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!config.keywords.includes(parsed.data.keyword)) {
    return NextResponse.json({ error: "That keyword isn't in this grid's list." }, { status: 400 });
  }
  try {
    const run = parsed.data.mode === "live" ? runLiveScan : startStandardScan;
    const scanId = await run(admin, config as GridConfig, parsed.data.keyword);
    return NextResponse.json({ scan_id: scanId });
  } catch (e) {
    const status = e instanceof DataForSeoError && (e.statusCode === 40200 || e.statusCode === 40210) ? 402 : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });
  }
}
