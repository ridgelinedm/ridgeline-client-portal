import type { SupabaseClient } from "@supabase/supabase-js";
import {
  chunk,
  dfsFetch,
  logUsage,
  pool,
  taskFailed,
  taskPending,
  type DfsTask,
} from "@/lib/dataforseo/client";
import { MAPS_ENDPOINT, mapsTask, parseMapsResult, zoomForSpacing, type MapsResult } from "@/lib/dataforseo/maps";
import { gridPoints, spacingMiles } from "./geo";
import { isSameBusiness, type BusinessRef } from "./match";
import { scanMetrics } from "./metrics";
import { competitorMetrics, type TopResult } from "./competitors";
import { SCHEDULE_DAYS, type GridConfig } from "./types";

// Running local grid scans (Phase 2a). Server-only; every function takes the
// service-role client and is called from a gated admin route or the cron.
//
// Standard scans post one Maps task per grid point and finish over the next
// cron runs (or "Check for results"). Live scans ("scan now") fetch every
// point immediately and cost about 3× more.

const POINT_TARGET = "grid_point";
// Queued tasks older than this are marked failed (results expire after 30
// days; tasks_ready only lists the last 3 days, so task_get is the fallback).
const STALE_AFTER_MS = 4 * 86400000;

type PointTarget = { kind: typeof POINT_TARGET; scan_id: string; row: number; col: number };

async function createScan(admin: SupabaseClient, config: GridConfig, keyword: string, mode: "standard" | "live") {
  const radius = Number(config.radius_miles);
  const points = gridPoints({ lat: config.center_lat, lng: config.center_lng }, config.grid_size, radius);
  const { data: scan, error } = await admin
    .from("local_grid_scans")
    .insert({
      config_id: config.id,
      workspace_id: config.workspace_id,
      keyword,
      mode,
      grid_size: config.grid_size,
      radius_miles: radius,
      center_lat: config.center_lat,
      center_lng: config.center_lng,
      points_total: points.length,
    })
    .select("id")
    .single();
  if (error || !scan) throw new Error(error?.message ?? "Couldn't create the scan");
  const { error: pErr } = await admin.from("local_grid_points").insert(
    points.map((p) => ({ scan_id: scan.id, workspace_id: config.workspace_id, ...p })),
  );
  if (pErr) {
    await admin.from("local_grid_scans").delete().eq("id", scan.id);
    throw new Error(pErr.message);
  }
  return { scanId: scan.id as string, points, zoom: zoomForSpacing(spacingMiles(config.grid_size, radius)) };
}

async function failScan(admin: SupabaseClient, scanId: string, message: string) {
  await admin
    .from("local_grid_scans")
    .update({ status: "failed", error: message.slice(0, 500), completed_at: new Date().toISOString() })
    .eq("id", scanId);
}

// Queue a scan on the standard queue. Returns the scan id.
export async function startStandardScan(admin: SupabaseClient, config: GridConfig, keyword: string) {
  const { scanId, points, zoom } = await createScan(admin, config, keyword, "standard");
  let cost = 0;
  try {
    for (const batch of chunk(points)) {
      const body = batch.map((p) =>
        mapsTask({ keyword, lat: p.lat, lng: p.lng, zoom, language_code: config.language_code, tag: `${scanId}:${p.row}:${p.col}` }),
      );
      const res = await dfsFetch(`${MAPS_ENDPOINT}/task_post`, body);
      cost += res.cost ?? 0;
      await logUsage(admin, {
        workspace_id: config.workspace_id,
        endpoint: MAPS_ENDPOINT,
        method: "task_post",
        tasks: batch.length,
        cost_usd: res.cost ?? 0,
      });
      const rows = (res.tasks ?? []).map((t, i) => {
        const p = batch[i];
        const failed = t.status_code !== 20100;
        return {
          id: t.id,
          workspace_id: config.workspace_id,
          endpoint: MAPS_ENDPOINT,
          target: { kind: POINT_TARGET, scan_id: scanId, row: p.row, col: p.col } satisfies PointTarget,
          status: failed ? "failed" : "queued",
          cost_usd: t.cost ?? 0,
          error: failed ? t.status_message : null,
        };
      });
      if (rows.length) await admin.from("dataforseo_tasks").insert(rows);
      if (rows.some((r) => r.status === "failed")) {
        throw new Error(rows.find((r) => r.status === "failed")!.error ?? "DataForSEO refused a task");
      }
    }
    await admin.from("local_grid_scans").update({ cost_usd: cost }).eq("id", scanId);
  } catch (e) {
    await failScan(admin, scanId, e instanceof Error ? e.message : String(e));
    throw e;
  }
  return scanId;
}

