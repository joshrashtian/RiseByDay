import { create } from "zustand";
import { isAxiosError } from "axios";
import { api, isApiUnavailable } from "@/cloud/api";
import { supabase } from "@/cloud/supabase";
import { useAuthStore } from "@/features/auth/authStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import { useProjectsStore } from "@/features/projects/projectsStore";
import { canEditProjectTasks, isOthersTask } from "@/features/projects/projects";
import { rowToTask, taskToRow } from "@/cloud/mappers";
import { isTaskDirty } from "@/cloud/sync/taskMerge";
import { syncCategories } from "@/cloud/sync/categoriesSync";
import { syncBlocks } from "@/cloud/sync/blocksSync";
import {
  isProjectOnServer,
  projectsCloudReady,
  syncProjects,
} from "@/cloud/sync/projectsSync";
import type { TaskRow } from "@/types/database";
import type { Task } from "@/types";

type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";

const useSyncStatusStore = create<{ status: SyncStatus }>(() => ({
  status: "idle",
}));

export function useSyncStatus() {
  return useSyncStatusStore((s) => s.status);
}

function setStatus(status: SyncStatus) {
  useSyncStatusStore.setState({ status });
}

let isSyncing = false;
/** Set when syncNow() is called mid-sync, so changes made during it (a new
 * task, say) go out right after instead of waiting for the next interval. */
let rerunRequested = false;

/** The create endpoint lives on the RiseByDay API; builds without
 * VITE_API_URL fall back to upserting new tasks straight into Supabase. */
const hasApi = Boolean(import.meta.env.VITE_API_URL);

/** `taskToRow`, minus what the server can't take yet: no `project_id` at all
 * before migration 1200 is applied, and none pointing at a project that hasn't
 * reached the server (its foreign key would reject the whole batch). */
function taskToServerRow(task: Task, userId: string): TaskRow {
  const row = taskToRow(task, userId);
  if (!projectsCloudReady()) {
    const { project_id: _omitted, ...rest } = row;
    return rest as TaskRow;
  }
  if (row.project_id && !isProjectOnServer(row.project_id)) {
    return { ...row, project_id: null };
  }
  return row;
}

/** Edits to collaborators' tasks. These can't go through the upsert (its
 * insert half has to name this user as user_id), so each is a plain update
 * that leaves user_id and created_at alone. One request per task; there are
 * only ever a handful between syncs. */
async function pushOthersTasks(tasks: Task[]) {
  const { markSynced } = useTasksStore.getState();
  for (const task of tasks) {
    // A collaborator's task can't leave the project; nothing to send.
    if (!task.projectId || !isProjectOnServer(task.projectId)) continue;
    const {
      id: _id,
      user_id: _userId,
      created_at: _createdAt,
      ...fields
    } = taskToServerRow(task, task.createdBy!);
    const { error } = await supabase.from("tasks").update(fields).eq("id", task.id);
    if (error) throw error;
    markSynced([task]);
  }
}

let projectBackfillDone = false;

/** Tasks pushed before the projects schema existed went up without
 * `project_id`. Once per launch, fill it in where the server still has null.
 * Writes only that column (never the rest of the row), so it can't clobber a
 * newer edit made on another device. */
async function backfillProjectIds(userId: string) {
  if (projectBackfillDone || !projectsCloudReady()) return;
  const byProject = new Map<string, string[]>();
  for (const task of useTasksStore.getState().tasks) {
    if (!task.projectId || !isProjectOnServer(task.projectId)) continue;
    const ids = byProject.get(task.projectId) ?? [];
    ids.push(task.id);
    byProject.set(task.projectId, ids);
  }
  for (const [projectId, ids] of byProject) {
    for (let i = 0; i < ids.length; i += ICS_LOOKUP_CHUNK) {
      const { error } = await supabase
        .from("tasks")
        .update({ project_id: projectId })
        .eq("user_id", userId)
        .is("project_id", null)
        .in("id", ids.slice(i, i + ICS_LOOKUP_CHUNK));
      if (error) throw error;
    }
  }
  projectBackfillDone = true;
}

/** A retry after a lost response hits the primary key — the row exists. */
function isAlreadyCreated(err: unknown) {
  if (!isAxiosError(err) || err.response?.status !== 400) return false;
  const detail = (err.response.data as { detail?: unknown } | undefined)?.detail;
  return typeof detail === "string" && detail.includes("duplicate key");
}

