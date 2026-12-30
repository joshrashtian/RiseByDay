// Merge rules for pulled task rows. Pure: no store, no network.
//
// `updated_at` decides which copy is newer. `syncedVersions` records, per task,
// the `updatedAt` (epoch ms) this device and the server last agreed on, so a
// task is dirty exactly when its current `updatedAt` differs from that.

import { rowToTask } from "@/cloud/mappers";
import { collectDescendantIds } from "@/features/tasks/lib/subtasks";
import type { TaskRow } from "@/types/database";
import type { Task } from "@/types";

export type SyncedVersions = Record<string, number>;

/** True when the task has changes the server hasn't confirmed. */
export function isTaskDirty(task: Task, versions: SyncedVersions): boolean {
  return versions[task.id] !== task.updatedAt.getTime();
}

type MergeState = {
  tasks: Task[];
  syncedVersions: SyncedVersions;
  pendingDeletedIds: string[];
};

/**
 * Applies pulled rows to the local tasks. Tasks that don't change keep their
 * object identity, which undo relies on.
 */
export function mergeRemoteTasks(
  state: MergeState,
  rows: TaskRow[],
  /** False when the server has no `project_id` column to read. */
  hasProjectColumn: boolean,
): Pick<MergeState, "tasks" | "syncedVersions"> {
  const byId = new Map(state.tasks.map((t) => [t.id, t]));
  const idByIcsUid = new Map(
    state.tasks.flatMap((t) => (t.icsUid ? [[t.icsUid, t.id] as const] : [])),
  );
  const versions = { ...state.syncedVersions };
  const pendingDeletes = new Set(state.pendingDeletedIds);
  let changed = false;

  const drop = (id: string) => {
    if (byId.delete(id)) changed = true;
    delete versions[id];
  };

  for (const row of rows) {
    // Deleted here but not pushed yet: don't bring it back.
    if (pendingDeletes.has(row.id)) continue;

    const local = byId.get(row.id);
    const remote = rowToTask(row);
    const remoteTime = remote.updatedAt.getTime();
    const localTime = local?.updatedAt.getTime();

    if (row.deleted_at) {
      if (!local) continue;
      // An edit (or an undone delete) made here after the delete revives it.
      if (isTaskDirty(local, versions) && localTime! > remoteTime) continue;
      // The other device tombstones subtasks too, but drop them now so a pull
      // that lands mid-way never leaves orphans on screen.
      for (const id of collectDescendantIds([...byId.values()], row.id)) drop(id);
      drop(row.id);
      continue;
    }

    if (local && localTime! > remoteTime) {
      // Ours is newer. If the server had confirmed it, something has since
      // overwritten it with an older copy, so send it again.
      delete versions[row.id];
      continue;
    }

    if (local && localTime === remoteTime) {
      // Same edit. Only `project_id` can differ: a backfill sets it without
      // touching `updated_at`.
      if (remote.projectId && !local.projectId) {
        byId.set(row.id, { ...local, projectId: remote.projectId });
        changed = true;
      }
      versions[row.id] = remoteTime;
      continue;
    }

    if (!hasProjectColumn && local?.projectId) remote.projectId = local.projectId;

    // An event imported on two devices gets a different id on each; the
    // server's copy wins so only one survives.
    if (remote.icsUid) {
      const duplicateId = idByIcsUid.get(remote.icsUid);
      if (duplicateId && duplicateId !== remote.id) drop(duplicateId);
      idByIcsUid.set(remote.icsUid, remote.id);
    }
    byId.set(row.id, remote);
    versions[row.id] = remoteTime;
    changed = true;
  }

  return {
    tasks: changed ? [...byId.values()] : state.tasks,
    syncedVersions: versions,
  };
}
