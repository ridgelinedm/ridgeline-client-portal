// Scan metrics for local search grids (Phase 2a). A rank is the business's
// position in the Maps results at one grid point, or null when it wasn't in
// the results we collected (the top 20).
//
//   ARP   average rank across the points where the business was found
//   ATRP  average rank across all points, counting "not found" as 21
//   SoLV  share of local voice: the share of points ranking 1–3
//   Found the share of points where the business appeared at all

export const NOT_FOUND_RANK = 21;
export const TOP_RESULTS_KEPT = 20;

export type ScanMetrics = {
  points: number;
  found: number;
  arp: number | null;
  atrp: number | null;
  solv: number | null; // 0–1
  foundPct: number | null; // 0–1
};

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function scanMetrics(ranks: (number | null)[]): ScanMetrics {
  const points = ranks.length;
  if (points === 0) {
    return { points: 0, found: 0, arp: null, atrp: null, solv: null, foundPct: null };
  }
  const found = ranks.filter((r): r is number => r != null && r <= TOP_RESULTS_KEPT);
  const top3 = found.filter((r) => r <= 3).length;
  const total = ranks.reduce<number>(
    (sum, r) => sum + (r != null && r <= TOP_RESULTS_KEPT ? r : NOT_FOUND_RANK),
    0,
  );
  return {
    points,
    found: found.length,
    arp: found.length ? round2(found.reduce((a, b) => a + b, 0) / found.length) : null,
    atrp: round2(total / points),
    solv: round2(top3 / points),
    foundPct: round2(found.length / points),
  };
}

// Rank bands for the heatmap: Fern for 1–3 shading to Rust for 11+ or not found.
export type RankBand = "top3" | "top10" | "top20" | "none";
export function rankBand(rank: number | null): RankBand {
  if (rank == null || rank > TOP_RESULTS_KEPT) return "none";
  if (rank <= 3) return "top3";
  if (rank <= 10) return "top10";
  return "top20";
}