/** POSTs each pending create; returns the ids the API rejected, and the ones
 * that still need the upsert: those in a project (the create endpoint drops
 * `project_id`), and everything left once the API turns out to be unreachable.
 * Goes in creation order, so a parent always lands before its subtasks — the
 * parent_id foreign key would reject them otherwise. */
async function pushPendingCreates(
  userId: string,
): Promise<{ failed: Set<string>; needsUpsert: Set<string> }> {
  const { tasks, pendingCreateIds } = useTasksStore.getState();
  const failed = new Set<string>();
  const needsUpsert = new Set<string>();
  const done: string[] = [];
  let apiDown = false;

  for (const id of pendingCreateIds) {
    const task = tasks.find((t) => t.id === id);
    if (!task) {
      done.push(id);
      continue;
    }
    if (task.parentId && failed.has(task.parentId)) {
      failed.add(id);
      continue;
    }
    if (apiDown) {
      needsUpsert.add(id);
      continue;
    }
    try {
      await api.post("/tasksapi/tasks/create", taskToServerRow(task, userId));
      done.push(id);
      if (task.projectId) needsUpsert.add(id);
      else useTasksStore.getState().markSynced([task]);
    } catch (err) {
      if (isAlreadyCreated(err)) {
        // Upsert too: it may have been edited since the attempt that landed.
        done.push(id);
        needsUpsert.add(id);
      } else if (isApiUnavailable(err)) {
        console.warn("RiseByDay API unreachable; creating tasks directly", err);
        apiDown = true;
        needsUpsert.add(id);
      } else {
        console.error(`Task create failed for ${id}`, err);
        failed.add(id);
      }
    }
  }

  useTasksStore.getState().clearPendingCreateIds(done);
  return { failed, needsUpsert };
}

/** Keeps `.in()` filters well under PostgREST's URL length limit. */
const ICS_LOOKUP_CHUNK = 100;

/** ICS imports dedupe against local tasks only, so an event already on the
 * server under another id (imported on another device, or before this one's
 * first pull) would be inserted again and hit the unique index — failing the
 * whole batch on every sync. Swaps those local copies for the server's row and
 * returns the local ids that must not be pushed. */
async function adoptRemoteIcsDuplicates(
  userId: string,
  icsTasks: Task[],
): Promise<Set<string>> {
  const superseded = new Set<string>();
  const byUid = new Map(icsTasks.map((t) => [t.icsUid!, t]));
  const uids = [...byUid.keys()];

  for (let i = 0; i < uids.length; i += ICS_LOOKUP_CHUNK) {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("ics_uid", uids.slice(i, i + ICS_LOOKUP_CHUNK));
    if (error) throw error;

    for (const row of (data ?? []) as TaskRow[]) {
      const local = row.ics_uid ? byUid.get(row.ics_uid) : undefined;
      if (!local || local.id === row.id) continue;
      superseded.add(local.id);
      useTasksStore.getState().upsertFromRemote(rowToTask(row));
    }
  }

  return superseded;
}

