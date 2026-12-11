-- Applies to an isolated local PostgreSQL database after baseline and MAYA migration.
begin;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000011'),
  ('00000000-0000-4000-8000-000000000012'),
  ('00000000-0000-4000-8000-000000000013'),
  ('00000000-0000-4000-8000-000000000014');
insert into public.workspaces (id, name, modules) values
  ('00000000-0000-4000-8000-000000000001', 'Synthetic A', array['voice','customer_voice','web_search','inbox','crm','tasks']),
  ('00000000-0000-4000-8000-000000000002', 'Synthetic B', array['voice','inbox']);
insert into public.memberships (workspace_id, user_id, role) values
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','owner'),
  ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','owner'),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013','customer'),
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014','viewer');
insert into public.messages (workspace_id, external_id, channel, sender, body, direction) values
  ('00000000-0000-4000-8000-000000000001','same-id','WhatsApp','Synthetic A','Private A','in'),
  ('00000000-0000-4000-8000-000000000002','same-id','WhatsApp','Synthetic B','Private B','in');
insert into public.leads (workspace_id, name, channel, requirement) values
  ('00000000-0000-4000-8000-000000000001','Synthetic A','WhatsApp','Private A'),
  ('00000000-0000-4000-8000-000000000002','Synthetic B','WhatsApp','Private B');
insert into public.tasks (workspace_id, title) values
  ('00000000-0000-4000-8000-000000000001','Private A'),
  ('00000000-0000-4000-8000-000000000002','Private B');
insert into public.provider_limits values
  ('00000000-0000-4000-8000-000000000001','assistant',2,1),
  ('00000000-0000-4000-8000-000000000001','transcribe',1,1),
  ('00000000-0000-4000-8000-000000000002','assistant',2,2);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
do $$
begin
  if (select count(*) from public.workspaces) <> 1 or (select max(body) from public.messages) <> 'Private A'
    or (select max(requirement) from public.leads) <> 'Private A'
    or (select max(title) from public.tasks) <> 'Private A' then
    raise exception 'Owner A tenant isolation failed';
  end if;
  update public.messages set read = true where workspace_id = '00000000-0000-4000-8000-000000000002';
  if found then raise exception 'Owner A updated B message'; end if;
  update public.messages set read = true where workspace_id = '00000000-0000-4000-8000-000000000001';
  if not found then raise exception 'Owner lost authorized mutation'; end if;
  begin
    update public.messages set body = 'Unauthorized column change';
    raise exception 'Restricted column updated';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.reserve_provider_request('00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000011', 'assistant');
    raise exception 'Browser role executed service RPC';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000012', true);
do $$
begin
  if (select max(body) from public.messages) <> 'Private B' or (select count(*) from public.messages) <> 1
    or (select count(*) from public.memberships) <> 1 then
    raise exception 'Owner B tenant isolation failed';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000013', true);
do $$
begin
  if (select count(*) from public.workspaces) <> 1 or exists (select 1 from public.messages)
    or exists (select 1 from public.leads) or exists (select 1 from public.tasks) then
    raise exception 'Customer read business operations data';
  end if;
  begin
    insert into public.tasks (workspace_id, title) values ('00000000-0000-4000-8000-000000000001','Denied');
    raise exception 'Customer created a task';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000014', true);
do $$
begin
  if (select count(*) from public.messages) <> 1 then raise exception 'Viewer lost read access'; end if;
  update public.messages set read = false;
  if found then raise exception 'Viewer changed message'; end if;
end $$;

set local role service_role;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-000000000001';
  b constant uuid := '00000000-0000-4000-8000-000000000002';
  owner_a constant uuid := '00000000-0000-4000-8000-000000000011';
  owner_b constant uuid := '00000000-0000-4000-8000-000000000012';
  customer_a constant uuid := '00000000-0000-4000-8000-000000000013';
  receipt jsonb;
begin
  if public.reserve_provider_request(a, owner_b, 'assistant')->>'status' <> 'denied'
    or public.reserve_provider_request(a, customer_a, 'web_search')->>'status' <> 'denied'
    or public.reserve_provider_request(b, owner_b, 'web_search')->>'status' <> 'denied'
    or public.reserve_provider_request(a, owner_a, 'speak')->>'status' <> 'unconfigured' then
    raise exception 'Quota reservation escaped role or module checks';
  end if;
  receipt := public.reserve_provider_request(a, owner_a, 'assistant');
  if receipt->>'status' <> 'reserved' then raise exception 'First reservation denied: %', receipt; end if;
  update public.provider_requests set outcome = 'succeeded', units = 54 where id = (receipt->>'id')::uuid;
  if public.reserve_provider_request(a, owner_a, 'assistant')->>'status' <> 'limited'
    or public.reserve_provider_request(a, customer_a, 'assistant')->>'status' <> 'reserved'
    or public.reserve_provider_request(a, customer_a, 'assistant')->>'status' <> 'limited'
    or public.reserve_provider_request(b, owner_b, 'assistant')->>'status' <> 'reserved' then
    raise exception 'Usage caps were bypassed or leaked between tenants';
  end if;
  if (select attempts from public.provider_usage(a, owner_a) where operation = 'assistant') <> 2
    or (select units from public.provider_usage(a, owner_a) where operation = 'assistant') <> 54
    or exists (select 1 from public.provider_usage(a, customer_a))
    or exists (select 1 from public.provider_usage(b, owner_a)) then
    raise exception 'Usage reporting permissions or aggregation failed';
  end if;
end $$;
rollback;
