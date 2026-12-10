-- Client Hub Phase 1: reporting.
--
-- 1. Per-workspace config: BigQuery bulk-export location + brand regex.
-- 2. Tables for the GSC bulk export (BigQuery), copied in by the cron so the
--    dashboard never queries BigQuery in the request path.
-- 3. "Unified" views that switch from API data to BigQuery data at each
--    workspace's first BigQuery date. Everything downstream (explorers,
--    reporting, monthly reports) reads these, so the switchover is automatic.
-- 4. RPCs: gsc_site_daily (daily totals + source), gsc_brand_split, and a
--    brand-aware gsc_queries_agg.
--
-- Positions: the export stores zero-based sums (sum_top_position in the site
-- table, sum_position in the URL table), so average position is
-- sum / impressions + 1 — matching what the Search Console UI and API report.

-- ─── 1. Workspace config ────────────────────────────────────────────────────
alter table workspaces
  add column if not exists bq_project text,
  add column if not exists bq_dataset text,
  -- Case-insensitive Postgres regex (~*) matching branded queries, e.g.
  -- 'ridgeline|ridge line'. Null = no branded split.
  add column if not exists brand_regex text;

-- ─── 2. Bulk-export tables ──────────────────────────────────────────────────
-- Site-level daily totals from searchdata_site_impression (search_type WEB),
-- including anonymized queries. anonymized_* = the share Google withholds
-- query text for.
create table if not exists gsc_bq_site_daily (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  date date not null,
  clicks bigint not null default 0,
  impressions bigint not null default 0,
  sum_top_position double precision not null default 0,
  anonymized_clicks bigint not null default 0,
  anonymized_impressions bigint not null default 0,
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, date)
);

-- Named queries per day (searchdata_site_impression, non-anonymized, WEB),
-- summed over country and device. No row limit, unlike the API.
create table if not exists gsc_bq_query_daily (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  date date not null,
  query text not null,
  clicks bigint not null default 0,
  impressions bigint not null default 0,
  sum_top_position double precision not null default 0,
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, date, query)
);

-- Pages per day (searchdata_url_impression, WEB), summed over query, country,
-- and device.
create table if not exists gsc_bq_page_daily (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  date date not null,
  url text not null,
  page_path text generated always as (normalize_page_path(url)) stored,
  clicks bigint not null default 0,
  impressions bigint not null default 0,
  sum_position double precision not null default 0,
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, date, url)
);

alter table gsc_bq_site_daily  enable row level security;
alter table gsc_bq_query_daily enable row level security;
alter table gsc_bq_page_daily  enable row level security;

create policy "members read gsc_bq_site_daily"
  on gsc_bq_site_daily for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));
create policy "members read gsc_bq_query_daily"
  on gsc_bq_query_daily for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));
create policy "members read gsc_bq_page_daily"
  on gsc_bq_page_daily for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));

-- ─── 3. Unified views ───────────────────────────────────────────────────────
-- First and last BigQuery date per workspace (the switchover point).
create or replace view gsc_bq_coverage
with (security_invoker = true) as
select workspace_id, min(date) as first_date, max(date) as last_date
from gsc_bq_site_daily
group by workspace_id;

create or replace view gsc_query_daily_unified
with (security_invoker = true) as
select q.workspace_id, q.date, q.query, q.clicks::bigint as clicks,
       q.impressions::bigint as impressions, q.ctr, q.position, 'api'::text as source
from gsc_query_daily q
where not exists (
  select 1 from gsc_bq_coverage c
  where c.workspace_id = q.workspace_id and q.date >= c.first_date
)
union all
select b.workspace_id, b.date, b.query, b.clicks, b.impressions,
       case when b.impressions > 0 then b.clicks::double precision / b.impressions else 0 end,
       case when b.impressions > 0 then b.sum_top_position / b.impressions + 1 else 0 end,
       'bigquery'::text
from gsc_bq_query_daily b;

create or replace view gsc_page_daily_unified
with (security_invoker = true) as
select p.workspace_id, p.date, p.page, p.page_path, p.clicks::bigint as clicks,
       p.impressions::bigint as impressions, p.ctr, p.position, 'api'::text as source
from gsc_page_daily p
where not exists (
  select 1 from gsc_bq_coverage c
  where c.workspace_id = p.workspace_id and p.date >= c.first_date
)
union all
select b.workspace_id, b.date, b.url, b.page_path, b.clicks, b.impressions,
       case when b.impressions > 0 then b.clicks::double precision / b.impressions else 0 end,
       case when b.impressions > 0 then b.sum_position / b.impressions + 1 else 0 end,
       'bigquery'::text
from gsc_bq_page_daily b;