/** Returns true when every pending create reached the server. */
async function pushLocalChanges(userId: string): Promise<boolean> {
  const state = useTasksStore.getState();
  // New tasks go through the API; one it rejected stays pending and is kept
  // out of the upsert (a bad row would fail the whole batch), so it's retried
  // as a create next sync.
  const pendingCreates = hasApi ? new Set(state.pendingCreateIds) : new Set<string>();
  const { failed: failedCreates, needsUpsert } = hasApi
    ? await pushPendingCreates(userId)
    : { failed: new Set<string>(), needsUpsert: new Set<string>() };

  // Tombstones first: removing ICS events and re-importing them before the
  // next sync would otherwise insert the new rows while the old ones are still
  // live, tripping the (user_id, ics_uid) unique index.
  // An update rather than an upsert: a collaborator's task can't be upserted
  // (the insert half of an upsert must name this user as user_id), and a task
  // that never reached the server has nothing to tombstone.
  const pendingDeletedIds = state.pendingDeletedIds;
  if (pendingDeletedIds.length > 0) {
    const deletedAt = new Date().toISOString();
    const tombstone = { deleted_at: deletedAt, updated_at: deletedAt };
    for (let i = 0; i < pendingDeletedIds.length; i += ICS_LOOKUP_CHUNK) {
      const chunk = pendingDeletedIds.slice(i, i + ICS_LOOKUP_CHUNK);
      const { error } = await supabase.from("tasks").update(tombstone).in("id", chunk);
      if (!error) continue;
      if (!isRlsViolation(error)) throw error;
      // One row the server won't let this user delete (a task in a project
      // they can now only view) fails the whole statement. Retry one by one
      // and give up on just those: the delete stays local.
      for (const id of chunk) {
        const single = await supabase.from("tasks").update(tombstone).eq("id", id);
        if (single.error && !isRlsViolation(single.error)) throw single.error;
        if (single.error) console.warn(`Task ${id}: delete not allowed on the server`);
      }
    }
    useTasksStore.getState().clearPendingDeletedIds(pendingDeletedIds);
  }

  const dirty = state.tasks.filter(
    (t) =>
      isTaskDirty(t, state.syncedVersions) &&
      (!pendingCreates.has(t.id) || needsUpsert.has(t.id)),
  );
  const superseded = await adoptRemoteIcsDuplicates(
    userId,
    dirty.filter((t) => t.icsUid && !isOthersTask(t, userId)),
  );
  // RLS rejects writes to tasks in a project where this user is a viewer, and
  // one rejected row fails the whole upsert. Hold those back (they stay local)
  // rather than block every other task.
  const readOnlyProjects = new Set(
    useProjectsStore
      .getState()
      .projects.filter((p) => !canEditProjectTasks(p))
      .map((p) => p.id),
  );
  const pushable = dirty.filter(
    (t) =>
      !superseded.has(t.id) &&
      !(t.projectId && readOnlyProjects.has(t.projectId)),
  );
  const toUpsert = pushable.filter((t) => !isOthersTask(t, userId));
  const othersTasks = pushable.filter((t) => isOthersTask(t, userId));

  if (toUpsert.length > 0) {
    const { error } = await supabase
      .from("tasks")
      .upsert(toUpsert.map((t) => taskToServerRow(t, userId)));
    if (error) throw error;
    useTasksStore.getState().markSynced(toUpsert);
  }
  useTasksStore
    .getState()
    .clearPendingCreateIds(
      state.pendingCreateIds.filter((id) => !failedCreates.has(id)),
    );
  await pushOthersTasks(othersTasks);

  return failedCreates.size === 0;
}

/** Postgres "insufficient privilege": RLS refused the row. */
function isRlsViolation(error: { code?: string } | null): boolean {
  return error?.code === "42501";
}

/** Rows per request when pulling tasks. */
const PULL_PAGE = 500;

/** `server_updated_at` is stamped just before its transaction commits, so a row
 * can become visible after a later-stamped one was already pulled. Each pull
 * re-reads this much before the cursor; merging a row twice is a no-op. */
const CURSOR_OVERLAP_MS = 10_000;

/**
 * Pulls and merges every row where `column` is `value`, from `cursor` on, and
 * passes the newest stamp of each page to `saveCursor` (return false to stop).
 *
 * Pages on `server_updated_at`, which the server stamps on every write. The
 * client-owned `updated_at` would miss edits made offline: they arrive late
 * carrying a time the cursor has already passed.
 */
async function pullTasks(
  column: "user_id" | "project_id",
  value: string,
  cursor: string | null,
  saveCursor: (cursor: string) => boolean,
) {
  // Before migration 1200 there is no server stamp, so there is no safe
  // cursor: read everything each time.
  const hasServerStamp = projectsCloudReady();
  const stamp = hasServerStamp ? "server_updated_at" : "updated_at";
  const since =
    hasServerStamp && cursor
      ? new Date(new Date(cursor).getTime() - CURSOR_OVERLAP_MS).toISOString()
      : null;
  let after: { at: string; id: string } | null = null;

  for (;;) {
    let query = supabase
      .from("tasks")
      .select("*")
      .eq(column, value)
      .order(stamp, { ascending: true })
      .order("id", { ascending: true })
      .limit(PULL_PAGE);
    // `id` breaks ties, so rows sharing a stamp can't fall between pages.
    if (after) {
      query = query.or(
        `${stamp}.gt."${after.at}",and(${stamp}.eq."${after.at}",id.gt.${after.id})`,
      );
    } else if (since) {
      query = query.gt(stamp, since);
    }
    const { data, error } = await query;
    if (error) throw error;

    const rows = (data ?? []) as TaskRow[];
    useTasksStore.getState().applyRemoteRows(rows, hasServerStamp);

    const last = rows.at(-1);
    if (!last) return;
    after = { at: last[stamp]!, id: last.id };
    if (hasServerStamp && !saveCursor(after.at)) return;
    if (rows.length < PULL_PAGE) return;
  }
}

/**
 * Pulls every task in each shared project this user belongs to, whoever
 * created it. The personal pull below only sees rows where user_id is this
 * user, so collaborators' tasks would never arrive otherwise.
 *
 * One cursor per project: a project just joined (no cursor yet) is pulled
 * from the start.
 */
