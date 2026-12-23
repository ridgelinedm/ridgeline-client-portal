import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAgencyAdminRequest } from "@/lib/auth/admin";
import { dataForSeoConfigured } from "@/lib/dataforseo/client";
import { collectGridResults } from "@/lib/local/scan";

export const maxDuration = 60;

// "Check for results": collect finished standard-queue tasks now instead of
// waiting for the daily job. Fetching results is free.
export async function POST(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!dataForSeoConfigured()) {
    return NextResponse.json({ error: "DataForSEO isn't connected yet." }, { status: 409 });
  }
  try {
    return NextResponse.json(await collectGridResults(createAdminClient()));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
