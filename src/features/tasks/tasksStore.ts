import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AddTaskPayload,
  CanvasImportResult,
  ImportCanvasTaskPayload,
  GoogleFetchScope,
  ImportIcsTaskPayload,
  Task,
  TaskMetadata,
  UpdateTaskPayload,
} from "@/types";
import {
  normalizeTaskTags,
  parseCanvasMetadata,
  parseIcsSource,
  parseTaskKind,
  parseTaskRecurrence,
} from "@/types/task";
import { normalizeTaskBlock } from "@/features/blocks/taskBlocks";
import { advanceRecurrenceDate } from "./lib/taskDates";
import { isIcsTask } from "./lib/icsTasks";
import { playTaskSound } from "@/features/sounds/taskClickSounds";
import { collectDescendantIds } from "./lib/subtasks";
import { isOthersTask } from "@/features/projects/projects";
import { reconcileGoogleEvents } from "@/features/integrations/google/reconcile";
import {
  icsSourceKey,
  reconcileIcsFile,
  type IcsFileImport,
  type IcsImportResult,
} from "@/features/integrations/ics/reconcile";
import { mergeRemoteTasks, type SyncedVersions } from "@/cloud/sync/taskMerge";
import type { TaskRow } from "@/types/database";

import { migrateLocalStorageKey } from "@/lib/storageMigration";

const STORAGE_KEY = "risebyday-tasks";
migrateLocalStorageKey("daybyday-tasks", STORAGE_KEY);

type LegacyCategory = { id: string; name: string };

type TasksState = {
  tasks: Task[];
  /** Ids removed locally but not yet pushed as tombstones to Supabase. */
  pendingDeletedIds: string[];
  /** Ids created locally (addTask / duplicateTask) and not yet sent to the
   * API's create endpoint. Sync POSTs these instead of upserting them. */
  pendingCreateIds: string[];
  /** Written by builds before `pullCursor` existed; now only tells whether data
   * with no `syncedUserId` had ever synced. */
  lastPulledAt: string | null;
  /** Newest `server_updated_at` pulled from this user's own tasks. Null pulls
   * everything. */
  pullCursor: string | null;
  /** Per task: the `updatedAt` (epoch ms) the server last confirmed. A task
   * whose `updatedAt` differs is dirty. Persisted, so a relaunch doesn't
   * re-push unchanged tasks over newer edits from other devices. */
  syncedVersions: SyncedVersions;
  /** Per shared project: the newest `server_updated_at` pulled from it. A
   * project with no entry is pulled in full, so joining one fetches its
   * existing tasks. */
  sharedCursors: Record<string, string>;
  /** Account the local tasks and sync cursors belong to; null until the first
   * sync (or for data persisted before this was tracked). */
  syncedUserId: string | null;
  addTask: (payload: AddTaskPayload) => void;
  /** Nests a new task under `parentId`. Returns the new id, or undefined when
   * the title is empty or the parent can't take subtasks. */
  addSubtask: (parentId: string, title: string) => string | undefined;
  updateTask: (taskId: string, payload: UpdateTaskPayload) => void;
  setTaskSchedule: (taskId: string, dueDate: Date, endDate?: Date) => void;
  toggleTask: (id: string) => void;
  removeTask: (id: string) => void;
  duplicateTask: (id: string) => void;
  setTaskCategory: (taskId: string, category: string | undefined) => void;
  removeCategoryFromAllTasks: (categoryName: string) => void;
  /** Moves a task (and its subtasks) into a project, or out with undefined. */
  setTaskProject: (taskId: string, projectId: string | undefined) => void;
  /** Detaches every task from a project that was deleted. */
  /** The project is gone (deleted, left, or removed from): this user's tasks
   * in it become personal, and collaborators' tasks in it are dropped. */
  clearProjectFromTasks: (projectId: string) => void;
  setTaskBlock: (taskId: string, block: string | undefined) => void;
  setTaskTags: (taskId: string, tags: string[] | undefined) => void;
  setTaskTitle: (taskId: string, title: string) => void;
  /** Notes belong to the user on every kind, including imported feed tasks. */
  setTaskNotes: (taskId: string, notes: string) => void;
  /** Merges an `.ics` file; see `reconcileIcsFile` for the rules. Throws, with
   * nothing changed, when the result is too big to save. */
  importIcsFile: (file: IcsFileImport) => IcsImportResult;
  /** Reconciles imported Google events with a fresh fetch; see
   * `reconcileGoogleEvents` for what is updated, removed and kept. */
  importGoogleTasks: (
    payloads: ImportIcsTaskPayload[],
    scope: GoogleFetchScope,
  ) => { added: number; updated: number; removed: number };
  /** Removes imported events: those from one source (`icsSourceKey`), or all. */
  removeIcsTasks: (sourceKey?: string) => number;
  /**
   * Reconciles `canvas-ics` tasks with a fresh Canvas feed: adds new events,
   * refreshes feed-owned fields (title, dates, description, `metadata.canvas`)
   * on existing ones, and removes tasks whose event left the feed. `done`,
   * notes, priority, block, category and tags belong to the user and are kept.
   */
  importCanvasTasks: (payloads: ImportCanvasTaskPayload[]) => CanvasImportResult;
  removeAllCanvasTasks: () => number;
  clearPendingDeletedIds: (ids: string[]) => void;
  clearPendingCreateIds: (ids: string[]) => void;
  setPullCursor: (iso: string) => void;
  /** Records tasks the server accepted, at the version that was sent. */
  markSynced: (tasks: Task[]) => void;
  /** Merges pulled rows; see `mergeRemoteTasks` for the rules. */
  applyRemoteRows: (rows: TaskRow[], hasProjectColumn: boolean) => void;
  setSharedCursor: (projectId: string, iso: string) => void;
  setSyncedUserId: (userId: string) => void;
  /** Drops local tasks and sync state so `userId` starts from a fresh pull. */
  resetForAccount: (userId: string) => void;
  upsertFromRemote: (task: Task) => void;
  removeFromRemote: (id: string) => void;
  /** Undo / redo (see undoStore): puts `restore` back as local edits and
   * deletes `remove`. Both sync like any other change. */
  applyUndo: (restore: Task[], remove: string[]) => void;
};

