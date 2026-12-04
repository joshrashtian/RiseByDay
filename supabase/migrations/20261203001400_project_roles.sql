-- ---------------------------------------------------------------------------
-- 1400 · Project roles are the only source of ownership
--
-- Migration 1200 already decides access through project_members
-- (owner / editor / viewer). One policy still looked at projects.owner_id:
-- updating the project itself. This moves it onto the member role and adds a
-- way to hand a project to someone else.
--
-- projects.owner_id now means "who created it". It is still filled in on
-- insert (the owner-member trigger reads it), but nothing checks it for
-- permissions, and it is not changed when ownership moves.
-- ---------------------------------------------------------------------------

comment on column public.projects.owner_id is
  'Creator of the project. Not used for permissions: the current owner is the '
  'project_members row with role = ''owner''.';

-- ── RLS: projects ─────────────────────────────────────────────────────────

-- Name, privacy, settings, deadline, soft delete: current owner only.
drop policy if exists "projects: update owner" on public.projects;
create policy "projects: update owner"
  on public.projects for update
  to authenticated
  using (public.project_role_of(id) = 'owner')
  with check (public.project_role_of(id) = 'owner');

-- owner_id is the creator and never changes after insert.
create or replace function public.projects_keep_owner_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.owner_id := old.owner_id;
  return new;
end $$;

drop trigger if exists projects_keep_owner_id on public.projects;
create trigger projects_keep_owner_id
  before update on public.projects
  for each row execute function public.projects_keep_owner_id();

-- ── Ownership transfer ────────────────────────────────────────────────────
-- Member policies refuse any write that sets role = 'owner', so a transfer
-- goes through this function. The new owner must already be a member; the
-- old owner stays on as an editor (they can leave afterwards).

create or replace function public.transfer_project_ownership(
  p_project   uuid,
  p_new_owner uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  if public.project_role_of(p_project) is distinct from 'owner' then
    raise exception 'Only the project owner can transfer it' using errcode = '42501';
  end if;

  if p_new_owner = caller then
    return;
  end if;

  if not exists (
    select 1 from public.project_members
    where project_id = p_project and user_id = p_new_owner
  ) then
    raise exception 'The new owner must already be a member of the project'
      using errcode = 'P0002';
  end if;

  update public.project_members
     set role = 'editor'
   where project_id = p_project and user_id = caller;

  update public.project_members
     set role = 'owner'
   where project_id = p_project and user_id = p_new_owner;

  -- Bump the project so clients pulling it notice the change.
  update public.projects
     set updated_at = now()
   where id = p_project;
end $$;

revoke execute on function public.transfer_project_ownership(uuid, uuid) from public, anon;
grant  execute on function public.transfer_project_ownership(uuid, uuid) to authenticated;

-- ── One owner per project ─────────────────────────────────────────────────
-- Policies already stop clients from creating a second owner; this makes it
-- a hard guarantee.

create unique index if not exists project_members_one_owner_idx
  on public.project_members (project_id)
  where role = 'owner';

-- ── RLS: tasks ────────────────────────────────────────────────────────────
-- 1200 only let you update a project task while you could edit the project.
-- After leaving (or being removed from) a project, your own tasks in it were
-- stuck: the client moves them back to personal, but that update was refused,
-- and one refused row fails the client's whole push. The creator can now
-- always update their own row; where it ends up is still checked, so a task
-- can only stay in (or move to) a project you can edit.

drop policy if exists "tasks: update own or project" on public.tasks;
create policy "tasks: update own or project"
  on public.tasks for update
  to authenticated
  using (
    auth.uid() = user_id
    or (project_id is not null and public.can_edit_project(project_id))
  )
  with check (
    (project_id is null and auth.uid() = user_id)
    or (project_id is not null and public.can_edit_project(project_id))
  );
