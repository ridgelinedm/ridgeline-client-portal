import type { SupabaseClient } from "@supabase/supabase-js";
import type { GridConfig, GridPointRow, GridScan } from "./types";
import { sampleConfig, sampleScans } from "./sample";

// Loaders for the Local pages. Reads go through the caller's client (RLS for
// clients, the service role for admins after isAgencyAdmin). Clients only see
// complete scans (RLS), so the client page asks for those explicitly too.

const CONFIG_COLS =
  "id, workspace_id, label, business_name, place_id, cid, center_lat, center_lng, grid_size, radius_miles, keywords, schedule, competitors, language_code, enabled, next_run_at";
// cost_usd and error aren't granted to clients (column-level grants in
// 20261223010000_hub_local_scan_cost_private.sql): only the service role can
// read them, so only admin pages ask for them (withCost).
const SCAN_COLS =
  "id, config_id, keyword, status, mode, grid_size, radius_miles, center_lat, center_lng, points_total, points_done, found, arp, atrp, solv, found_pct, competitor_metrics, started_at, completed_at";
const ADMIN_SCAN_COLS = `${SCAN_COLS}, cost_usd, error`;

function num<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const out = { ...row };
  for (const k of keys) if (out[k] != null) (out as Record<string, unknown>)[k as string] = Number(out[k]);
  return out;
}

export async function loadConfigs(supabase: SupabaseClient, workspaceId: string): Promise<GridConfig[]> {
  const { data } = await supabase
    .from("local_grid_configs")
    .select(CONFIG_COLS)
    .eq("workspace_id", workspaceId)
    .order("created_at");
  return (data ?? []).map((c) => num(c, ["radius_miles"]) as unknown as GridConfig);
}

export async function loadScans(
  supabase: SupabaseClient,
  configId: string,
  opts: { completeOnly: boolean; limit?: number; withCost?: boolean },
): Promise<GridScan[]> {
  let q = supabase
    .from("local_grid_scans")
    .select((opts.withCost ? ADMIN_SCAN_COLS : SCAN_COLS) as string)
    .eq("config_id", configId)
    .order("started_at", { ascending: false })
    .limit(opts.limit ?? 200);
  if (opts.completeOnly) q = q.eq("status", "complete");
  const { data } = await q;
  return (data ?? []).map(
    (s) => num(s as unknown as Record<string, unknown>, ["radius_miles", "arp", "atrp", "solv", "found_pct", "cost_usd"]) as unknown as GridScan,
  );
}

export async function loadPoints(supabase: SupabaseClient, scanId: string): Promise<GridPointRow[]> {
  const { data } = await supabase
    .from("local_grid_points")
    .select("row, col, lat, lng, rank, top_results, done")
    .eq("scan_id", scanId)
    .order("row")
    .order("col");
  return (data ?? []) as GridPointRow[];
}

// Everything the client Local page needs, from the database or (admins with
// ?sample=1) from the in-memory sample generator.
export async function loadLocalView(
  supabase: SupabaseClient,
  workspace: { id: string; name: string },
  sp: Record<string, string | undefined>,
  useSample: boolean,
) {
  let configs: GridConfig[];
  let scansFor: (configId: string) => Promise<GridScan[]>;
  let pointsFor: (scanId: string) => Promise<GridPointRow[]>;

  if (useSample) {
    const cfg = sampleConfig(workspace.id, workspace.name);
    const sample = sampleScans(cfg);
    configs = [cfg];
    scansFor = async () => [...sample.scans].sort((a, b) => b.started_at.localeCompare(a.started_at));
    pointsFor = async (id) => sample.points[id] ?? [];
  } else {
    configs = await loadConfigs(supabase, workspace.id);
    scansFor = (id) => loadScans(supabase, id, { completeOnly: true });
    pointsFor = (id) => loadPoints(supabase, id);
  }

  const config = configs.find((c) => c.id === sp.grid) ?? configs[0] ?? null;
  if (!config) return { configs, config: null } as const;

  const scans = await scansFor(config.id);
  const keywordsWithScans = config.keywords.filter((k) => scans.some((s) => s.keyword === k));
  const keyword =
    (sp.kw && config.keywords.includes(sp.kw) ? sp.kw : null) ?? keywordsWithScans[0] ?? config.keywords[0] ?? null;
  const kwScans = scans.filter((s) => s.keyword === keyword); // newest first
  const scan = kwScans.find((s) => s.id === sp.scan) ?? kwScans[0] ?? null;
  const prev = scan ? kwScans[kwScans.indexOf(scan) + 1] ?? null : null;
  const compare = sp.cmp ? kwScans.find((s) => s.id === sp.cmp && s.id !== scan?.id) ?? null : null;
  const [points, comparePoints] = await Promise.all([
    scan ? pointsFor(scan.id) : Promise.resolve([]),
    compare ? pointsFor(compare.id) : Promise.resolve(null),
  ]);
  return { configs, config, keyword, kwScans, scan, prev, compare, points, comparePoints } as const;
}
