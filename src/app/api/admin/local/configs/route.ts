import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAgencyAdminRequest } from "@/lib/auth/admin";
import { nextRunAt } from "@/lib/local/scan";

// Local grid setup (Phase 2a): create, update, and delete a workspace's grid
// configs. Agency admins only.

const optionalId = z
  .string()
  .trim()
  .max(200)
  .transform((s) => (s === "" ? null : s))
  .nullable()
  .optional();

const competitor = z.object({
  name: z.string().trim().min(1).max(200),
  place_id: optionalId,
  cid: optionalId.refine((v) => !v || /^\d+$/.test(v), "A CID is digits only"),
});

const fields = {
  label: z.string().trim().min(1).max(100),
  business_name: z.string().trim().min(1, "Business name is required").max(200),
  place_id: optionalId,
  cid: optionalId.refine((v) => !v || /^\d+$/.test(v), "A CID is digits only"),
  center_lat: z.coerce.number().min(-90).max(90),
  center_lng: z.coerce.number().min(-180).max(180),
  grid_size: z.coerce.number().refine((n) => [5, 7, 9].includes(n), "Grid size must be 5, 7, or 9"),
  radius_miles: z.coerce.number().gt(0).max(50),
  keywords: z
    .array(z.string().trim().min(1).max(200))
    .max(20, "Up to 20 keywords")
    .transform((ks) => [...new Set(ks)]),
  schedule: z.enum(["weekly", "biweekly", "monthly", "manual"]),
  competitors: z.array(competitor).max(10, "Up to 10 tracked competitors"),
  language_code: z.string().trim().min(2).max(10).default("en"),
  enabled: z.boolean(),
};

const createSchema = z.object({ workspace_id: z.string().uuid(), ...fields });
const updateSchema = z.object({ id: z.string().uuid() }).extend(
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()])) as {
    [K in keyof typeof fields]: z.ZodOptional<(typeof fields)[K]>;
  },
);

function bad(error: z.ZodError) {
  return NextResponse.json({ error: error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
}

export async function POST(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const admin = createAdminClient();
  const row = {
    ...parsed.data,
    // First scheduled scan runs at the next daily job.
    next_run_at: parsed.data.schedule === "manual" ? null : new Date().toISOString(),
  };
  const { data, error } = await admin.from("local_grid_configs").insert(row).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: data.id });
}

export async function PATCH(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const { id, ...patch } = parsed.data;
  const admin = createAdminClient();
  const { data: current } = await admin
    .from("local_grid_configs")
    .select("schedule, next_run_at")
    .eq("id", id)
    .maybeSingle();
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const update: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
  if (patch.schedule && patch.schedule !== current.schedule) {
    // Re-time the next run from the last scan, so switching monthly to weekly
    // takes effect now instead of after the old monthly date. A date already
    // past means due: the next daily job starts it.
    if (patch.schedule === "manual") {
      update.next_run_at = null;
    } else {
      const { data: last } = await admin
        .from("local_grid_scans")
        .select("started_at")
        .eq("config_id", id)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const next = last ? nextRunAt(patch.schedule, new Date(last.started_at)) : null;
      update.next_run_at = next && Date.parse(next) > Date.now() ? next : new Date().toISOString();
    }
  }
  const { error } = await admin.from("local_grid_configs").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const admin = createAdminClient();
  const { error } = await admin.from("local_grid_configs").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
