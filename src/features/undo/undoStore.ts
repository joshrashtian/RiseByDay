// Undo / redo for task changes.
//
// Every recorded action keeps the `tasks` array from just before and just
// after it. The store updates immutably, so unchanged tasks are the same
// objects in both: comparing by identity gives exactly the tasks the action
// touched, without copying anything. Undo puts those back.
//
// A task that changed again since (a sync pulled a newer copy, a later edit)
// is no longer the "after" object, and is left alone: undo never overwrites
// work it didn't do.
//
// Not persisted, and per window: each window has its own stack.

import { create } from "zustand";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { Task } from "@/types";
import { isTauri } from "@/lib/tauriEnv";
import { useTasksStore } from "@/features/tasks/tasksStore";

const MAX_ENTRIES = 50;

type UndoEntry = {
  label: string;
  before: Task[];
  after: Task[];
};

export type UndoNotice = {
  id: number;
  message: string;
  /** Offer an Undo button (fresh deletes); otherwise it's just a status. */
  canUndo: boolean;
};

type UndoState = {
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  notice: UndoNotice | null;
  dismissNotice: () => void;
};

export const useUndoStore = create<UndoState>()((set) => ({
  undoStack: [],
  redoStack: [],
  notice: null,
  dismissNotice: () => set({ notice: null }),
}));

let noticeId = 0;
function notify(message: string, canUndo = false) {
  noticeId += 1;
  useUndoStore.setState({ notice: { id: noticeId, message, canUndo } });
}

// ── Recording ─────────────────────────────────────────────────────────────

let suspended = 0;

/** Runs `fn` without recording it: for changes the app makes on its own
 * (feed imports, sync-driven moves) rather than the user. */
export function withoutUndo<T>(fn: () => T): T {
  suspended += 1;
  try {
    return fn();
  } finally {
    suspended -= 1;
  }
}

/** Runs a task action and records it as one undo step. Nested calls (an
 * action that calls another) record once, as the outer one. */
function record<T>(label: string, fn: () => T, notice?: string): T {
  if (suspended > 0) return fn();
  const before = useTasksStore.getState().tasks;
  suspended += 1;
  let result: T;
  try {
    result = fn();
  } finally {
    suspended -= 1;
  }
  const after = useTasksStore.getState().tasks;
  if (after !== before) {
    useUndoStore.setState((s) => ({
      undoStack: [...s.undoStack, { label, before, after }].slice(-MAX_ENTRIES),
      redoStack: [],
    }));
    if (notice) notify(notice, true);
  }
  return result;
}

// ── Applying ──────────────────────────────────────────────────────────────

/** Moves the tasks an entry changed from its `from` state back to `to`.
 * Returns false when every one of them has changed since. */
function revert(from: Task[], to: Task[]): boolean {
  const fromById = new Map(from.map((t) => [t.id, t]));
  const toById = new Map(to.map((t) => [t.id, t]));
  const current = useTasksStore.getState().tasks;
  const currentById = new Map(current.map((t) => [t.id, t]));

  const touched = new Set<string>();
  for (const id of new Set([...fromById.keys(), ...toById.keys()])) {
    if (fromById.get(id) !== toById.get(id)) touched.add(id);
  }

  const restore: Task[] = [];
  const remove: string[] = [];
  for (const id of touched) {
    // Changed again since this step: leave it.
    if (currentById.get(id) !== fromById.get(id)) continue;
    const target = toById.get(id);
    if (target) restore.push(target);
    else remove.push(id);
  }
  if (restore.length === 0 && remove.length === 0) return false;

  // Keep the original order for tasks coming back.
  const order = new Map(to.map((t, i) => [t.id, i]));
  restore.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  useTasksStore.getState().applyUndo(restore, remove);
  return true;
}

export function undo(): void {
  const entry = useUndoStore.getState().undoStack.at(-1);
  if (!entry) {
    notify("Nothing to undo");
    return;
  }
  const beforeUndo = useTasksStore.getState().tasks;
  const applied = revert(entry.after, entry.before);
  const afterUndo = useTasksStore.getState().tasks;
  useUndoStore.setState((s) => ({
    undoStack: s.undoStack.slice(0, -1),
    redoStack: applied
      ? [...s.redoStack, { label: entry.label, before: afterUndo, after: beforeUndo }]
      : s.redoStack,
  }));
  notify(applied ? `Undid ${entry.label}` : `Can't undo ${entry.label}: it changed since`);
}

