begin;

create table if not exists public.skill_versions (
  skill_id text not null,
  version text not null,
  state text not null check (state in ('published', 'retired')),
  updated_at timestamptz not null default now(),
  primary key (skill_id, version)
);

create table if not exists public.workspace_skills (
  workspace_id uuid not null references public.workspaces on delete cascade,
  skill_id text not null,
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, skill_id)
);

create table if not exists public.skill_executions (
  workspace_id uuid not null references public.workspaces on delete cascade,
  member_id uuid not null references auth.users on delete cascade,
  request_id uuid not null,
  skill_id text not null,
  version text not null,
  input_hash text not null,
  state text not null default 'running' check (state in ('running', 'complete', 'failed')),
  evaluation text,
  estimated_tokens integer not null default 0,
  reserved_cost_micros integer not null default 0,
  actual_tokens integer,
  estimated_cost_micros integer,
  cached_result jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (workspace_id, member_id, request_id)
);

create index if not exists skill_usage_window on public.skill_executions (workspace_id, created_at desc, skill_id);

create table if not exists public.skill_feedback (
  workspace_id uuid not null references public.workspaces on delete cascade,
  member_id uuid not null,
  request_id uuid not null,
  rating text not null check (rating in ('helpful', 'inaccurate', 'needs_context')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, member_id, request_id),
  foreign key (workspace_id, member_id, request_id)
    references public.skill_executions (workspace_id, member_id, request_id) on delete cascade
);

create table if not exists public.skill_briefings (
  workspace_id uuid not null references public.workspaces on delete cascade,
  local_day text not null,
  timezone text not null,
  summary jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, local_day, timezone)
);

create table if not exists public.skill_briefing_schedule (
  workspace_id uuid primary key references public.workspaces on delete cascade,
  next_run_at timestamptz not null default now(),
  failures integer not null default 0,
  last_outcome text not null default 'scheduled' check (last_outcome in ('scheduled', 'ready', 'paused', 'retry', 'failed'))
);

insert into public.skill_briefing_schedule (workspace_id)
  select id from public.workspaces
  on conflict (workspace_id) do nothing;

alter table public.skill_versions enable row level security;
alter table public.workspace_skills enable row level security;
alter table public.skill_executions enable row level security;
alter table public.skill_feedback enable row level security;
alter table public.skill_briefings enable row level security;
alter table public.skill_briefing_schedule enable row level security;

revoke all on public.skill_versions, public.workspace_skills, public.skill_executions,
  public.skill_feedback, public.skill_briefings, public.skill_briefing_schedule
  from public, anon, authenticated, service_role;
grant select on public.skill_versions, public.workspace_skills, public.skill_executions,
  public.skill_feedback, public.skill_briefings to authenticated;
grant all on public.skill_versions, public.workspace_skills, public.skill_executions,
  public.skill_feedback, public.skill_briefings, public.skill_briefing_schedule to service_role;

create policy skill_versions_read on public.skill_versions for select to authenticated using (true);

create policy workspace_skills_read on public.workspace_skills for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = workspace_skills.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff', 'customer')
  ));

create policy skill_executions_read on public.skill_executions for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = skill_executions.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff')
  ));

create policy skill_feedback_read on public.skill_feedback for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = skill_feedback.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff')
  ));

create policy skill_briefings_read on public.skill_briefings for select to authenticated
  using (exists (
    select 1 from public.memberships m
    where m.workspace_id = skill_briefings.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'staff')
  ));

alter table public.provider_limits drop constraint if exists provider_limits_operation_check;
alter table public.provider_limits add constraint provider_limits_operation_check
  check (operation in ('assistant', 'web_search', 'transcribe', 'speak', 'skill_read'));

alter table public.provider_requests drop constraint if exists provider_requests_operation_check;
alter table public.provider_requests add constraint provider_requests_operation_check
  check (operation in ('assistant', 'web_search', 'transcribe', 'speak', 'skill_read'));

insert into public.provider_limits (workspace_id, operation, daily_attempts, member_attempts_per_minute)
  select id, 'skill_read', 30, 3 from public.workspaces
  on conflict (workspace_id, operation) do nothing;

create or replace function public.reserve_provider_request(p_workspace uuid, p_member uuid, p_operation text)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  quota public.provider_limits%rowtype;
  request_id uuid;
  request_time timestamptz;
  start_of_day timestamptz;
begin
  if not exists (
    select 1 from public.memberships m join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = p_workspace and m.user_id = p_member
      and (
        (m.role in ('owner', 'staff') and case p_operation
          when 'assistant' then true
          when 'skill_read' then true
          when 'web_search' then 'web_search' = any(w.modules)
          when 'transcribe' then 'voice' = any(w.modules)
          when 'speak' then 'voice' = any(w.modules)
          else false end)
        or (m.role = 'viewer' and p_operation = 'speak' and 'voice' = any(w.modules))
        or (m.role = 'customer' and 'customer_voice' = any(w.modules)
          and (p_operation = 'assistant' or (p_operation in ('transcribe', 'speak') and 'voice' = any(w.modules))))
      )
  ) then
    return jsonb_build_object('status', 'denied');
  end if;

  select * into quota from public.provider_limits
    where workspace_id = p_workspace and operation = p_operation for update;
  if not found or quota.daily_attempts = 0 then
    return jsonb_build_object('status', 'unconfigured');
  end if;

  request_time := clock_timestamp();
  start_of_day := date_trunc('day', request_time, 'UTC');
  if (
    select count(*) from public.provider_requests
    where workspace_id = p_workspace and operation = p_operation and started_at >= start_of_day
  ) >= quota.daily_attempts or (
    select count(*) from public.provider_requests
    where workspace_id = p_workspace and operation = p_operation and member_id = p_member
      and started_at > request_time - interval '1 minute'
  ) >= quota.member_attempts_per_minute then
    return jsonb_build_object('status', 'limited');
  end if;

  insert into public.provider_requests (workspace_id, member_id, operation, started_at)
    values (p_workspace, p_member, p_operation, request_time) returning id into request_id;
  return jsonb_build_object('status', 'reserved', 'id', request_id);
end $$;

commit;
