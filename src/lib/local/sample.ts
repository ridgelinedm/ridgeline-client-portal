import { gridPoints } from "./geo";
import { scanMetrics } from "./metrics";
import { competitorMetrics, type TopResult } from "./competitors";
import type { GridConfig, GridPointRow, GridScan } from "./types";

// Sample scans for previewing the Local pages before DataForSEO is funded.
// Generated in memory (never stored), deterministic for a given config, and
// shown only to agency admins with ?sample=1, under a "Sample data" banner.

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

const SAMPLE_COMPETITORS = [
  "Competitor A",
  "Competitor B",
  "Competitor C",
  "Competitor D",
  "Competitor E",
  "Competitor F",
  "Competitor G",
  "Competitor H",
  "Competitor I",
  "Competitor J",
  "Competitor K",
  "Competitor L",
  "Competitor M",
  "Competitor N",
  "Competitor O",
  "Competitor P",
  "Competitor Q",
  "Competitor R",
  "Competitor S",
  "Competitor T",
  "Competitor U",
  "Competitor V",
];

export const SAMPLE_CENTER = { lat: 34.8526, lng: -82.394 }; // Greenville, SC

export function sampleConfig(workspaceId: string, name: string): GridConfig {
  return {
    id: "sample",
    workspace_id: workspaceId,
    label: "Main location",
    business_name: name,
    place_id: null,
    cid: null,
    center_lat: SAMPLE_CENTER.lat,
    center_lng: SAMPLE_CENTER.lng,
    grid_size: 7,
    radius_miles: 3,
    keywords: ["seo company", "digital marketing agency", "web design"],
    schedule: "weekly",
    competitors: [{ name: "Competitor A" }, { name: "Competitor B" }],
    language_code: "en",
    enabled: true,
    next_run_at: null,
  };
}

// `weeks` weekly scans per keyword, the newest a few days ago, trending better.
export function sampleScans(config: GridConfig, weeks = 8) {
  const scans: GridScan[] = [];
  const points: Record<string, GridPointRow[]> = {};
  const half = (config.grid_size - 1) / 2;
  const now = Date.now();
  for (const keyword of config.keywords) {
    for (let w = weeks - 1; w >= 0; w--) {
      const id = `sample-${hash(keyword)}-${w}`;
      const rand = rng(hash(`${config.id}|${keyword}|${w}`));
      const improvement = (weeks - 1 - w) * 0.7; // later scans rank better
      const kwPenalty = (hash(keyword) % 4) * 1.5;
      const grid = gridPoints({ lat: config.center_lat, lng: config.center_lng }, config.grid_size, Number(config.radius_miles));
      const rows: GridPointRow[] = grid.map((g) => {
        const dist = Math.hypot(g.row - half, g.col - half) / Math.max(half, 1); // 0 centre … ~1.4 corner
        const base = 1 + dist * 15 + kwPenalty - improvement + (rand() - 0.5) * 6;
        const clientRank = base > 20.5 ? null : Math.max(1, Math.round(base));
        const top: TopResult[] = [];
        const names = [...SAMPLE_COMPETITORS].sort(() => rand() - 0.5);
        let n = 0;
        for (let rank = 1; rank <= 20; rank++) {
          if (rank === clientRank) {
            top.push({ rank, title: config.business_name, rating: 4.9, votes: 48, category: "Marketing agency" });
          } else {
            const title = names[n++ % names.length];
            top.push({
              rank,
              title,
              rating: Math.round((3.8 + (hash(title) % 12) / 10) * 10) / 10,
              votes: 10 + (hash(title) % 300),
              category: "Marketing agency",
            });
          }
        }
        return { ...g, rank: clientRank, top_results: top, done: true };
      });
      const m = scanMetrics(rows.map((r) => r.rank));
      const startedAt = new Date(now - (w * 7 + 3) * 86400000).toISOString();
      scans.push({
        id,
        config_id: config.id,
        keyword,
        status: "complete",
        mode: "standard",
        grid_size: config.grid_size,
        radius_miles: Number(config.radius_miles),
        center_lat: config.center_lat,
        center_lng: config.center_lng,
        points_total: rows.length,
        points_done: rows.length,
        found: m.found,
        arp: m.arp,
        atrp: m.atrp,
        solv: m.solv,
        found_pct: m.foundPct,
        competitor_metrics: competitorMetrics(rows, { name: config.business_name }, config.competitors),
        cost_usd: 0,
        error: null,
        started_at: startedAt,
        completed_at: startedAt,
      });
      points[id] = rows;
    }
  }
  return { scans, points };
}
