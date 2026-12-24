-- Client Hub billing archive: invoices and payments per client, with the
-- invoice PDFs in a private bucket. Filled by hand (form, spreadsheet import,
-- PDF upload) for now; `source` and `external_id` let a later QuickBooks sync
-- update the same rows instead of duplicating them.
--
-- Clients read their own workspace's rows (membership policy). All writes go
-- through the server (service role after an agency-admin check). The `billing`
-- bucket has NO storage policies: the server signs short-lived download URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('billing', 'billing', false, 26214400, array['application/pdf']) -- 25 MB, PDF only
on conflict (id) do update set public = false;

create table if not exists public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  number text not null check (length(trim(number)) > 0),
  issued_on date not null,
  due_on date,
  amount_cents bigint not null check (amount_cents >= 0),
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  status text not null default 'open' check (status in ('open', 'paid', 'void')),
  paid_on date,
  memo text,
  pdf_path text,
  pdf_name text,
  source text not null default 'manual' check (source in ('manual', 'quickbooks')),
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number)
);
create index if not exists billing_invoices_ws_idx on public.billing_invoices (workspace_id, issued_on desc);
create unique index if not exists billing_invoices_external_idx
  on public.billing_invoices (workspace_id, source, external_id) where external_id is not null;

create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  paid_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  method text,
  reference text not null default '', -- check number, transaction id, or memo; '' when none
  invoice_number text,                -- the invoice it paid, when known
  source text not null default 'manual' check (source in ('manual', 'quickbooks')),
  external_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id, paid_on, amount_cents, reference) -- re-importing the same spreadsheet doesn't duplicate
);
create index if not exists billing_payments_ws_idx on public.billing_payments (workspace_id, paid_on desc);
create unique index if not exists billing_payments_external_idx
  on public.billing_payments (workspace_id, source, external_id) where external_id is not null;

alter table public.billing_invoices enable row level security;
alter table public.billing_payments enable row level security;

create policy "members read billing_invoices"
  on public.billing_invoices for select
  using (workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid()));
create policy "members read billing_payments"
  on public.billing_payments for select
  using (workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid()));

revoke insert, update, delete on public.billing_invoices, public.billing_payments from anon, authenticated;
