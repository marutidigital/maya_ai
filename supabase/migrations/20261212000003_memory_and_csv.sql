begin;

create table if not exists public.workspace_memories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists workspace_memories_recent on public.workspace_memories (workspace_id, created_at desc);

create table if not exists public.workspace_csv_rows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  dataset_name text not null default 'default',
  row_data jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists workspace_csv_rows_recent on public.workspace_csv_rows (workspace_id, created_at desc);

alter table public.workspace_memories enable row level security;
alter table public.workspace_csv_rows enable row level security;

revoke all on public.workspace_memories, public.workspace_csv_rows from public, anon, authenticated, service_role;
grant select on public.workspace_memories, public.workspace_csv_rows to authenticated;
grant all on public.workspace_memories, public.workspace_csv_rows to service_role;

create policy workspace_memories_read on public.workspace_memories for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = workspace_memories.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff', 'viewer')
  ));

create policy workspace_csv_rows_read on public.workspace_csv_rows for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = workspace_csv_rows.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff', 'viewer')
  ));

commit;