async function pullSharedProjectTasks(userId: string) {
  if (!projectsCloudReady()) return;
  const projectIds = useProjectsStore
    .getState()
    .projects.filter((p) => isProjectOnServer(p.id))
    .map((p) => p.id);

  for (const projectId of projectIds) {
    const cursor = useTasksStore.getState().sharedCursors[projectId] ?? null;
    await pullTasks("project_id", projectId, cursor, (next) => {
      // Left the project mid-pull: its cursor was just cleared, don't revive it.
      if (!useProjectsStore.getState().projects.some((p) => p.id === projectId)) {
        return false;
      }
      useTasksStore.getState().setSharedCursor(projectId, next);
      return true;
    });
    await dropTasksMovedOut(projectId, userId);
  }
}

/** A collaborator's task that leaves the project (moved to their personal
 * list, or to a project this user isn't in) never shows up in the cursor pull
 * again, so its local copy would linger. Compares ids with the server's live
 * set and drops collaborators' tasks it no longer has. */
async function dropTasksMovedOut(projectId: string, userId: string) {
  const local = useTasksStore
    .getState()
    .tasks.filter((t) => t.projectId === projectId && isOthersTask(t, userId));
  if (local.length === 0) return;

  // Paged: PostgREST caps a response (1000 rows by default), and a truncated
  // set would drop tasks that are still there.
  const live = new Set<string>();
  for (let from = 0; ; from += PULL_PAGE) {
    const { data, error } = await supabase
      .from("tasks")
      .select("id")
      .eq("project_id", projectId)
      .is("deleted_at", null)
      .order("id")
      .range(from, from + PULL_PAGE - 1);
    if (error) throw error;
    const ids = ((data ?? []) as Pick<TaskRow, "id">[]).map((r) => r.id);
    for (const id of ids) live.add(id);
    if (ids.length < PULL_PAGE) break;
  }
  for (const task of local) {
    if (!live.has(task.id)) useTasksStore.getState().removeFromRemote(task.id);
  }
}

async function pullRemoteChanges(userId: string) {
  const { pullCursor, setPullCursor } = useTasksStore.getState();
  await pullTasks("user_id", userId, pullCursor, (next) => {
    setPullCursor(next);
    return true;
  });
}

/** Local tasks belong to one account. Pushing another account's tasks under
 * this user's id would upsert rows RLS won't let us touch, failing every sync,
 * so a different account starts over from a fresh pull. Data that has never
 * synced (no owner, no pull cursor) is local-only and is adopted instead. */
function claimLocalTasksFor(userId: string) {
  const { syncedUserId, lastPulledAt, setSyncedUserId, resetForAccount } =
    useTasksStore.getState();
  if (syncedUserId === userId) return;
  if (syncedUserId === null && lastPulledAt === null) {
    setSyncedUserId(userId);
    return;
  }
  resetForAccount(userId);
}

/** Syncs categories, blocks and projects, then pulls remote task changes and
 * pushes local ones. Configs go first so tasks pulled from another device
 * arrive with the categories and blocks they reference. Tasks pull before they
 * push so a device that has been away compares its copies with the server's
 * before writing, instead of overwriting newer edits with stale rows.
 * No-ops when signed out or offline; only one sync runs at a time. */
export async function syncNow() {
  if (useAuthStore.getState().status !== "signedIn") return;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    setStatus("offline");
    return;
  }
  const userId = useAuthStore.getState().user?.id;
  if (!userId) return;
  if (isSyncing) {
    rerunRequested = true;
    return;
  }

  isSyncing = true;
  setStatus("syncing");
  try {
    claimLocalTasksFor(userId);
    // A config failure shouldn't hold up tasks; it's retried next sync.
    let configsSynced = true;
    for (const [label, syncConfig] of [
      ["Category", syncCategories],
      ["Block", syncBlocks],
      ["Project", syncProjects],
    ] as const) {
      try {
        await syncConfig(userId);
      } catch (err) {
        console.error(`${label} sync failed`, err);
        configsSynced = false;
      }
    }
    await pullRemoteChanges(userId);
    await pullSharedProjectTasks(userId);
    const createsPushed = await pushLocalChanges(userId);
    await backfillProjectIds(userId);
    setStatus(createsPushed && configsSynced ? "synced" : "error");
  } catch (err) {
    console.error("Task sync failed", err);
    setStatus("error");
  } finally {
    isSyncing = false;
  }
  if (rerunRequested) {
    rerunRequested = false;
    void syncNow();
  }
}
