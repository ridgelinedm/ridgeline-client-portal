import type { CompetitorMetrics, TopResult } from "./competitors";
import type { BusinessRef } from "./match";

export type GridSchedule = "weekly" | "biweekly" | "monthly" | "manual";

export type GridConfig = {
  id: string;
  workspace_id: string;
  label: string;
  business_name: string;
  place_id: string | null;
  cid: string | null;
  center_lat: number;
  center_lng: number;
  grid_size: number;
  radius_miles: number;
  keywords: string[];
  schedule: GridSchedule;
  competitors: BusinessRef[];
  language_code: string;
  enabled: boolean;
  next_run_at: string | null;
};

export type GridScan = {
  id: string;
  config_id: string;
  keyword: string;
  status: "pending" | "complete" | "failed";
  mode: "standard" | "live";
  grid_size: number;
  radius_miles: number;
  center_lat: number;
  center_lng: number;
  points_total: number;
  points_done: number;
  found: number | null;
  arp: number | null;
  atrp: number | null;
  solv: number | null;
  found_pct: number | null;
  competitor_metrics: CompetitorMetrics[] | null;
  cost_usd?: number; // admin loads only (not granted to clients)
  error?: string | null; // admin loads only
  started_at: string;
  completed_at: string | null;
};

export type GridPointRow = {
  row: number;
  col: number;
  lat: number;
  lng: number;
  rank: number | null;
  top_results: TopResult[] | null;
  done: boolean;
};

export const SCHEDULE_DAYS: Record<Exclude<GridSchedule, "manual">, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
};