function buildMetadata(
  classLocation: string | undefined,
  classGrade: string | undefined,
  canvas: TaskMetadata["canvas"],
): TaskMetadata | undefined {
  const hasClass = Boolean(classLocation || classGrade);
  if (!hasClass && !canvas) return undefined;
  return {
    ...(hasClass
      ? {
          class: {
            ...(classLocation ? { location: classLocation } : {}),
            ...(classGrade ? { grade: classGrade } : {}),
          },
        }
      : {}),
    ...(canvas ? { canvas } : {}),
  };
}

function sameTime(a: Date | undefined, b: Date | undefined): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

function sameCanvas(a: TaskMetadata["canvas"], b: TaskMetadata["canvas"]): boolean {
  return (
    a?.course === b?.course &&
    a?.courseId === b?.courseId &&
    a?.assignmentUrl === b?.assignmentUrl
  );
}

function reviveTask(raw: Record<string, unknown>): Task {
  const {
    categoryId: _legacyId,
    createdAt,
    updatedAt,
    dueDate,
    endDate,
    lastCompletedAt,
    block: rawBlock,
    context: rawLegacyContext,
    category,
    tags: rawTags,
    metadata: rawMetadata,
    classLocation: rawClassLocation,
    classGrade: rawClassGrade,
    // Pre-parentId builds stored subtasks as a list on the parent; nothing
    // ever wrote to it, so it is dropped rather than migrated.
    children_tasks: _legacyChildren,
    parentId: _rawParentId,
    ...rest
  } = raw as Record<string, unknown>;

  const recurrence = parseTaskRecurrence(
    (raw as Record<string, unknown>).recurrence,
  );
  const kind =
    parseTaskKind((raw as Record<string, unknown>).kind) ??
    parseTaskKind((raw as Record<string, unknown>).type) ??
    "task";

  const tags = normalizeTaskTags(rawTags);
  const block = normalizeTaskBlock(
    typeof rawBlock === "string" ? rawBlock : rawLegacyContext,
  );

  const metadataClassRaw =
    rawMetadata &&
    typeof rawMetadata === "object" &&
    (rawMetadata as Record<string, unknown>).class &&
    typeof (rawMetadata as Record<string, unknown>).class === "object"
      ? ((rawMetadata as Record<string, unknown>).class as Record<
          string,
          unknown
        >)
      : undefined;

  const classLocationFromMetadata =
    typeof metadataClassRaw?.location === "string"
      ? metadataClassRaw.location.trim()
      : "";
  const classGradeFromMetadata =
    typeof metadataClassRaw?.grade === "string"
      ? metadataClassRaw.grade.trim()
      : "";
  const classLocationLegacy =
    typeof rawClassLocation === "string" ? rawClassLocation.trim() : "";
  const classGradeLegacy =
    typeof rawClassGrade === "string" ? rawClassGrade.trim() : "";
  const classLocation = classLocationFromMetadata || classLocationLegacy;
  const classGrade = classGradeFromMetadata || classGradeLegacy;
  const icsUidRaw = (raw as Record<string, unknown>).icsUid;
  const icsUid =
    typeof icsUidRaw === "string" && icsUidRaw.trim()
      ? icsUidRaw.trim()
      : undefined;
  const canvasMetadata = parseCanvasMetadata(
    rawMetadata && typeof rawMetadata === "object"
      ? (rawMetadata as Record<string, unknown>).canvas
      : undefined,
  );
  const icsSource = parseIcsSource(
    rawMetadata && typeof rawMetadata === "object"
      ? (rawMetadata as Record<string, unknown>).ics
      : undefined,
  );
  const baseMetadata = buildMetadata(classLocation, classGrade, canvasMetadata);
  const metadata = icsSource ? { ...baseMetadata, ics: icsSource } : baseMetadata;

  const parentIdRaw = (raw as Record<string, unknown>).parentId;
  const parentId =
    typeof parentIdRaw === "string" && parentIdRaw ? parentIdRaw : undefined;
  const projectIdRaw = (raw as Record<string, unknown>).projectId;
  const projectId =
    typeof projectIdRaw === "string" && projectIdRaw ? projectIdRaw : undefined;

  const task: Task = {
    ...(rest as Omit<
      Task,
      | "createdAt"
      | "updatedAt"
      | "dueDate"
      | "endDate"
      | "category"
      | "recurrence"
      | "tags"
      | "lastCompletedAt"
      | "kind"
    >),
    kind,
    createdAt: new Date(String(createdAt)),
    updatedAt: new Date(String(updatedAt)),
    ...(dueDate != null && dueDate !== ""
      ? { dueDate: new Date(String(dueDate)) }
      : {}),
    ...(endDate != null && endDate !== ""
      ? { endDate: new Date(String(endDate)) }
      : {}),
    ...(lastCompletedAt != null && lastCompletedAt !== ""
      ? { lastCompletedAt: new Date(String(lastCompletedAt)) }
      : {}),
    ...(typeof category === "string" && category.trim()
      ? { category: category.trim() }
      : {}),
    ...(metadata ? { metadata } : {}),
    ...(block ? { block } : {}),
    ...(tags ? { tags } : {}),
    ...(recurrence ? { recurrence } : {}),
    ...(icsUid ? { icsUid } : {}),
    ...(parentId ? { parentId } : {}),
    ...(projectId ? { projectId } : {}),
  };
  if (!projectId) delete task.projectId;
  return task;
}


