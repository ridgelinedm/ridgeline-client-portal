-- Client Hub Phase 2a: local search grids, plus DataForSEO task and spend
-- tracking shared by the rest of Phase 2.
--
-- Tables:
--   local_grid_configs   one per tracked location: business, centre, grid
--                        size, radius, keywords, schedule, competitors
--   local_grid_scans     one per run and keyword, with ARP/ATRP/SoLV/found
--   local_grid_points    one per grid point in a scan: rank and the top 20
--   dataforseo_tasks     every queued DataForSEO task and where its result
--                        goes (server-only: RLS on, no policy)
--   dataforseo_usage     the cost DataForSEO reported for each call
--                        (server-only: RLS on, no policy)
-- Clients read their own configs, finished scans, and points. All writes go
-- through the service role after an admin or cron gate.

create table if not exists local_grid_configs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  label text not null default 'Main location' check (length(trim(label)) > 0),
  business_name text not null check (length(trim(business_name)) > 0),
  place_id text,
  cid text,
  center_lat double precision not null check (center_lat between -90 and 90),
  center_lng double precision not null check (center_lng between -180 and 180),
  grid_size integer not null default 7 check (grid_size in (5, 7, 9)),
  radius_miles numeric(5,2) not null default 3 check (radius_miles > 0 and radius_miles <= 50),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 20),
  schedule text not null default 'weekly' check (schedule in ('weekly', 'biweekly', 'monthly', 'manual')),
  -- [{ "name": "...", "place_id": "...", "cid": "..." }]
  competitors jsonb not null default '[]'::jsonb check (jsonb_typeof(competitors) = 'array'),
  language_code text not null default 'en',
  enabled boolean not null default true,
  next_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists local_grid_configs_workspace_idx on local_grid_configs (workspace_id);
create index if not exists local_grid_configs_due_idx on local_grid_configs (next_run_at) where enabled;

create table if not exists local_grid_scans (
  id uuid primary key default gen_random_uuid(),
  config_id uuid not null references local_grid_configs(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  keyword text not null,
  status text not null default 'pending' check (status in ('pending', 'complete', 'failed')),
  mode text not null default 'standard' check (mode in ('standard', 'live')),
  -- the grid as it was when the scan ran (configs can change later)
  grid_size integer not null,
  radius_miles numeric(5,2) not null,
  center_lat double precision not null,
  center_lng double precision not null,
  points_total integer not null,
  points_done integer not null default 0,
  found integer,
  arp numeric(5,2),
  atrp numeric(5,2),
  solv numeric(4,2),
  found_pct numeric(4,2),
  -- competitor metrics on the same grid: [{ key, name, place_id, cid, arp, atrp, solv, found }]
  competitor_metrics jsonb,
  cost_usd numeric(10,5) not null default 0,
  error text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists local_grid_scans_config_idx on local_grid_scans (config_id, keyword, started_at desc);
create index if not exists local_grid_scans_pending_idx on local_grid_scans (status) where status = 'pending';

create table if not exists local_grid_points (
  scan_id uuid not null references local_grid_scans(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  row integer not null,
  col integer not null,
  lat double precision not null,
  lng double precision not null,
  rank integer, -- null = not in the top 20
  -- [{ rank, title, place_id, cid, rating, votes, category, address, domain }]
  top_results jsonb,
  done boolean not null default false,
  primary key (scan_id, row, col)
);

create table if not exists dataforseo_tasks (
  id text primary key, -- DataForSEO task id
  workspace_id uuid references workspaces(id) on delete cascade,
  endpoint text not null, -- e.g. serp/google/maps
  -- what the result fills in, e.g. { "kind": "grid_point", "scan_id": "...", "row": 0, "col": 0 }
  target jsonb not null,
  status text not null default 'queued' check (status in ('queued', 'done', 'failed')),
  cost_usd numeric(10,5) not null default 0,
  error text,
  posted_at timestamptz not null default now(),
  collected_at timestamptz
);
create index if not exists dataforseo_tasks_queued_idx on dataforseo_tasks (endpoint, posted_at) where status = 'queued';

create table if not exists dataforseo_usage (
  id bigint generated always as identity primary key,
  workspace_id uuid references workspaces(id) on delete set null,
  endpoint text not null,
  method text not null, -- task_post, task_get, live
  tasks integer not null default 1,
  cost_usd numeric(10,5) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists dataforseo_usage_created_idx on dataforseo_usage (created_at);

-- ─── RLS ────────────────────────────────────────────────────────────────────
alter table local_grid_configs enable row level security;
alter table local_grid_scans enable row level security;
alter table local_grid_points enable row level security;
alter table dataforseo_tasks enable row level security;
alter table dataforseo_usage enable row level security;

create policy "members read grid configs" on local_grid_configs for select to authenticated
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));

create policy "members read finished grid scans" on local_grid_scans for select to authenticated
  using (
    status = 'complete'
    and workspace_id in (select workspace_id from workspace_members where user_id = auth.uid())
  );

create policy "members read grid points" on local_grid_points for select to authenticated
  using (
    workspace_id in (select workspace_id from workspace_members where user_id = auth.uid())
    and exists (select 1 from local_grid_scans s where s.id = scan_id and s.status = 'complete')
  );
-- dataforseo_tasks and dataforseo_usage: no policy (service role only).