export function redo(): void {
  const entry = useUndoStore.getState().redoStack.at(-1);
  if (!entry) {
    notify("Nothing to redo");
    return;
  }
  // A redo entry is stored with before = state after the undo, after = state
  // before it, so reverting it is the same operation as undo.
  const beforeRedo = useTasksStore.getState().tasks;
  const applied = revert(entry.before, entry.after);
  const afterRedo = useTasksStore.getState().tasks;
  useUndoStore.setState((s) => ({
    redoStack: s.redoStack.slice(0, -1),
    undoStack: applied
      ? [...s.undoStack, { label: entry.label, before: beforeRedo, after: afterRedo }]
      : s.undoStack,
  }));
  notify(applied ? `Redid ${entry.label}` : `Can't redo ${entry.label}: it changed since`);
}

// ── Wiring ────────────────────────────────────────────────────────────────

function titleOf(id: string): string {
  const task = useTasksStore.getState().tasks.find((t) => t.id === id);
  const title = task?.title.trim();
  if (!title) return "task";
  return `“${title.length > 40 ? `${title.slice(0, 39)}…` : title}”`;
}

type TaskActions = ReturnType<typeof useTasksStore.getState>;

let installed = false;

/**
 * Wraps the user-facing task actions so each call records an undo step.
 * Remote and bulk actions (sync, feed imports) are left unwrapped. Titles and
 * notes are left to the text field's own undo.
 */
export function installTaskUndo(): void {
  if (installed) return;
  installed = true;
  const original = useTasksStore.getState();

  const wrapped: Partial<TaskActions> = {
    addTask: (payload) =>
      record(`adding “${payload.title.trim() || "task"}”`, () => original.addTask(payload)),
    addSubtask: (parentId, title) =>
      record("adding a subtask", () => original.addSubtask(parentId, title)),
    updateTask: (id, payload) =>
      record(`editing ${titleOf(id)}`, () => original.updateTask(id, payload)),
    setTaskSchedule: (id, dueDate, endDate) =>
      record(`rescheduling ${titleOf(id)}`, () =>
        original.setTaskSchedule(id, dueDate, endDate),
      ),
    toggleTask: (id) => {
      const task = useTasksStore.getState().tasks.find((t) => t.id === id);
      const verb = task?.done ? "reopening" : "completing";
      return record(`${verb} ${titleOf(id)}`, () => original.toggleTask(id));
    },
    removeTask: (id) => {
      const title = titleOf(id);
      return record(`deleting ${title}`, () => original.removeTask(id), `Deleted ${title}`);
    },
    duplicateTask: (id) =>
      record(`duplicating ${titleOf(id)}`, () => original.duplicateTask(id)),
    setTaskCategory: (id, category) =>
      record(`changing the category of ${titleOf(id)}`, () =>
        original.setTaskCategory(id, category),
      ),
    setTaskProject: (id, projectId) =>
      record(`moving ${titleOf(id)}`, () => original.setTaskProject(id, projectId)),
    setTaskBlock: (id, block) =>
      record(`changing the block of ${titleOf(id)}`, () => original.setTaskBlock(id, block)),
    setTaskTags: (id, tags) =>
      record(`changing the tags of ${titleOf(id)}`, () => original.setTaskTags(id, tags)),
  };

  useTasksStore.setState(wrapped);
}

// ── Shortcut ──────────────────────────────────────────────────────────────

function isEditable(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.isContentEditable ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

/** Text undo inside a focused field; otherwise undo the last task change. */
export function handleUndoShortcut(kind: "undo" | "redo"): void {
  if (isEditable(document.activeElement)) {
    document.execCommand(kind);
    return;
  }
  if (kind === "undo") undo();
  else redo();
}

let shortcutsInstalled = false;

/**
 * Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z. In the desktop app the Edit menu owns those
 * keys and sends "menu-undo" / "menu-redo" to the focused window only; in a
 * plain browser (`bun run dev`) a keydown listener stands in.
 */
export function installUndoShortcuts(): void {
  if (shortcutsInstalled) return;
  shortcutsInstalled = true;

  if (isTauri()) {
    const win = getCurrentWebviewWindow();
    void win.listen("menu-undo", () => handleUndoShortcut("undo"));
    void win.listen("menu-redo", () => handleUndoShortcut("redo"));
    return;
  }

  window.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    if (event.key.toLowerCase() !== "z") return;
    // Leave text fields to the browser's own undo.
    if (isEditable(document.activeElement)) return;
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  });
}
