-- Apply once to a NEW dedicated Supabase project, after review. No service key in clients.
begin;
create table public.workspaces(id uuid primary key default gen_random_uuid(),name text not null,industry text not null default 'general',timezone text not null default 'America/Toronto',currency text not null default 'CAD',assistant_name text not null default 'JARVIS',modules text[] not null default array['inbox','crm','tasks','voice','ads','email','calendar'],created_at timestamptz not null default now());
create table public.memberships(workspace_id uuid references public.workspaces on delete cascade,user_id uuid references auth.users on delete cascade,role text not null check(role in ('owner','staff','viewer')),primary key(workspace_id,user_id));
create table public.leads(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces on delete cascade,name text not null,channel text not null check(channel in ('WhatsApp','Facebook','Instagram','Email','Phone','Website')),requirement text not null,stage text not null default 'New' check(stage in ('New','Qualified','Quoted','Won','Lost')),score int not null default 0 check(score between 0 and 100),created_at timestamptz not null default now());
create table public.messages(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces on delete cascade,channel text not null check(channel in ('WhatsApp','Facebook','Instagram','Email','Phone','Website')),external_id text not null,sender text not null,body text not null,direction text not null check(direction in ('in','out')),read boolean not null default false,created_at timestamptz not null default now(),unique(workspace_id,channel,external_id));
create table public.tasks(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces on delete cascade,title text not null,due_at timestamptz,done boolean not null default false,created_at timestamptz not null default now());
create index leads_workspace_created on public.leads(workspace_id,created_at desc);
create index messages_workspace_created on public.messages(workspace_id,created_at desc);
create index tasks_workspace_created on public.tasks(workspace_id,created_at desc);
create index memberships_user on public.memberships(user_id);
alter table public.workspaces enable row level security;
alter table public.memberships enable row level security;
alter table public.leads enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
revoke all on public.workspaces,public.memberships,public.leads,public.messages,public.tasks from anon,authenticated;
grant select on public.workspaces,public.memberships,public.leads,public.messages,public.tasks to authenticated;
grant insert(workspace_id,name,channel,requirement,score,stage) on public.leads to authenticated;
grant update(stage) on public.leads to authenticated;
grant update(read) on public.messages to authenticated;
grant insert(workspace_id,title,due_at) on public.tasks to authenticated;
grant update(done) on public.tasks to authenticated;
grant all on public.workspaces,public.memberships,public.leads,public.messages,public.tasks to service_role;
create policy membership_self on public.memberships for select to authenticated using(user_id=(select auth.uid()));
create policy workspace_member on public.workspaces for select to authenticated using(exists(select 1 from public.memberships m where m.workspace_id=workspaces.id and m.user_id=(select auth.uid())));
-- Membership row is only readable by its own user; no recursion. Module checks apply at RLS level for writes.
do $$ declare tbl text; mdl text; begin
  foreach tbl in array array['leads','messages','tasks'] loop
    mdl:=case tbl when 'leads' then 'crm' when 'messages' then 'inbox' else 'tasks' end;
    execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.workspace_id=%I.workspace_id and m.user_id=(select auth.uid())))',tbl,tbl);
    execute format('create policy tenant_update on public.%I for update to authenticated using(exists(select 1 from public.memberships m join public.workspaces w on w.id=m.workspace_id where m.workspace_id=%I.workspace_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''staff'') and %L=any(w.modules))) with check(exists(select 1 from public.memberships m join public.workspaces w on w.id=m.workspace_id where m.workspace_id=%I.workspace_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''staff'') and %L=any(w.modules)))',tbl,tbl,mdl,tbl,mdl);
    if tbl <> 'messages' then
      execute format('create policy tenant_insert on public.%I for insert to authenticated with check(exists(select 1 from public.memberships m join public.workspaces w on w.id=m.workspace_id where m.workspace_id=%I.workspace_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''staff'') and %L=any(w.modules)))',tbl,tbl,mdl);
    end if;
  end loop;
end $$;
commit;
