import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAgencyAdminRequest } from "@/lib/auth/admin";
import {
  fetchBqDateRange,
  hasBigQueryCredentials,
  isValidBqTarget,
} from "@/lib/connectors/gsc-bigquery";

export const maxDuration = 60;

// Connection check for a workspace's GSC bulk export: confirms the service
// account can query the dataset and reports the first and last export dates
// (the settings page uses them to size a history import).
export async function POST(request: Request) {
  if (!(await isAgencyAdminRequest(request))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = z.object({ workspace_id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  if (!hasBigQueryCredentials()) {
    return NextResponse.json(
      { ok: false, error: "GOOGLE_SERVICE_ACCOUNT_JSON isn't set on the server." },
      { status: 200 },
    );
  }

  const admin = createAdminClient();
  const { data: ws } = await admin
    .from("workspaces")
    .select("bq_project, bq_dataset")
    .eq("id", parsed.data.workspace_id)
    .maybeSingle();
  if (!ws) return NextResponse.json({ error: "workspace not found" }, { status: 404 });

  const target = { project: ws.bq_project ?? "", dataset: ws.bq_dataset ?? "" };
  if (!isValidBqTarget(target)) {
    return NextResponse.json({ ok: false, error: "Save a BigQuery project and dataset first." });
  }

  try {
    const range = await fetchBqDateRange(target);
    if (!range.first) {
      return NextResponse.json({
        ok: false,
        error: "Connected, but the export has no rows yet. The first export usually lands a day or two after setup.",
      });
    }
    return NextResponse.json({ ok: true, ...range });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }
}