-- Same columns as before; the GSC side now reads the unified page source.
create or replace view page_metrics_daily
with (security_invoker = true) as
with gsc as (
  select
    workspace_id,
    date,
    page_path,
    sum(clicks)::integer as clicks,
    sum(impressions)::integer as impressions,
    case when sum(impressions) > 0
         then sum(ctr * impressions) / sum(impressions)
         else 0 end as ctr,
    case when sum(impressions) > 0
         then sum(u.position * impressions) / sum(impressions)
         else 0 end as avg_position
  from gsc_page_daily_unified u
  group by workspace_id, date, page_path
),
ga4 as (
  select
    workspace_id,
    date,
    normalize_page_path(page_path) as page_path,
    sum(sessions)::integer as sessions,
    sum(total_users)::integer as total_users,
    sum(engaged_sessions)::integer as engaged_sessions,
    sum(conversions)::integer as conversions
  from ga4_page_daily
  group by workspace_id, date, normalize_page_path(page_path)
)
select
  coalesce(g.workspace_id, a.workspace_id) as workspace_id,
  coalesce(g.date, a.date) as date,
  coalesce(g.page_path, a.page_path) as page_path,
  coalesce(g.clicks, 0) as clicks,
  coalesce(g.impressions, 0) as impressions,
  coalesce(g.ctr, 0) as ctr,
  coalesce(g.avg_position, 0) as avg_position,
  coalesce(a.sessions, 0) as sessions,
  coalesce(a.total_users, 0) as total_users,
  coalesce(a.engaged_sessions, 0) as engaged_sessions,
  coalesce(a.conversions, 0) as conversions
from gsc g
full outer join ga4 a
  on g.workspace_id = a.workspace_id
 and g.date = a.date
 and g.page_path = a.page_path;

-- ─── 4. RPCs ────────────────────────────────────────────────────────────────
-- Daily site totals with their source. API totals come from the legacy
-- metric_snapshots daily rows (property-level, so they include clicks on
-- anonymized queries too).
create or replace function gsc_site_daily(
  p_workspace_id uuid,
  p_start date,
  p_end date
)
returns table (
  date date,
  clicks bigint,
  impressions bigint,
  ctr double precision,
  avg_position double precision,
  source text
)
language sql
stable
security invoker
as $$
  with cov as (
    select coalesce(
      (select c.first_date from gsc_bq_coverage c where c.workspace_id = p_workspace_id),
      'infinity'::date
    ) as first_date
  ),
  api as (
    select
      m.metric_date as date,
      coalesce(max(m.metric_value) filter (where m.metric_key = 'clicks'), 0)::bigint as clicks,
      coalesce(max(m.metric_value) filter (where m.metric_key = 'impressions'), 0)::bigint as impressions,
      coalesce(max(m.metric_value) filter (where m.metric_key = 'position'), 0)::double precision as pos
    from metric_snapshots m, cov
    where m.workspace_id = p_workspace_id
      and m.source = 'gsc'
      and m.dimensions is null
      and m.metric_key in ('clicks', 'impressions', 'position')
      and m.metric_date between p_start and p_end
      and m.metric_date < cov.first_date
    group by m.metric_date
  )
  select a.date, a.clicks, a.impressions,
         case when a.impressions > 0 then a.clicks::double precision / a.impressions else 0 end,
         a.pos, 'api'::text
  from api a
  union all
  select b.date, b.clicks, b.impressions,
         case when b.impressions > 0 then b.clicks::double precision / b.impressions else 0 end,
         case when b.impressions > 0 then b.sum_top_position / b.impressions + 1 else 0 end,
         'bigquery'::text
  from gsc_bq_site_daily b
  where b.workspace_id = p_workspace_id
    and b.date between p_start and p_end
  order by 1;
$$;

-- Branded vs non-branded totals over named queries. Clicks on anonymized
-- queries can't be classified; callers derive them as site total minus both.
create or replace function gsc_brand_split(
  p_workspace_id uuid,
  p_start date,
  p_end date,
  p_regex text
)
returns table (
  branded_clicks bigint,
  branded_impressions bigint,
  branded_queries bigint,
  nonbranded_clicks bigint,
  nonbranded_impressions bigint,
  nonbranded_queries bigint
)
language sql
stable
security invoker
as $$
  with q as (
    select u.query, sum(u.clicks) as clicks, sum(u.impressions) as impressions,
           u.query ~* p_regex as branded
    from gsc_query_daily_unified u
    where u.workspace_id = p_workspace_id
      and u.date between p_start and p_end
    group by u.query
  )
  select
    coalesce(sum(clicks) filter (where branded), 0)::bigint,
    coalesce(sum(impressions) filter (where branded), 0)::bigint,
    count(*) filter (where branded)::bigint,
    coalesce(sum(clicks) filter (where not branded), 0)::bigint,
    coalesce(sum(impressions) filter (where not branded), 0)::bigint,
    count(*) filter (where not branded)::bigint
  from q;