// Run a scan immediately through the live endpoint. Returns the scan id.
export async function runLiveScan(admin: SupabaseClient, config: GridConfig, keyword: string) {
  const { scanId, points, zoom } = await createScan(admin, config, keyword, "live");
  let cost = 0;
  try {
    await pool(points, 10, async (p) => {
      const res = await dfsFetch<MapsResult>(`${MAPS_ENDPOINT}/live/advanced`, [
        mapsTask({ keyword, lat: p.lat, lng: p.lng, zoom, language_code: config.language_code }),
      ]);
      cost += res.cost ?? 0;
      const task = res.tasks?.[0];
      if (!task || taskFailed(task)) throw new Error(task?.status_message ?? "No result from DataForSEO");
      await savePoint(admin, scanId, p.row, p.col, parseMapsResult(task.result), {
        name: config.business_name,
        place_id: config.place_id,
        cid: config.cid,
      });
    });
    await logUsage(admin, {
      workspace_id: config.workspace_id,
      endpoint: MAPS_ENDPOINT,
      method: "live",
      tasks: points.length,
      cost_usd: cost,
    });
    await admin.from("local_grid_scans").update({ cost_usd: cost }).eq("id", scanId);
    await finalizeScan(admin, scanId);
  } catch (e) {
    await failScan(admin, scanId, e instanceof Error ? e.message : String(e));
    throw e;
  }
  return scanId;
}

export function clientRank(top: TopResult[], business: BusinessRef): number | null {
  return top.find((r) => isSameBusiness(business, r))?.rank ?? null;
}

async function savePoint(
  admin: SupabaseClient,
  scanId: string,
  row: number,
  col: number,
  top: TopResult[],
  business: BusinessRef,
) {
  await admin
    .from("local_grid_points")
    .update({ rank: clientRank(top, business), top_results: top, done: true })
    .eq("scan_id", scanId)
    .eq("row", row)
    .eq("col", col);
}

// Compute metrics once every point is in, and mark the scan complete.
export async function finalizeScan(admin: SupabaseClient, scanId: string) {
  const { data: scan } = await admin
    .from("local_grid_scans")
    .select("id, status, points_total, config_id, local_grid_configs(business_name, place_id, cid, competitors)")
    .eq("id", scanId)
    .single();
  if (!scan || scan.status !== "pending") return false;
  const { data: points } = await admin
    .from("local_grid_points")
    .select("rank, top_results, done")
    .eq("scan_id", scanId);
  const done = (points ?? []).filter((p) => p.done);
  await admin.from("local_grid_scans").update({ points_done: done.length }).eq("id", scanId);
  if (done.length < scan.points_total) return false;

  const cfg = (Array.isArray(scan.local_grid_configs) ? scan.local_grid_configs[0] : scan.local_grid_configs) as
    | { business_name: string; place_id: string | null; cid: string | null; competitors: BusinessRef[] }
    | null;
  const m = scanMetrics(done.map((p) => p.rank));
  const comp = cfg
    ? competitorMetrics(done, { name: cfg.business_name, place_id: cfg.place_id, cid: cfg.cid }, cfg.competitors ?? [])
    : [];
  await admin
    .from("local_grid_scans")
    .update({
      status: "complete",
      found: m.found,
      arp: m.arp,
      atrp: m.atrp,
      solv: m.solv,
      found_pct: m.foundPct,
      competitor_metrics: comp,
      completed_at: new Date().toISOString(),
    })
    .eq("id", scanId)
    .eq("status", "pending");
  return true;
}

