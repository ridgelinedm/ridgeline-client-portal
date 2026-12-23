import { businessKey, isSameBusiness, type BusinessRef } from "./match";
import { scanMetrics, type ScanMetrics } from "./metrics";

// One business as stored in a grid point's top_results.
export type TopResult = {
  rank: number;
  title: string;
  place_id?: string | null;
  cid?: string | null;
  rating?: number | null;
  votes?: number | null;
  category?: string | null;
  address?: string | null;
  domain?: string | null;
};

export type CompetitorMetrics = ScanMetrics & {
  key: string;
  name: string;
  place_id: string | null;
  cid: string | null;
  tracked: boolean;
  rating: number | null;
  votes: number | null;
};

// Competitor metrics on the same grid. Every tracked competitor is included,
// plus the businesses that appear at the most points (up to `autoLimit`),
// excluding the client itself. Ranks come from each point's stored top 20, so
// "not found" means outside the top 20 there, the same rule as the client.
export function competitorMetrics(
  points: { top_results: TopResult[] | null }[],
  client: BusinessRef,
  tracked: BusinessRef[],
  autoLimit = 10,
): CompetitorMetrics[] {
  type Acc = {
    key: string;
    name: string;
    place_id: string | null;
    cid: string | null;
    rating: number | null;
    votes: number | null;
    ranks: (number | null)[];
  };
  const byKey = new Map<string, Acc>();

  points.forEach((p, i) => {
    for (const r of p.top_results ?? []) {
      if (isSameBusiness(client, r)) continue;
      const key = businessKey(r);
      let acc = byKey.get(key);
      if (!acc) {
        acc = {
          key,
          name: r.title,
          place_id: r.place_id ?? null,
          cid: r.cid ?? null,
          rating: r.rating ?? null,
          votes: r.votes ?? null,
          ranks: Array(points.length).fill(null),
        };
        byKey.set(key, acc);
      }
      // keep the best rank if a business shows twice at one point
      const prev = acc.ranks[i];
      acc.ranks[i] = prev == null ? r.rank : Math.min(prev, r.rank);
    }
  });

  const all = [...byKey.values()];
  const trackedRows: CompetitorMetrics[] = tracked.map((t) => {
    const acc = all.find((a) => isSameBusiness(t, { title: a.name, place_id: a.place_id, cid: a.cid }));
    const ranks = acc?.ranks ?? Array(points.length).fill(null);
    return {
      ...scanMetrics(ranks),
      key: acc?.key ?? businessKey({ title: t.name, place_id: t.place_id, cid: t.cid }),
      name: acc?.name ?? t.name,
      place_id: acc?.place_id ?? t.place_id ?? null,
      cid: acc?.cid ?? t.cid ?? null,
      tracked: true,
      rating: acc?.rating ?? null,
      votes: acc?.votes ?? null,
    };
  });
  const trackedKeys = new Set(trackedRows.map((r) => r.key));

  const auto = all
    .filter((a) => !trackedKeys.has(a.key))
    .map((a) => ({ a, m: scanMetrics(a.ranks) }))
    .sort((x, y) => (x.m.atrp ?? 99) - (y.m.atrp ?? 99) || y.m.found - x.m.found)
    .slice(0, autoLimit)
    .map(({ a, m }) => ({
      ...m,
      key: a.key,
      name: a.name,
      place_id: a.place_id,
      cid: a.cid,
      tracked: false,
      rating: a.rating,
      votes: a.votes,
    }));

  return [...trackedRows, ...auto];
}
