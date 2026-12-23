-- Keep DataForSEO spend away from clients.
--
-- Clients can read their own complete scans through RLS, which until now
-- included every column, so a client could query cost_usd (and error, which
-- can mention the account balance) directly. RLS filters rows, not columns,
-- so this switches local_grid_scans to column-level SELECT grants: signed-in
-- users get every column except cost_usd and error. The service role (admin
-- pages, cron) keeps full access. New columns are not granted by default.

revoke select on public.local_grid_scans from anon, authenticated;

grant select (
  id, config_id, workspace_id, keyword, status, mode, grid_size, radius_miles,
  center_lat, center_lng, points_total, points_done, found, arp, atrp, solv,
  found_pct, competitor_metrics, started_at, completed_at
) on public.local_grid_scans to authenticated;