$$;

-- Queries explorer: now reads the unified source and can filter to branded or
-- non-branded queries. New trailing params have defaults, so existing callers
-- (the CSV export) keep working.
drop function if exists gsc_queries_agg(uuid, date, date, date, date, text, text, text, int, int);

create or replace function gsc_queries_agg(
  p_workspace_id uuid,
  p_start date,
  p_end date,
  p_prior_start date,
  p_prior_end date,
  p_search text,
  p_sort text,
  p_dir text,
  p_limit int,
  p_offset int,
  p_brand text default 'all',
  p_brand_regex text default null
)
returns table (
  query text,
  clicks bigint,
  impressions bigint,
  ctr double precision,
  avg_position double precision,
  prior_clicks bigint,
  prior_impressions bigint,
  prior_ctr double precision,
  prior_avg_position double precision,
  total_count bigint
)
language sql
stable
security invoker
as $$
  with src as (
    select u.*
    from gsc_query_daily_unified u
    where u.workspace_id = p_workspace_id
      and (coalesce(p_search, '') = '' or u.query ilike '%' || p_search || '%')
      and (
        coalesce(p_brand, 'all') = 'all'
        or coalesce(p_brand_regex, '') = ''
        or (p_brand = 'branded' and u.query ~* p_brand_regex)
        or (p_brand = 'nonbranded' and u.query !~* p_brand_regex)
      )
  ),
  cur as (
    select
      s.query,
      sum(s.clicks)::bigint as clicks,
      sum(s.impressions)::bigint as impressions,
      case when sum(s.impressions) > 0
           then sum(s.clicks)::double precision / sum(s.impressions) else 0 end as ctr,
      case when sum(s.impressions) > 0
           then sum(s.position * s.impressions) / sum(s.impressions) else 0 end as avg_position
    from src s
    where s.date between p_start and p_end
    group by s.query
  ),
  pri as (
    select
      s.query,
      sum(s.clicks)::bigint as clicks,
      sum(s.impressions)::bigint as impressions,
      case when sum(s.impressions) > 0
           then sum(s.clicks)::double precision / sum(s.impressions) else 0 end as ctr,
      case when sum(s.impressions) > 0
           then sum(s.position * s.impressions) / sum(s.impressions) else 0 end as avg_position
    from src s
    where s.date between p_prior_start and p_prior_end
    group by s.query
  ),
  joined as (
    select
      c.query, c.clicks, c.impressions, c.ctr, c.avg_position,
      coalesce(p.clicks, 0)::bigint as prior_clicks,
      coalesce(p.impressions, 0)::bigint as prior_impressions,
      coalesce(p.ctr, 0) as prior_ctr,
      coalesce(p.avg_position, 0) as prior_avg_position
    from cur c
    left join pri p on p.query = c.query
  )
  select
    j.query, j.clicks, j.impressions, j.ctr, j.avg_position,
    j.prior_clicks, j.prior_impressions, j.prior_ctr, j.prior_avg_position,
    count(*) over () as total_count
  from joined j
  order by
    case when p_sort = 'query'       and p_dir = 'asc'  then j.query end asc,
    case when p_sort = 'query'       and p_dir = 'desc' then j.query end desc,
    case when p_sort = 'clicks'      and p_dir = 'asc'  then j.clicks end asc,
    case when p_sort = 'clicks'      and p_dir = 'desc' then j.clicks end desc,
    case when p_sort = 'impressions' and p_dir = 'asc'  then j.impressions end asc,
    case when p_sort = 'impressions' and p_dir = 'desc' then j.impressions end desc,
    case when p_sort = 'ctr'         and p_dir = 'asc'  then j.ctr end asc,
    case when p_sort = 'ctr'         and p_dir = 'desc' then j.ctr end desc,
    case when p_sort = 'position'    and p_dir = 'asc'  then j.avg_position end asc,
    case when p_sort = 'position'    and p_dir = 'desc' then j.avg_position end desc,
    j.clicks desc
  limit greatest(p_limit, 0)
  offset greatest(p_offset, 0);
$$;

-- Lets the admin API validate a brand pattern with Postgres's own regex
-- engine (which differs from JavaScript's in places) before saving it.
create or replace function is_valid_regex(p text)
returns boolean
language plpgsql
immutable
as $$
begin
  perform '' ~* p;
  return true;
exception when others then
  return false;
end;
$$;
