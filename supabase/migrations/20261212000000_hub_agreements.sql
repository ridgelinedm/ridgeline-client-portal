-- Client Hub Phase 3b: proposals, agreements, and statements of work.
--
-- PDFs live in their own private bucket `agreements` with NO storage
-- policies: only the server (service role, after its access checks) can read
-- or sign them, so a client can never fetch a draft directly.
--
-- Click-to-accept: the client types their full name and ticks "I agree". The
-- server records name, user, email, time, IP, user agent, and the SHA-256 of
-- the exact PDF accepted (recomputed from Storage at acceptance and compared
-- with the hash taken at upload).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agreements', 'agreements', false, 26214400, array['application/pdf']) -- 25 MB, PDF only
on conflict (id) do update set public = false;

create table if not exists agreements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('proposal', 'agreement', 'sow')),
  title text not null check (length(trim(title)) > 0),
  message text, -- optional note shown to the client above the document
  storage_path text not null,
  file_name text not null,
  size_bytes bigint,
  sha256 text not null,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'viewed', 'accepted', 'declined')),
  sent_at timestamptz,
  first_viewed_at timestamptz,
  first_viewed_by uuid references auth.users(id) on delete set null,
  declined_at timestamptz,
  decline_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agreements_workspace_idx on agreements (workspace_id, created_at desc);

create table if not exists agreement_acceptances (
  agreement_id uuid primary key references agreements(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  full_name text not null,
  accepted_at timestamptz not null default now(),
  ip text,
  user_agent text,
  pdf_sha256 text not null
);

alter table agreements enable row level security;
alter table agreement_acceptances enable row level security;

-- Clients see documents once they're sent (never drafts) and their own
-- workspace's acceptance records. All writes go through the server.
create policy "members read sent agreements"
  on agreements for select
  using (
    status <> 'draft'
    and workspace_id in (select workspace_id from workspace_members where user_id = auth.uid())
  );
create policy "members read agreement_acceptances"
  on agreement_acceptances for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));