function mergePersistedTasks(
  rawTasks: unknown[],
  legacyCategories: LegacyCategory[] | undefined,
): Task[] {
  const idToName = new Map(
    (legacyCategories ?? []).map((c) => [c.id, c.name.trim()]),
  );
  return rawTasks.map((item) => {
    const raw = item as Record<string, unknown>;
    const task = reviveTask(raw);
    if (!task.category && raw.categoryId != null && raw.categoryId !== "") {
      const name = idToName.get(String(raw.categoryId));
      if (name) return { ...task, category: name };
    }
    return task;
  });
}

export const useTasksStore = create<TasksState>()(
  persist(
    (set, get) => ({
      tasks: [],
      pendingDeletedIds: [],
      pendingCreateIds: [],
      lastPulledAt: null,
      pullCursor: null,
      syncedVersions: {},
      sharedCursors: {},
      syncedUserId: null,

      setTaskCategory: (taskId, category) =>
        set((s) => {
          const existing = s.tasks.find((t) => t.id === taskId);
          if (existing && isIcsTask(existing)) return s;
          return {
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  category:
                    category == null || category === ""
                      ? undefined
                      : category,
                  updatedAt: new Date(),
                }
              : t,
          ),
        };
        }),

      setTaskProject: (taskId, projectId) =>
        set((s) => {
          const task = s.tasks.find((t) => t.id === taskId);
          if (!task || isIcsTask(task) || task.parentId) return s;
          if (task.projectId === projectId) return s;
          const affected = new Set([taskId, ...collectDescendantIds(s.tasks, taskId)]);
          const now = new Date();
          return {
            tasks: s.tasks.map((t) => {
              if (!affected.has(t.id)) return t;
              const { projectId: _old, ...rest } = t;
              return projectId
                ? { ...rest, projectId, updatedAt: now }
                : { ...rest, updatedAt: now };
            }),
          };
        }),

      clearProjectFromTasks: (projectId) =>
        set((s) => {
          const { [projectId]: _cursor, ...sharedCursors } = s.sharedCursors;
          if (!s.tasks.some((t) => t.projectId === projectId)) {
            return _cursor === undefined ? s : { sharedCursors };
          }
          const now = new Date();
          // Collaborators' tasks can't become this user's personal tasks (the
          // server wouldn't take it), so they leave with the project. Dropped
          // locally only: no tombstone is pushed.
          const dropped = new Set(
            s.tasks
              .filter(
                (t) => t.projectId === projectId && isOthersTask(t, s.syncedUserId),
              )
              .map((t) => t.id),
          );
          return {
            sharedCursors,
            tasks: s.tasks
              .filter((t) => !dropped.has(t.id))
              .map((t) => {
                if (t.projectId !== projectId) return t;
                const { projectId: _old, ...rest } = t;
                return { ...rest, updatedAt: now };
              }),
          };
        }),

      removeCategoryFromAllTasks: (categoryName) =>
        set((s) => {
          const key = categoryName.trim().toLowerCase();
          if (!key) return s;
          return {
            tasks: s.tasks.map((t) => {
              const taskCategory = t.category?.trim().toLowerCase();
              if (!taskCategory || taskCategory !== key) return t;
              return { ...t, category: undefined, updatedAt: new Date() };
            }),
          };
        }),

      setTaskBlock: (taskId, block) =>
        set((s) => {
          const existing = s.tasks.find((t) => t.id === taskId);
          if (existing && isIcsTask(existing)) return s;
          return {
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  block: normalizeTaskBlock(block),
                  updatedAt: new Date(),
                }
              : t,
          ),
        };
        }),

      setTaskTags: (taskId, tags) =>
        set((s) => {
          const existing = s.tasks.find((t) => t.id === taskId);
          if (existing && isIcsTask(existing)) return s;
          return {
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  tags: normalizeTaskTags(tags ?? []),
                  updatedAt: new Date(),
                }
              : t,
          ),
        };
        }),

      setTaskTitle: (taskId, title) =>
        set((s) => {
          const trimmed = title.trim();
          const existing = s.tasks.find((t) => t.id === taskId);
          if (!trimmed || !existing || isIcsTask(existing)) return s;
          return {
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? { ...t, title: trimmed, updatedAt: new Date() }
                : t,
            ),
          };
        }),

      setTaskNotes: (taskId, notes) =>
        set((s) => {
          const next = notes.trim() ? notes : undefined;
          const existing = s.tasks.find((t) => t.id === taskId);
          if (!existing || (existing.notes ?? undefined) === next) return s;
          return {
            tasks: s.tasks.map((t) =>
              t.id === taskId ? { ...t, notes: next, updatedAt: new Date() } : t,
            ),
          };
        }),

      addTask: (payload) => {
        const trimmed = payload.title.trim();
        if (!trimmed) return;
        playTaskSound("create");
        const now = new Date();
        const cat = payload.category?.trim() || undefined;
        const classLocation =
          payload.metadata?.class?.location?.trim() ||
          payload.classLocation?.trim() ||
          undefined;
        const classGrade =
          payload.metadata?.class?.grade?.trim() ||
          payload.classGrade?.trim() ||
          undefined;
        const metadata =
          classLocation || classGrade
            ? {
                class: {
                  ...(classLocation ? { location: classLocation } : {}),
                  ...(classGrade ? { grade: classGrade } : {}),
                },
              }
            : undefined;
        const block = normalizeTaskBlock(payload.block ?? payload.context);
        const description = payload.description?.trim() || undefined;
        const notes = payload.notes?.trim() || undefined;
        const recurrence =
          payload.dueDate && payload.recurrence
            ? {
                frequency: payload.recurrence.frequency,
                interval: Math.max(1, payload.recurrence.interval ?? 1),
                ...(payload.recurrence.weekdays?.length
                  ? { weekdays: payload.recurrence.weekdays }
                  : {}),
                ...(payload.recurrence.untilDate
                  ? { untilDate: payload.recurrence.untilDate }
                  : {}),
              }
            : undefined;
        const tags = normalizeTaskTags(payload.tags ?? null);
        const id = crypto.randomUUID();
        set((s) => ({
          pendingCreateIds: [...s.pendingCreateIds, id],
          tasks: [
            ...s.tasks,
            {
              id,
              kind: payload.kind ?? "task",
              title: trimmed,
              done: false,
              createdAt: now,
              updatedAt: now,
              ...(payload.dueDate ? { dueDate: payload.dueDate } : {}),
              ...(payload.endDate ? { endDate: payload.endDate } : {}),
              ...(payload.priority ? { priority: payload.priority } : {}),
              ...(payload.critical ? { critical: true } : {}),
              ...(block ? { block } : {}),
              ...(cat ? { category: cat } : {}),
              ...(description ? { description } : {}),
              ...(notes ? { notes } : {}),
              ...(metadata ? { metadata } : {}),
              ...(classLocation ? { classLocation } : {}),
              ...(classGrade ? { classGrade } : {}),
              ...(tags ? { tags } : {}),
              ...(recurrence ? { recurrence } : {}),
              ...(payload.projectId ? { projectId: payload.projectId } : {}),
            },
          ],
        }));
      },

      addSubtask: (parentId, title) => {
        const trimmed = title.trim();
        if (!trimmed) return undefined;
        const parent = get().tasks.find((t) => t.id === parentId);
        // One level deep for now: a subtask can't have its own subtasks.
        if (!parent || isIcsTask(parent) || parent.parentId) return undefined;
        playTaskSound("create");
        const now = new Date();
        const id = crypto.randomUUID();
        set((s) => ({
          pendingCreateIds: [...s.pendingCreateIds, id],
          tasks: [
            ...s.tasks,
            {
              id,
              kind: "task",
              title: trimmed,
              done: false,
              createdAt: now,
              updatedAt: now,
              parentId,
              ...(parent.projectId ? { projectId: parent.projectId } : {}),
            },
          ],
        }));
        return id;
      },

      updateTask: (taskId, payload) =>
        set((s) => {
          const existing = s.tasks.find((t) => t.id === taskId);
          if (existing && isIcsTask(existing)) return s;
          const title = payload.title.trim();
          if (!title) return s;
          const block = normalizeTaskBlock(payload.block);
          const category = payload.category?.trim() || undefined;
          const description = payload.description?.trim() || undefined;
          const notes = payload.notes?.trim() || undefined;
          const classLocation =
            payload.metadata?.class?.location?.trim() ||
            payload.classLocation?.trim() ||
            undefined;
          const classGrade =
            payload.metadata?.class?.grade?.trim() ||
            payload.classGrade?.trim() ||
            undefined;
          // The editor doesn't know about `metadata.canvas`; keep the
          // feed's copy so editing a Canvas task doesn't drop its course.
          const metadata = buildMetadata(
            classLocation,
            classGrade,
            payload.metadata?.canvas ?? existing?.metadata?.canvas,
          );
          const tags = normalizeTaskTags(payload.tags ?? []);
          const dueDate = payload.dueDate;
          const endDate =
            dueDate && payload.endDate && payload.endDate >= dueDate
              ? payload.endDate
              : undefined;
          const recurrence =
            dueDate && payload.recurrence
              ? {
                  frequency: payload.recurrence.frequency,
                  interval: Math.max(1, payload.recurrence.interval ?? 1),
                  ...(payload.recurrence.weekdays?.length
                    ? { weekdays: payload.recurrence.weekdays }
                    : {}),
                  ...(payload.recurrence.untilDate
                    ? { untilDate: payload.recurrence.untilDate }
                    : {}),
                }
              : undefined;

          return {
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    kind: payload.kind ?? t.kind ?? "task",
                    title,
                    dueDate,
                    endDate,
                    priority: payload.priority,
                    critical: payload.critical ? true : undefined,
                    block,
                    category,
                    description,
                    notes,
                    metadata,
                    classLocation,
                    classGrade,
                    tags,
                    recurrence,
                    updatedAt: new Date(),
                  }
                : t,
            ),
          };
        }),

      setTaskSchedule: (taskId, dueDate, endDate) =>
        set((s) => {
          const existing = s.tasks.find((t) => t.id === taskId);
          if (existing && isIcsTask(existing)) return s;
          return {
          tasks: s.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  dueDate,
                  endDate,
                  updatedAt: new Date(),
                }
              : t,
          ),
        };
        }),

      toggleTask: (id) => {
        const task = get().tasks.find((t) => t.id === id);
        if (task && !isIcsTask(task)) {
          playTaskSound(task.done ? "uncheck" : "complete");
        }
        set((s) => {
          const task = s.tasks.find((t) => t.id === id);
          if (!task) return s;
          if (isIcsTask(task)) return s;
          const now = new Date();
          if (!task.done && task.recurrence && task.dueDate) {
            const durationMs = task.endDate
              ? task.endDate.getTime() - task.dueDate.getTime()
              : undefined;
            const nextDue = advanceRecurrenceDate(task.dueDate, task.recurrence);
            const recursAgain =
              !task.recurrence.untilDate ||
              nextDue.getTime() <= task.recurrence.untilDate.getTime();
            if (!recursAgain) {
              return {
                tasks: s.tasks.map((t) =>
                  t.id === id
                    ? {
                        ...t,
                        done: true,
                        lastCompletedAt: now,
                        updatedAt: now,
                      }
                    : t,
                ),
              };
            }

            const sourceId = task.recurringSourceId ?? task.id;
            // The next occurrence starts with a fresh checklist.
            const subtaskIds = new Set(collectDescendantIds(s.tasks, id));
            const completedOccurrence: Task = {
              ...task,
              id: crypto.randomUUID(),
              done: true,
              recurrence: undefined,
              recurringSourceId: sourceId,
              lastCompletedAt: now,
              updatedAt: now,
            };

            return {
              tasks: [
                ...s.tasks.map((t) => {
                  if (t.id === id) {
                    return {
                      ...t,
                      done: false,
                      dueDate: nextDue,
                      ...(durationMs != null
                        ? { endDate: new Date(nextDue.getTime() + durationMs) }
                        : {}),
                      recurringSourceId: sourceId,
                      updatedAt: now,
                    };
                  }
                  if (subtaskIds.has(t.id) && t.done) {
                    return { ...t, done: false, updatedAt: now };
                  }
                  return t;
                }),
                completedOccurrence,
              ],
            };
          }
          // Checking off a parent checks off whatever is left under it;
          // un-checking it leaves the subtasks as they were.
          const completing = !task.done;
          const subtaskIds = completing
            ? new Set(collectDescendantIds(s.tasks, id))
            : new Set<string>();
          return {
            tasks: s.tasks.map((t) => {
              if (t.id === id) return { ...t, done: !t.done, updatedAt: now };
              if (subtaskIds.has(t.id) && !t.done) {
                return { ...t, done: true, updatedAt: now };
              }
              return t;
            }),
          };
        });
      },

      removeTask: (id) =>
        set((s) => {
          // Deletes are soft, so the parent_id FK's ON DELETE CASCADE never
          // fires; subtasks need their own tombstones.
          const removed = new Set([id, ...collectDescendantIds(s.tasks, id)]);
          const pendingDeletedIds = new Set(s.pendingDeletedIds);
          for (const removedId of removed) pendingDeletedIds.add(removedId);
          return {
            tasks: s.tasks.filter((t) => !removed.has(t.id)),
            pendingCreateIds: s.pendingCreateIds.filter(
              (pid) => !removed.has(pid),
            ),
            pendingDeletedIds: [...pendingDeletedIds],
          };
        }),

      duplicateTask: (id) =>
        set((s) => {
          const index = s.tasks.findIndex((t) => t.id === id);
          if (index === -1) return s;
          const original = s.tasks[index];
          if (isIcsTask(original)) return s;
          const now = new Date();
          const { icsUid: _icsUid, recurringSourceId: _recurringSourceId, ...rest } =
            original;
          const clone: Task = {
            ...rest,
            id: crypto.randomUUID(),
            done: false,
            createdAt: now,
            updatedAt: now,
            lastCompletedAt: undefined,
          };
          // Subtasks come along, unchecked, under the copy. Created after the
          // clone so pending creates reach the server parent-first.
          const subtaskClones: Task[] = s.tasks
            .filter((t) => t.parentId === id)
            .map((t) => ({
              ...t,
              id: crypto.randomUUID(),
              parentId: clone.id,
              done: false,
              createdAt: new Date(t.createdAt.getTime()),
              updatedAt: now,
              lastCompletedAt: undefined,
            }));
          const tasks = [...s.tasks, ...subtaskClones];
          tasks.splice(index + 1, 0, clone);
          return {
            tasks,
            pendingCreateIds: [
              ...s.pendingCreateIds,
              clone.id,
              ...subtaskClones.map((t) => t.id),
            ],
          };
        }),

      importIcsFile: (file) => {
        const s = get();
        const { tasks, removedIds, ...result } = reconcileIcsFile(
          s.tasks,
          file,
          new Date(),
        );
        try {
          set({
            tasks,
            pendingDeletedIds: [...new Set([...s.pendingDeletedIds, ...removedIds])],
          });
        } catch (err) {
          // Too big for localStorage. Put the old list back, or every later
          // edit would fail to save too.
          set({ tasks: s.tasks, pendingDeletedIds: s.pendingDeletedIds });
          throw err;
        }
        return result;
      },

      importGoogleTasks: (payloads, scope) => {
        const s = get();
        const { tasks, added, updated, removedIds } = reconcileGoogleEvents(
          s.tasks,
          payloads,
          scope,
          s.syncedUserId,
          new Date(),
        );
        if (added || updated || removedIds.size) {
          set({
            tasks,
            ...(removedIds.size
              ? {
                  pendingDeletedIds: [
                    ...new Set([...s.pendingDeletedIds, ...removedIds]),
                  ],
                  pendingCreateIds: s.pendingCreateIds.filter(
                    (id) => !removedIds.has(id),
                  ),
                }
              : {}),
          });
        }
        return { added, updated, removed: removedIds.size };
      },

      removeIcsTasks: (sourceKey) => {
        const s = get();
        // Bulk removals need tombstones too, or sync leaves the rows live in
        // Postgres and a fresh sign-in pulls every one of them back.
        const removedIds = new Set(
          s.tasks
            .filter(
              (t) => isIcsTask(t) && (!sourceKey || icsSourceKey(t) === sourceKey),
            )
            .map((t) => t.id),
        );
        if (removedIds.size === 0) return 0;
        set({
          tasks: s.tasks.filter((t) => !removedIds.has(t.id)),
          pendingDeletedIds: [...new Set([...s.pendingDeletedIds, ...removedIds])],
        });
        return removedIds.size;
      },

      importCanvasTasks: (payloads) => {
        const s = get();
        const now = new Date();
        const incoming = new Map<string, ImportCanvasTaskPayload>();
        for (const payload of payloads) {
          if (payload.title.trim()) incoming.set(payload.icsUid, payload);
        }

        let updated = 0;
        const seen = new Set<string>();
        const removedIds = new Set<string>();
        // An empty feed is more likely a Canvas hiccup than a student with zero
        // events, so it never wipes existing tasks.
        const allowRemoval = incoming.size > 0;

        const tasks: Task[] = [];
        for (const task of s.tasks) {
          const payload = task.icsUid ? incoming.get(task.icsUid) : undefined;

          if (payload && !seen.has(payload.icsUid)) {
            seen.add(payload.icsUid);
            // A plain `ics` copy of the same event (e.g. the feed imported as a
            // file earlier) is upgraded rather than duplicated.
            const title = payload.title.trim();
            const description = payload.description?.trim() || undefined;
            const canvas = Object.keys(payload.canvas).length
              ? payload.canvas
              : undefined;
            const changed =
              task.kind !== "canvas-ics" ||
              task.title !== title ||
              !sameTime(task.dueDate, payload.dueDate) ||
              !sameTime(task.endDate, payload.endDate) ||
              task.description !== description ||
              !sameCanvas(task.metadata?.canvas, canvas);

            if (!changed) {
              tasks.push(task);
              continue;
            }
            updated += 1;
            tasks.push({
              ...task,
              kind: "canvas-ics",
              title,
              dueDate: payload.dueDate,
              endDate: payload.endDate,
              description,
              metadata: buildMetadata(
                task.metadata?.class?.location,
                task.metadata?.class?.grade,
                canvas,
              ),
              // Only real changes bump updatedAt, so an unchanged feed
              // doesn't re-push every Canvas row on the next sync.
              updatedAt: now,
            });
            continue;
          }

          if (allowRemoval && task.kind === "canvas-ics" && !task.parentId) {
            removedIds.add(task.id);
            for (const id of collectDescendantIds(s.tasks, task.id)) {
              removedIds.add(id);
            }
            continue;
          }

          tasks.push(task);
        }

        const kept = removedIds.size
          ? tasks.filter((t) => !removedIds.has(t.id))
          : tasks;

        let added = 0;
        for (const payload of incoming.values()) {
          if (seen.has(payload.icsUid)) continue;
          added += 1;
          const description = payload.description?.trim() || undefined;
          const canvas = Object.keys(payload.canvas).length
            ? payload.canvas
            : undefined;
          kept.push({
            id: crypto.randomUUID(),
            kind: "canvas-ics",
            title: payload.title.trim(),
            done: false,
            createdAt: now,
            updatedAt: now,
            dueDate: payload.dueDate,
            ...(payload.endDate ? { endDate: payload.endDate } : {}),
            ...(description ? { description } : {}),
            ...(canvas ? { metadata: { canvas } } : {}),
            icsUid: payload.icsUid,
          });
        }

        if (added || updated || removedIds.size) {
          set({
            tasks: kept,
            pendingDeletedIds: removedIds.size
              ? [...new Set([...s.pendingDeletedIds, ...removedIds])]
              : s.pendingDeletedIds,
            pendingCreateIds: removedIds.size
              ? s.pendingCreateIds.filter((id) => !removedIds.has(id))
              : s.pendingCreateIds,
          });
        }

        return { added, updated, removed: removedIds.size };
      },

      removeAllCanvasTasks: () => {
        const s = get();
        const removedIds = new Set<string>();
        for (const task of s.tasks) {
          if (task.kind !== "canvas-ics") continue;
          removedIds.add(task.id);
          for (const id of collectDescendantIds(s.tasks, task.id)) {
            removedIds.add(id);
          }
        }
        if (removedIds.size === 0) return 0;

        set({
          tasks: s.tasks.filter((t) => !removedIds.has(t.id)),
          pendingDeletedIds: [...new Set([...s.pendingDeletedIds, ...removedIds])],
          pendingCreateIds: s.pendingCreateIds.filter((id) => !removedIds.has(id)),
        });
        return removedIds.size;
      },

      clearPendingDeletedIds: (ids) =>
        set((s) => ({
          pendingDeletedIds: s.pendingDeletedIds.filter(
            (id) => !ids.includes(id),
          ),
        })),

      clearPendingCreateIds: (ids) =>
        set((s) => ({
          pendingCreateIds: s.pendingCreateIds.filter((id) => !ids.includes(id)),
        })),

      setPullCursor: (iso) => set({ pullCursor: iso }),

      markSynced: (sent) => {
        if (sent.length === 0) return;
        set((s) => {
          const live = new Set(s.tasks.map((t) => t.id));
          // Also forgets tasks that are gone, so the map can't grow forever.
          const syncedVersions = Object.fromEntries(
            Object.entries(s.syncedVersions).filter(([id]) => live.has(id)),
          );
          for (const task of sent) {
            if (live.has(task.id)) syncedVersions[task.id] = task.updatedAt.getTime();
          }
          return { syncedVersions };
        });
      },

      applyRemoteRows: (rows, hasProjectColumn) => {
        if (rows.length === 0) return;
        set((s) => mergeRemoteTasks(s, rows, hasProjectColumn));
      },

      setSharedCursor: (projectId, iso) =>
        set((s) => ({ sharedCursors: { ...s.sharedCursors, [projectId]: iso } })),

      setSyncedUserId: (userId) => set({ syncedUserId: userId }),

      resetForAccount: (userId) =>
        set({
          tasks: [],
          pendingDeletedIds: [],
          pendingCreateIds: [],
          lastPulledAt: null,
          pullCursor: null,
          syncedVersions: {},
          sharedCursors: {},
          syncedUserId: userId,
        }),

      upsertFromRemote: (task) =>
        set((s) => {
          // An event imported on two devices (or before the first pull) gets a
          // different id on each; the server's copy wins so only one survives.
          const tasks = task.icsUid
            ? s.tasks.filter((t) => t.id === task.id || t.icsUid !== task.icsUid)
            : [...s.tasks];
          const syncedVersions = {
            ...s.syncedVersions,
            [task.id]: task.updatedAt.getTime(),
          };
          const index = tasks.findIndex((t) => t.id === task.id);
          if (index === -1) return { tasks: [...tasks, task], syncedVersions };
          tasks[index] = task;
          return { tasks, syncedVersions };
        }),

      applyUndo: (restore, remove) =>
        set((s) => {
          // A fresh updatedAt makes the restored copy win last-write-wins and
          // go out on the next push (with deleted_at cleared if it had been
          // deleted on the server already).
          const now = new Date();
          const restoredById = new Map(
            restore.map((t) => [t.id, { ...t, updatedAt: now }]),
          );
          const removed = new Set(remove);
          const tasks = s.tasks
            .filter((t) => !removed.has(t.id))
            .map((t) => restoredById.get(t.id) ?? t);
          const present = new Set(tasks.map((t) => t.id));
          for (const task of restoredById.values()) {
            if (!present.has(task.id)) tasks.push(task);
          }
          const pendingDeletedIds = new Set(
            s.pendingDeletedIds.filter((id) => !restoredById.has(id)),
          );
          for (const id of removed) pendingDeletedIds.add(id);
          return {
            tasks,
            pendingCreateIds: s.pendingCreateIds.filter((id) => !removed.has(id)),
            pendingDeletedIds: [...pendingDeletedIds],
          };
        }),

      removeFromRemote: (id) =>
        set((s) => {
          // The other device tombstones subtasks too, but drop them now so a
          // pull that lands mid-way never leaves orphans on screen.
          const removed = new Set([id, ...collectDescendantIds(s.tasks, id)]);
          return { tasks: s.tasks.filter((t) => !removed.has(t.id)) };
        }),
    }),
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        tasks: state.tasks,
        pendingDeletedIds: state.pendingDeletedIds,
        pendingCreateIds: state.pendingCreateIds,
        lastPulledAt: state.lastPulledAt,
        pullCursor: state.pullCursor,
        syncedVersions: state.syncedVersions,
        sharedCursors: state.sharedCursors,
        syncedUserId: state.syncedUserId,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<{
          tasks: unknown[];
          categories: LegacyCategory[];
          pendingDeletedIds: string[];
          pendingCreateIds: string[];
          lastPulledAt: string | null;
          pullCursor: string | null;
          syncedVersions: Record<string, unknown>;
          sharedCursors: Record<string, unknown>;
          syncedUserId: string | null;
        }>;
        const base = current as TasksState;
        const rawTasks = p?.tasks;
        const legacyCats = p?.categories;
        return {
          ...base,
          tasks: Array.isArray(rawTasks)
            ? mergePersistedTasks(rawTasks, legacyCats)
            : base.tasks,
          pendingDeletedIds: Array.isArray(p?.pendingDeletedIds)
            ? p.pendingDeletedIds
            : base.pendingDeletedIds,
          pendingCreateIds: Array.isArray(p?.pendingCreateIds)
            ? p.pendingCreateIds
            : base.pendingCreateIds,
          lastPulledAt: typeof p?.lastPulledAt === "string" ? p.lastPulledAt : null,
          pullCursor: typeof p?.pullCursor === "string" ? p.pullCursor : null,
          syncedVersions:
            p?.syncedVersions && typeof p.syncedVersions === "object"
              ? Object.fromEntries(
                  Object.entries(p.syncedVersions).filter(
                    (e): e is [string, number] => typeof e[1] === "number",
                  ),
                )
              : {},
          sharedCursors:
            p?.sharedCursors && typeof p.sharedCursors === "object"
              ? Object.fromEntries(
                  Object.entries(p.sharedCursors).filter(
                    (e): e is [string, string] => typeof e[1] === "string",
                  ),
                )
              : {},
          syncedUserId: typeof p?.syncedUserId === "string" ? p.syncedUserId : null,
        };
      },
    },
  ),
);

// Other windows (e.g. the cognition quick-add bar) write to the same
// localStorage key; reload so this window shows their tasks and doesn't
// overwrite them with a stale copy on its next save.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      void useTasksStore.persist.rehydrate();
    }
  });
}

export const useTasks = useTasksStore;
