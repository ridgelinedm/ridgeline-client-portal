-- Client email notices (Phase 5): monthly report ready, and a morning digest
-- of new files. One row per notice actually sent, so a re-run never sends the
-- same notice twice. Server only: RLS on, no policy (read with the service role).

alter table public.workspaces
  add column if not exists notify_clients boolean not null default true;

create table if not exists public.hub_notices (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('monthly_report', 'files_to_client', 'files_to_agency')),
  period text not null,          -- yyyy-MM for monthly_report, yyyy-MM-dd (UTC run date) for digests
  window_end timestamptz,        -- digests: activity up to here is covered
  recipients integer not null,
  items integer not null default 0,
  sent_at timestamptz not null default now(),
  unique (workspace_id, kind, period)
);
create index if not exists hub_notices_workspace_idx on public.hub_notices (workspace_id, sent_at desc);

alter table public.hub_notices enable row level security;
revoke all on public.hub_notices from anon, authenticated;
