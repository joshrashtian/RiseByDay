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
// Scope: projects this user owns. Shared projects (project_members) are not
// pulled yet.

import { supabase } from "@/utils/supabase";
import { useProjectsStore } from "@/stores/projectsStore";
import { projectToInsert, rowToProject } from "@/lib/cloud/mappers";
import type { ProjectRow } from "@/types/database";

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
    const { error } = await supabase
      .from("projects")
      .update({ deleted_at: new Date().toISOString() })
      .eq("owner_id", userId)
      .in("id", ids);
    if (error) throw error;
    useProjectsStore.getState().clearPendingDeletedIds(ids);
  }

  const dirty = state.projects.filter((p) => state.dirtyIds.includes(p.id));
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
  // skip rows anyway.
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("owner_id", userId);
  if (error) throw error;

  const rows = (data ?? []) as ProjectRow[];
  const store = useProjectsStore.getState();
  const seen = new Set<string>();

  for (const row of rows) {
    seen.add(row.id);
    if (store.pendingDeletedIds.includes(row.id)) continue;
    if (row.deleted_at) {
      if (store.projects.some((p) => p.id === row.id)) store.removeFromRemote(row.id);
      continue;
    }
    if (store.dirtyIds.includes(row.id)) continue;
    store.upsertFromRemote(rowToProject(row), row.settings);
  }

  // Known to the server before, gone now: purged after its tombstone aged out.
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
