begin;

create table if not exists public.automation_controls (
  workspace_id uuid primary key references public.workspaces on delete cascade,
  mode text not null default 'assisted' check (mode in ('observe', 'assisted')),
  paused boolean not null default false
);

insert into public.automation_controls (workspace_id)
  select id from public.workspaces
  on conflict (workspace_id) do nothing;

create table if not exists public.followup_proposals (
  workspace_id uuid not null references public.workspaces on delete cascade,
  id uuid not null default gen_random_uuid(),
  request_id uuid not null,
  request_hash text not null,
  lead_id uuid not null references public.leads on delete cascade,
  title text not null,
  due_at timestamptz not null,
  payload_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'needs_info', 'rejected', 'approved', 'cancelled')),
  proposed_by uuid not null references auth.users,
  approved_by uuid references auth.users,
  review_note text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (workspace_id, id),
  unique (workspace_id, request_id)
);

create index if not exists followup_recent on public.followup_proposals (workspace_id, created_at desc, id desc);

create table if not exists public.followup_jobs (
  workspace_id uuid not null references public.workspaces on delete cascade,
  proposal_id uuid not null,
  approved_hash text not null,
  state text not null default 'queued' check (state in ('queued', 'leased', 'retry', 'completed', 'cancelled', 'dead')),
  available_at timestamptz not null,
  lease_id uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  task_id uuid references public.tasks on delete set null,
  result_code text,
  completed_at timestamptz,
  primary key (workspace_id, proposal_id),
  foreign key (workspace_id, proposal_id) references public.followup_proposals (workspace_id, id) on delete cascade
);

create index if not exists followup_claim on public.followup_jobs (state, available_at, lease_until);

create table if not exists public.followup_audit (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces on delete cascade,
  proposal_id uuid,
  actor_id uuid references auth.users on delete set null,
  event text not null,
  payload_hash text,
  created_at timestamptz not null default now()
);

create index if not exists followup_audit_workspace on public.followup_audit (workspace_id, id desc);

alter table public.automation_controls enable row level security;
alter table public.followup_proposals enable row level security;
alter table public.followup_jobs enable row level security;
alter table public.followup_audit enable row level security;

revoke all on public.automation_controls, public.followup_proposals, public.followup_jobs, public.followup_audit
  from public, anon, authenticated, service_role;
grant select on public.automation_controls, public.followup_proposals, public.followup_jobs, public.followup_audit
  to authenticated;
grant all on public.automation_controls, public.followup_proposals, public.followup_jobs, public.followup_audit
  to service_role;
grant usage, select on sequence public.followup_audit_id_seq to service_role;

create policy followup_team_read on public.automation_controls for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = automation_controls.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff')
  ));

create policy followup_proposals_read on public.followup_proposals for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = followup_proposals.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff')
  ));

create policy followup_jobs_read on public.followup_jobs for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = followup_jobs.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff')
  ));

create policy followup_audit_owner_read on public.followup_audit for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = followup_audit.workspace_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  ));

commit;
