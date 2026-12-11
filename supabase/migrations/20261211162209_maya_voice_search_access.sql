begin;

alter table public.workspaces alter column assistant_name set default 'MAYA';
update public.workspaces set assistant_name = 'MAYA' where assistant_name = 'JARVIS';
alter table public.memberships drop constraint memberships_role_check;
alter table public.memberships add constraint memberships_role_check
  check (role in ('owner', 'staff', 'viewer', 'customer'));

-- Customer sign-in grants access to the workspace identity and assistant only.
do $$
declare relation text;
begin
  foreach relation in array array['leads', 'messages', 'tasks'] loop
    execute format('drop policy tenant_read on public.%I', relation);
    execute format($policy$
      create policy tenant_read on public.%I for select to authenticated
      using (exists (
        select 1 from public.memberships m
        where m.workspace_id = %I.workspace_id
          and m.user_id = (select auth.uid())
          and m.role in ('owner', 'staff', 'viewer')
      ))
    $policy$, relation, relation);
  end loop;
end $$;

create table public.provider_limits (
  workspace_id uuid references public.workspaces on delete cascade,
  operation text not null check (operation in ('assistant', 'web_search', 'transcribe', 'speak')),
  daily_attempts integer not null check (daily_attempts between 0 and 10000),
  member_attempts_per_minute integer not null check (member_attempts_per_minute between 1 and 60),
  primary key (workspace_id, operation)
);

create table public.provider_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  member_id uuid references auth.users on delete set null,
  operation text not null check (operation in ('assistant', 'web_search', 'transcribe', 'speak')),
  started_at timestamptz not null default clock_timestamp(),
  outcome text not null default 'reserved' check (outcome in ('reserved', 'succeeded', 'failed')),
  units bigint not null default 0 check (units >= 0)
);
create index provider_requests_operation_time
  on public.provider_requests (workspace_id, operation, started_at desc);
create index provider_requests_member_time
  on public.provider_requests (workspace_id, operation, member_id, started_at desc);

alter table public.provider_limits enable row level security;
alter table public.provider_requests enable row level security;
revoke all on public.provider_limits, public.provider_requests from public, anon, authenticated, service_role;
grant select, update (daily_attempts) on public.provider_limits to service_role;
grant select, insert, update (outcome, units) on public.provider_requests to service_role;

create function public.reserve_provider_request(p_workspace uuid, p_member uuid, p_operation text)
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

  -- The quota row serializes reservations for this workspace and operation.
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

create function public.provider_usage(p_workspace uuid, p_member uuid)
returns table (operation text, daily_limit integer, attempts bigint, succeeded bigint, units numeric)
language sql security invoker set search_path = ''
as $$
  select limits.operation, limits.daily_attempts, count(r.id),
    count(r.id) filter (where r.outcome = 'succeeded'), coalesce(sum(r.units), 0)
  from public.provider_limits limits
  left join public.provider_requests r on r.workspace_id = limits.workspace_id
    and r.operation = limits.operation and r.started_at >= date_trunc('day', now(), 'UTC')
  where limits.workspace_id = p_workspace
    and exists (select 1 from public.memberships m where m.workspace_id = p_workspace
      and m.user_id = p_member and m.role = 'owner')
  group by limits.operation, limits.daily_attempts
  order by limits.operation;
$$;

revoke all on function public.reserve_provider_request(uuid, uuid, text), public.provider_usage(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_provider_request(uuid, uuid, text), public.provider_usage(uuid, uuid)
  to service_role;

commit;
