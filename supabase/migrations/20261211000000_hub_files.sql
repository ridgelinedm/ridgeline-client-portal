-- Client Hub Phase 3a: the file library.
--
-- Files live in the private Storage bucket `client-files` under
-- "<workspace_id>/<item_id>/v<version>-<name>". The app never exposes the
-- bucket directly: the server checks access, then issues short-lived signed
-- URLs for uploads and downloads (service role, after the gate). The storage
-- policy below is defense in depth: members can read their own workspace's
-- objects and nothing else, and nobody can write without a signed URL.
--
-- Tables:
--   file_folders   one level of folders per workspace; is_client_uploads marks
--                  the "Uploads from you" folder clients may upload into
--   file_items     a file (current version) or a saved link
--   file_versions  every uploaded version of a file
--   file_activity  uploads, views, downloads, renames, moves, deletes
--                  (server-only: RLS on, no policy)

-- ─── Bucket ─────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('client-files', 'client-files', false, 52428800) -- 50 MB
on conflict (id) do update set public = false;

create policy "members read client-files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'client-files'
    and (storage.foldername(name))[1] in (
      select workspace_id::text from public.workspace_members where user_id = auth.uid()
    )
  );

-- ─── Workspace setting ──────────────────────────────────────────────────────
alter table workspaces
  add column if not exists client_uploads_enabled boolean not null default false;

-- ─── Tables ─────────────────────────────────────────────────────────────────
create table if not exists file_folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  is_client_uploads boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists file_folders_workspace_idx on file_folders (workspace_id);
-- At most one "Uploads from you" folder per workspace.
create unique index if not exists file_folders_one_uploads_idx
  on file_folders (workspace_id) where is_client_uploads;

create table if not exists file_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  folder_id uuid references file_folders(id) on delete set null, -- null = top level
  kind text not null check (kind in ('file', 'link')),
  name text not null check (length(trim(name)) > 0),
  -- file
  storage_path text,
  size_bytes bigint,
  mime_type text,
  version integer not null default 1,
  -- link
  url text,
  -- who + when
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_by_client boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (kind = 'file' and storage_path is not null and url is null)
    or (kind = 'link' and url is not null and storage_path is null)
  )
);
create index if not exists file_items_workspace_folder_idx on file_items (workspace_id, folder_id);

create table if not exists file_versions (
  item_id uuid not null references file_items(id) on delete cascade,
  version integer not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  storage_path text not null,
  size_bytes bigint,
  mime_type text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (item_id, version)
);

create table if not exists file_activity (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  item_id uuid references file_items(id) on delete set null,
  item_name text not null, -- kept so the log survives deletes
  action text not null check (action in ('upload', 'new_version', 'link_add', 'view', 'download', 'open_link', 'rename', 'move', 'delete')),
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  is_agency boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists file_activity_workspace_idx on file_activity (workspace_id, created_at desc);

-- ─── RLS ────────────────────────────────────────────────────────────────────
alter table file_folders  enable row level security;
alter table file_items    enable row level security;
alter table file_versions enable row level security;
alter table file_activity enable row level security; -- no policy: server only

create policy "members read file_folders"
  on file_folders for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));
create policy "members read file_items"
  on file_items for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));
create policy "members read file_versions"
  on file_versions for select
  using (workspace_id in (select workspace_id from workspace_members where user_id = auth.uid()));
