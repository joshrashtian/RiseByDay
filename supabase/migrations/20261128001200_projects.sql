-- ---------------------------------------------------------------------------
-- 1200 · Projects (shared lists)
--
-- A project groups tasks and can be shared. Access is decided by
-- project_members, never by projects.owner_id alone: the owner gets a member
-- row (role 'owner') automatically, so every policy has one place to look.
--
--   privacy  'open'    any signed-in user can read it and join as an editor
--            'invite'  only members see it; the owner adds people
--            'closed'  only members see it; no one new can join
--
-- Tasks gain:
--   project_id         which project the task lives in (null = personal).
--                      Separate from parent_id, which still means "subtask of".
--   blocked_by         task ids this task waits on. Not FK-checked (Postgres
--                      can't on array elements): ignore unknown/deleted ids
--                      client-side, and reject cycles client-side.
--   updated_by         who last changed the row, set by the server.
--   server_updated_at  server-assigned delta cursor. updated_at stays
--                      client-owned as the last-write-wins token, but pulls
--                      should page on this column so a collaborator with a
--                      slow clock can't land rows behind your cursor.
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.project_privacy as enum ('open', 'invite', 'closed');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.project_role as enum ('owner', 'editor', 'viewer');
exception when duplicate_object then null;
end $$;

-- ── Tables ────────────────────────────────────────────────────────────────

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid()
                references auth.users (id) on delete cascade,
  name        text not null default '',
  privacy     public.project_privacy not null default 'invite',

  -- { style?: {...} }
  settings    jsonb not null default '{}'::jsonb,
  extensions  jsonb not null default '{}'::jsonb,

  deadline    timestamptz,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,

  constraint projects_settings_is_object   check (jsonb_typeof(settings) = 'object'),
  constraint projects_extensions_is_object check (jsonb_typeof(extensions) = 'object')
);

