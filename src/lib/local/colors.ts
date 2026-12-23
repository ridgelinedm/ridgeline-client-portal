import { BRAND } from "@/lib/brand";
import { TOP_RESULTS_KEPT } from "./metrics";

// Heatmap colours: Fern for ranks 1–3, shading through to Rust by 11, and a
// deeper Rust for 11–20 and not found.

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `rgb(${c(r1, r2)}, ${c(g1, g2)}, ${c(b1, b2)})`;
}

const MID = "#B8962E"; // ochre between Fern and Rust, for ranks around 6–7

export function rankColor(rank: number | null): string {
  if (rank == null || rank > TOP_RESULTS_KEPT) return "#7A2E10";
  if (rank <= 3) return BRAND.fern;
  if (rank <= 7) return mix(BRAND.fern, MID, (rank - 3) / 4);
  if (rank <= 10) return mix(MID, BRAND.rust, (rank - 7) / 3);
  return BRAND.rust;
}

export function rankLabel(rank: number | null): string {
  return rank == null || rank > TOP_RESULTS_KEPT ? "20+" : String(rank);
}

export const LEGEND = [
  { label: "1–3", color: rankColor(1) },
  { label: "4–7", color: rankColor(5) },
  { label: "8–10", color: rankColor(9) },
  { label: "11–20", color: rankColor(15) },
  { label: "Not in top 20", color: rankColor(null) },
];