// Collect finished standard-queue tasks. Uses tasks_ready, then falls back to
// task_get for anything queued long enough that it may have dropped off the
// ready list. Bounded per run so the cron stays inside its time budget.
export async function collectGridResults(admin: SupabaseClient, opts: { maxTasks?: number } = {}) {
  const maxTasks = opts.maxTasks ?? 300;
  const { data: queued } = await admin
    .from("dataforseo_tasks")
    .select("id, target, posted_at")
    .eq("endpoint", MAPS_ENDPOINT)
    .eq("status", "queued")
    .order("posted_at")
    .limit(2000);
  if (!queued?.length) return { collected: 0, failed: 0, scansCompleted: 0 };

  const ready = await dfsFetch<{ id: string }>(`${MAPS_ENDPOINT}/tasks_ready`);
  const readyIds = new Set((ready.tasks?.[0]?.result ?? []).map((r) => r.id));
  const now = Date.now();
  const toFetch = queued
    .filter((t) => readyIds.has(t.id) || now - Date.parse(t.posted_at) > 3600000)
    .slice(0, maxTasks);

  // Cache configs per scan so each point is matched against the right business.
  const scanBiz = new Map<string, BusinessRef | null>();
  async function businessFor(scanId: string) {
    if (!scanBiz.has(scanId)) {
      const { data } = await admin
        .from("local_grid_scans")
        .select("local_grid_configs(business_name, place_id, cid)")
        .eq("id", scanId)
        .maybeSingle();
      const c = data?.local_grid_configs as unknown as { business_name: string; place_id: string | null; cid: string | null } | null;
      scanBiz.set(scanId, c ? { name: c.business_name, place_id: c.place_id, cid: c.cid } : null);
    }
    return scanBiz.get(scanId)!;
  }

  let collected = 0;
  let failed = 0;
  const touched = new Set<string>();
  await pool(toFetch, 10, async (t) => {
    const target = t.target as PointTarget;
    let task: DfsTask<MapsResult> | undefined;
    try {
      task = (await dfsFetch<MapsResult>(`${MAPS_ENDPOINT}/task_get/advanced/${t.id}`)).tasks?.[0];
    } catch (e) {
      task = { id: t.id, status_code: 50000, status_message: e instanceof Error ? e.message : String(e), cost: 0, result: null };
    }
    if (task && taskPending(task)) {
      if (now - Date.parse(t.posted_at) > STALE_AFTER_MS) {
        await markTask(admin, t.id, "failed", "Still queued after 4 days");
        failed++;
      }
      return;
    }
    if (!task || (taskFailed(task) && task.status_code !== 40102)) {
      // Leave transient errors queued until the task is stale.
      if (now - Date.parse(t.posted_at) > STALE_AFTER_MS) {
        await markTask(admin, t.id, "failed", task?.status_message ?? "No result");
        failed++;
      }
      return;
    }
    const biz = await businessFor(target.scan_id);
    if (!biz) {
      await markTask(admin, t.id, "failed", "Scan no longer exists");
      return;
    }
    await savePoint(admin, target.scan_id, target.row, target.col, parseMapsResult(task.result), biz);
    await markTask(admin, t.id, "done", null);
    touched.add(target.scan_id);
    collected++;
  });

  let scansCompleted = 0;
  for (const scanId of touched) if (await finalizeScan(admin, scanId)) scansCompleted++;
  await failStaleScans(admin);
  return { collected, failed, scansCompleted };
}

async function markTask(admin: SupabaseClient, id: string, status: "done" | "failed", error: string | null) {
  await admin
    .from("dataforseo_tasks")
    .update({ status, error, collected_at: new Date().toISOString() })
    .eq("id", id);
}

// A pending scan whose tasks have all settled but isn't complete failed.
async function failStaleScans(admin: SupabaseClient) {
  const { data: pending } = await admin
    .from("local_grid_scans")
    .select("id, started_at")
    .eq("status", "pending")
    .lt("started_at", new Date(Date.now() - STALE_AFTER_MS).toISOString());
  for (const s of pending ?? []) {
    const { count } = await admin
      .from("dataforseo_tasks")
      .select("id", { count: "exact", head: true })
      .eq("status", "queued")
      .contains("target", { scan_id: s.id });
    if (!count) await failScan(admin, s.id, "Some grid points never returned results");
  }
}

export function nextRunAt(schedule: GridConfig["schedule"], from = new Date()): string | null {
  if (schedule === "manual") return null;
  return new Date(from.getTime() + SCHEDULE_DAYS[schedule] * 86400000).toISOString();
}

// Start every scheduled scan that's due (one standard scan per keyword).
export async function runDueGridScans(admin: SupabaseClient) {
  const { data: due } = await admin
    .from("local_grid_configs")
    .select("*")
    .eq("enabled", true)
    .neq("schedule", "manual")
    .lte("next_run_at", new Date().toISOString());
  const started: string[] = [];
  const errors: string[] = [];
  for (const config of (due ?? []) as GridConfig[]) {
    // Advance the schedule first so a failure doesn't re-bill every day.
    await admin.from("local_grid_configs").update({ next_run_at: nextRunAt(config.schedule) }).eq("id", config.id);
    for (const keyword of config.keywords) {
      try {
        started.push(await startStandardScan(admin, config, keyword));
      } catch (e) {
        errors.push(`${config.label} / ${keyword}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return { started: started.length, errors };
}