create table if not exists public.project_members (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        public.project_role not null default 'editor',
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists project_members_user_idx
  on public.project_members (user_id);

drop trigger if exists projects_touch_updated_at on public.projects;
create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

-- ── Task columns ──────────────────────────────────────────────────────────

alter table public.tasks add column if not exists project_id uuid
  references public.projects (id) on delete cascade;
alter table public.tasks add column if not exists blocked_by uuid[] not null default '{}';
alter table public.tasks add column if not exists updated_by uuid
  references auth.users (id) on delete set null;
alter table public.tasks add column if not exists server_updated_at timestamptz
  not null default clock_timestamp();

do $$ begin
  alter table public.tasks
    add constraint tasks_not_blocked_by_self check (not (id = any (blocked_by)));
exception when duplicate_object then null;
end $$;

create index if not exists tasks_project_cursor_idx
  on public.tasks (project_id, server_updated_at)
  where project_id is not null;

create index if not exists tasks_user_cursor_idx
  on public.tasks (user_id, server_updated_at);

create index if not exists tasks_blocked_by_idx
  on public.tasks using gin (blocked_by);

create or replace function public.tasks_stamp_server_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_updated_at := clock_timestamp();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

drop trigger if exists tasks_stamp_server_fields on public.tasks;
create trigger tasks_stamp_server_fields
  before insert or update on public.tasks
  for each row execute function public.tasks_stamp_server_fields();

-- ── Membership helpers ────────────────────────────────────────────────────
-- SECURITY DEFINER so policies can read project_members without recursing
-- into project_members' own RLS.

create or replace function public.project_role_of(p_project uuid)
returns public.project_role
language sql
stable
security definer
set search_path = ''
as $$
  -- Deliberately ignores projects.deleted_at: members must still be able to
  -- pull the tombstone (and the project's tasks) to learn it was deleted.
  select m.role
  from public.project_members m
  where m.project_id = p_project
    and m.user_id = auth.uid()
$$;

create or replace function public.is_project_member(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.project_role_of(p_project) is not null
$$;

create or replace function public.can_edit_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.project_role_of(p_project) in ('owner', 'editor'), false)
$$;

revoke execute on function public.project_role_of(uuid)   from public, anon;
revoke execute on function public.is_project_member(uuid) from public, anon;
revoke execute on function public.can_edit_project(uuid)  from public, anon;
grant  execute on function public.project_role_of(uuid)   to authenticated;
grant  execute on function public.is_project_member(uuid) to authenticated;
grant  execute on function public.can_edit_project(uuid)  to authenticated;

-- Owner becomes a member the moment the project exists.
create or replace function public.projects_add_owner_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.project_members (project_id, user_id, role, invited_by)
  values (new.id, new.owner_id, 'owner', new.owner_id)
  on conflict (project_id, user_id) do update set role = 'owner';
  return new;
end $$;

drop trigger if exists projects_add_owner_member on public.projects;
create trigger projects_add_owner_member
  after insert on public.projects
  for each row execute function public.projects_add_owner_member();

-- ── RLS: projects ─────────────────────────────────────────────────────────

alter table public.projects enable row level security;

drop policy if exists "projects: select member or open" on public.projects;
create policy "projects: select member or open"
  on public.projects for select
  to authenticated
  using (public.is_project_member(id) or (privacy = 'open' and deleted_at is null));

drop policy if exists "projects: insert own" on public.projects;
create policy "projects: insert own"
  on public.projects for insert
  to authenticated
  with check (owner_id = auth.uid());

-- Owner only: name, privacy, settings, deadline, soft delete. owner_id can't
-- be handed off here; do transfers through a dedicated function later.
drop policy if exists "projects: update owner" on public.projects;
create policy "projects: update owner"
  on public.projects for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- No delete policy: projects are soft-deleted via deleted_at.

grant select, insert, update on public.projects to authenticated;

-- ── RLS: project_members ──────────────────────────────────────────────────

alter table public.project_members enable row level security;

drop policy if exists "project_members: select co-members" on public.project_members;
create policy "project_members: select co-members"
  on public.project_members for select
  to authenticated
  using (public.is_project_member(project_id));

-- Owner invites anyone (not as another owner); anyone can join an open
-- project as an editor.
drop policy if exists "project_members: insert" on public.project_members;
create policy "project_members: insert"
  on public.project_members for insert
  to authenticated
  with check (
    role <> 'owner'
    and (
      public.project_role_of(project_id) = 'owner'
      or (
        user_id = auth.uid()
        and role = 'editor'
        and exists (
          select 1 from public.projects p
          where p.id = project_id and p.privacy = 'open' and p.deleted_at is null
        )
      )
    )
  );

drop policy if exists "project_members: update role by owner" on public.project_members;
create policy "project_members: update role by owner"
  on public.project_members for update
  to authenticated
  using (public.project_role_of(project_id) = 'owner' and role <> 'owner')
  with check (role <> 'owner');

-- Owner removes others; anyone but the owner can leave.
drop policy if exists "project_members: delete" on public.project_members;
create policy "project_members: delete"
  on public.project_members for delete
  to authenticated
  using (
    role <> 'owner'
    and (user_id = auth.uid() or public.project_role_of(project_id) = 'owner')
  );

grant select, insert, update, delete on public.project_members to authenticated;

-- ── RLS: tasks (replaces the "own" policies from 0300) ────────────────────
-- Personal tasks: unchanged, owner only.
-- Project tasks:  members read, owners/editors write, whoever created them.

drop policy if exists "tasks: select own" on public.tasks;
drop policy if exists "tasks: select own or project" on public.tasks;
create policy "tasks: select own or project"
  on public.tasks for select
  to authenticated
  using (
    auth.uid() = user_id
    or (project_id is not null and public.is_project_member(project_id))
  );

drop policy if exists "tasks: insert own" on public.tasks;
drop policy if exists "tasks: insert own or project" on public.tasks;
create policy "tasks: insert own or project"
  on public.tasks for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (project_id is null or public.can_edit_project(project_id))
  );

drop policy if exists "tasks: update own" on public.tasks;
drop policy if exists "tasks: update own or project" on public.tasks;
create policy "tasks: update own or project"
  on public.tasks for update
  to authenticated
  using (
    (project_id is null and auth.uid() = user_id)
    or (project_id is not null and public.can_edit_project(project_id))
  )
  with check (
    (project_id is null and auth.uid() = user_id)
    or (project_id is not null and public.can_edit_project(project_id))
  );

drop policy if exists "tasks: delete own" on public.tasks;
drop policy if exists "tasks: delete own or project" on public.tasks;
create policy "tasks: delete own or project"
  on public.tasks for delete
  to authenticated
  using (
    (project_id is null and auth.uid() = user_id)
    or (project_id is not null and public.can_edit_project(project_id))
  );

-- ── Realtime ──────────────────────────────────────────────────────────────

do $$
declare
  t text;
begin
  foreach t in array array['projects', 'project_members'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;

alter table public.projects        replica identity full;
alter table public.project_members replica identity full;

-- ── Housekeeping ──────────────────────────────────────────────────────────
-- Hard-deleting a project cascades to its tasks and members.
-- 0700 enables pg_cron too; repeated here so this file runs on its own.

create extension if not exists pg_cron;

select cron.schedule(
  'purge-project-tombstones',
  '15 4 * * *',  -- daily at 04:15 UTC, after the task purge
  $$delete from public.projects where deleted_at < now() - interval '30 days'$$
);
