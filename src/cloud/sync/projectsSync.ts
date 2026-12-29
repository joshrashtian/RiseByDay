// Project sync. Runs at the start of `syncNow()`, before tasks, because
// `tasks.project_id` is a foreign key: a project must reach the server before
// any task that points at it.
//
// The `projects` table comes from migration 1200. Until a Supabase project has
// it, this is a no-op and `projectsCloudReady()` stays false, which tells task
// sync to leave `project_id` out of its writes (the column doesn't exist yet
// either). Projects then live only in localStorage; nothing is lost, and they
// push on the first sync after the migration lands.
//
// Scope: every project this user is a member of (project_members), with
// their role. Only owners push project edits; RLS rejects anyone else.
// Tasks other people add to a shared project are not pulled yet: task sync
// still only reads rows where user_id is this user.

import { supabase } from "@/cloud/supabase";
import { useProjectsStore } from "@/features/projects/projectsStore";
import { projectToInsert, rowToProject } from "@/cloud/mappers";
import { canManageProject, projectRole } from "@/features/projects/projects";
import type { ProjectMemberRow, ProjectRow } from "@/types/database";

let cloudReady = false;

/** True once a sync has confirmed the server has the projects schema. */
export function projectsCloudReady(): boolean {
  return cloudReady;
}

/** Whether a task may reference this project on the server without failing
 * the foreign key: it has been pulled from, or pushed to, the server. */
export function isProjectOnServer(projectId: string): boolean {
  return projectId in useProjectsStore.getState().remoteSettings;
}

/** PostgREST's "table not in schema cache". */
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

function claimLocalProjectsFor(userId: string) {
  const { syncedUserId, setSyncedUserId, resetForAccount } =
    useProjectsStore.getState();
  if (syncedUserId === userId) return;
  // Never-synced local projects are adopted by the first account; another
  // account's projects are not pushed under this one.
  if (syncedUserId === null) {
    setSyncedUserId(userId);
    return;
  }
  resetForAccount(userId);
}

async function pushLocalChanges(userId: string) {
  const state = useProjectsStore.getState();

  if (state.pendingDeletedIds.length > 0) {
    const ids = state.pendingDeletedIds;
    // RLS limits this to projects this user currently owns.
    const { error } = await supabase
      .from("projects")
      .update({ deleted_at: new Date().toISOString() })
      .in("id", ids);
    if (error) throw error;
    useProjectsStore.getState().clearPendingDeletedIds(ids);
  }

  if (state.pendingLeaveIds.length > 0) {
    const ids = state.pendingLeaveIds;
    const { error } = await supabase
      .from("project_members")
      .delete()
      .eq("user_id", userId)
      .in("project_id", ids);
    if (error) throw error;
    useProjectsStore.getState().clearPendingLeaveIds(ids);
  }

  const dirtyAll = state.projects.filter((p) => state.dirtyIds.includes(p.id));
  // The store refuses edits from non-owners, but a role can drop (a transfer,
  // a downgrade) between the edit and the push. Those edits can't land, so
  // drop them; the next pull restores the server's copy.
  const unpushable = dirtyAll.filter((p) => !canManageProject(p)).map((p) => p.id);
  if (unpushable.length > 0) useProjectsStore.getState().clearDirty(unpushable);
  const dirty = dirtyAll.filter((p) => canManageProject(p));
  if (dirty.length === 0) return;

  const pushStartedAt = Date.now();
  const { data, error } = await supabase
    .from("projects")
    .upsert(dirty.map((p) => projectToInsert(p, state.remoteSettings[p.id])))
    .select("*");
  if (error) throw error;

  const store = useProjectsStore.getState();
  for (const row of (data ?? []) as ProjectRow[]) {
    const local = store.projects.find((p) => p.id === row.id);
    // Edited again while the push was in flight: keep the newer local copy
    // (still dirty) and only record that the row now exists on the server.
    if (local && local.updatedAt.getTime() > pushStartedAt) {
      useProjectsStore.setState((s) => ({
        remoteSettings: { ...s.remoteSettings, [row.id]: row.settings },
      }));
      continue;
    }
    store.upsertFromRemote(rowToProject(row), row.settings);
  }
  store.clearDirty(
    dirty
      .filter((p) => {
        const local = useProjectsStore.getState().projects.find((x) => x.id === p.id);
        return !local || local.updatedAt.getTime() <= pushStartedAt;
      })
      .map((p) => p.id),
  );
}

async function pullRemoteChanges(userId: string) {
  // Projects are few, so pull them all rather than keeping a cursor —
  // `projects.updated_at` is server-stamped, so a client-clock cursor would
  // skip rows anyway. Membership decides what's ours, not owner_id (which is
  // only the creator).
  const members = await supabase
    .from("project_members")
    .select("project_id, role")
    .eq("user_id", userId);
  if (members.error) throw members.error;

  const roles = new Map(
    ((members.data ?? []) as Pick<ProjectMemberRow, "project_id" | "role">[]).map(
      (m) => [m.project_id, m.role],
    ),
  );

  let rows: ProjectRow[] = [];
  if (roles.size > 0) {
    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .in("id", [...roles.keys()]);
    if (error) throw error;
    rows = (data ?? []) as ProjectRow[];
  }

  const store = useProjectsStore.getState();
  const seen = new Set<string>();

  for (const row of rows) {
    seen.add(row.id);
    if (store.pendingDeletedIds.includes(row.id)) continue;
    if (row.deleted_at) {
      if (store.projects.some((p) => p.id === row.id)) store.removeFromRemote(row.id);
      continue;
    }
    const role = roles.get(row.id);
    const local = store.projects.find((p) => p.id === row.id);
    // Keep an unpushed local edit, unless the role changed under it.
    if (store.dirtyIds.includes(row.id) && local && projectRole(local) === role) continue;
    store.upsertFromRemote(rowToProject(row, role), row.settings);
  }

  // Known to the server before, gone now: purged after its tombstone aged
  // out, or this user was removed from it.
  const current = useProjectsStore.getState();
  for (const id of Object.keys(current.remoteSettings)) {
    if (!seen.has(id) && !current.dirtyIds.includes(id)) current.removeFromRemote(id);
  }
}

export async function syncProjects(userId: string) {
  const probe = await supabase.from("projects").select("id").limit(1);
  if (isMissingTable(probe.error)) {
    cloudReady = false;
    return;
  }
  if (probe.error) throw probe.error;
  cloudReady = true;

  claimLocalProjectsFor(userId);
  await pushLocalChanges(userId);
  await pullRemoteChanges(userId);
}
