import type { TopResult } from "@/lib/local/competitors";
import { TOP_RESULTS_KEPT } from "@/lib/local/metrics";

// Google Maps SERP (serp/google/maps). Request builder and result parser.

export const MAPS_ENDPOINT = "serp/google/maps";

// Map zoom for a grid point, from the spacing between points. Tighter grids
// search a smaller area around each point.
export function zoomForSpacing(spacingMiles: number) {
  if (spacingMiles <= 0.5) return 15;
  if (spacingMiles <= 1.5) return 14;
  if (spacingMiles <= 3) return 13;
  return 12;
}

export type MapsTaskInput = {
  keyword: string;
  lat: number;
  lng: number;
  zoom: number;
  language_code: string;
  tag?: string;
};

export function mapsTask(t: MapsTaskInput) {
  return {
    keyword: t.keyword.replace(/%/g, "%25").replace(/\+/g, "%2B"),
    location_coordinate: `${t.lat.toFixed(7)},${t.lng.toFixed(7)},${t.zoom}z`,
    language_code: t.language_code,
    device: "mobile",
    os: "android",
    depth: TOP_RESULTS_KEPT, // billed per 100, so 20 costs the same as 100
    ...(t.tag ? { tag: t.tag } : {}),
  };
}

type MapsItem = {
  type?: string;
  rank_group?: number;
  rank_absolute?: number;
  title?: string;
  place_id?: string | null;
  cid?: string | number | null;
  domain?: string | null;
  address?: string | null;
  category?: string | null;
  rating?: { value?: number | null; votes_count?: number | null } | null;
};

export type MapsResult = { items?: MapsItem[] | null; keyword?: string };

// The organic Maps listings (paid items dropped), ranked 1..n in order, top 20.
export function parseMapsResult(result: MapsResult[] | null | undefined): TopResult[] {
  const items = (result?.[0]?.items ?? []).filter((i) => i && i.type === "maps_search" && i.title);
  items.sort((a, b) => (a.rank_group ?? a.rank_absolute ?? 0) - (b.rank_group ?? b.rank_absolute ?? 0));
  return items.slice(0, TOP_RESULTS_KEPT).map((i, idx) => ({
    rank: i.rank_group ?? idx + 1,
    title: i.title!,
    place_id: i.place_id ?? null,
    cid: i.cid != null ? String(i.cid) : null,
    rating: i.rating?.value != null ? Number(i.rating.value) : null,
    votes: i.rating?.votes_count ?? null,
    category: i.category ?? null,
    address: i.address ?? null,
    domain: i.domain ?? null,
  }));
}
