// Merges an `.ics` file into the task list, and groups imported events by the
// file they came from. Pure.

import { isIcsTask } from "@/features/tasks/lib/icsTasks";
import type { IcsTaskSource, ImportIcsTaskPayload, Task } from "@/types";
import { baseIcsUid } from "./parseIcsFile";

export type IcsFileImport = {
  source: IcsTaskSource;
  payloads: ImportIcsTaskPayload[];
  /** Every event UID in the file, so its dropped occurrences can be removed. */
  uids: Set<string>;
  range: { from: Date; to: Date };
};

export type IcsImportResult = {
  added: number;
  updated: number;
  removed: number;
};

const GOOGLE_PREFIX = "google:";

function sameTime(a: Date | undefined, b: Date | undefined): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

/**
 * Adds new events, refreshes ones already imported and removes occurrences the
 * file no longer has. Removal only touches events whose UID is in the file:
 * another file with the same name may hold a different calendar. An event that
 * is in two files belongs to the one imported last.
 */
export function reconcileIcsFile(
  current: Task[],
  file: IcsFileImport,
  now: Date,
): IcsImportResult & { tasks: Task[]; removedIds: Set<string> } {
  const incoming = new Map(file.payloads.map((p) => [p.icsUid, p]));
  const seen = new Set<string>();
  const removedIds = new Set<string>();
  let updated = 0;

  const isGone = (task: Task) => {
    const uid = task.icsUid!;
    const base = baseIcsUid(uid);
    if (!file.uids.has(base)) return false;
    // The first occurrence is always in the file unless it was cancelled;
    // later ones are only listed inside the expanded range.
    if (uid === base) return true;
    return (
      task.dueDate !== undefined &&
      task.dueDate >= file.range.from &&
      task.dueDate <= file.range.to
    );
  };

  const tasks = current.map((task) => {
    if (!task.icsUid) return task;
    const payload = incoming.get(task.icsUid);
    if (payload) seen.add(task.icsUid);
    // A Canvas feed owns its copy of the event.
    if (!isIcsTask(task)) return task;
    if (!payload) {
      if (isGone(task)) removedIds.add(task.id);
      return task;
    }

    const description = payload.description?.trim() || undefined;
    const location = payload.classLocation?.trim() || undefined;
    const category = payload.category?.trim() || undefined;
    const source = task.metadata?.ics;
    const sameContent =
      task.title === payload.title &&
      sameTime(task.dueDate, payload.dueDate) &&
      sameTime(task.endDate, payload.endDate) &&
      (task.description || undefined) === description &&
      (task.category || undefined) === category &&
      (task.metadata?.class?.location || undefined) === location;
    // Unchanged events keep their updatedAt, so they aren't pushed again.
    if (
      sameContent &&
      source?.file === file.source.file &&
      source.calendar === file.source.calendar
    ) {
      return task;
    }

    if (!sameContent) updated += 1;
    const { class: _class, ...metadata } = task.metadata ?? {};
    return {
      ...task,
      title: payload.title,
      dueDate: payload.dueDate,
      endDate: payload.endDate,
      description,
      category,
      classLocation: location,
      metadata: {
        ...metadata,
        ...(location ? { class: { location } } : {}),
        ics: file.source,
      },
      updatedAt: now,
    };
  });

  const kept = tasks.filter((task) => !removedIds.has(task.id));
  let added = 0;
  for (const payload of incoming.values()) {
    if (seen.has(payload.icsUid)) continue;
    added += 1;
    const description = payload.description?.trim();
    const location = payload.classLocation?.trim();
    const category = payload.category?.trim();
    kept.push({
      id: crypto.randomUUID(),
      kind: "ics",
      title: payload.title,
      done: false,
      createdAt: now,
      updatedAt: now,
      dueDate: payload.dueDate,
      ...(payload.endDate ? { endDate: payload.endDate } : {}),
      ...(category ? { category } : {}),
      ...(description ? { description } : {}),
      ...(location ? { classLocation: location } : {}),
      metadata: { ...(location ? { class: { location } } : {}), ics: file.source },
      icsUid: payload.icsUid,
    });
  }

  return { tasks: kept, removedIds, added, updated, removed: removedIds.size };
}

/** Identifies the import an ICS task came from. */
export function icsSourceKey(task: Task): string {
  const source = task.metadata?.ics;
  if (source) return JSON.stringify([source.file, source.calendar ?? ""]);
  return task.icsUid?.startsWith(GOOGLE_PREFIX) ? "google" : "unknown";
}

export type IcsSourceGroup = {
  key: string;
  label: string;
  detail?: string;
  count: number;
};

/** Imported files with their event counts, by name. Events from before files
 * were tracked share one entry, last. */
export function groupIcsSources(tasks: Task[]): IcsSourceGroup[] {
  const groups = new Map<string, IcsSourceGroup>();
  for (const task of tasks) {
    if (!isIcsTask(task)) continue;
    const key = icsSourceKey(task);
    const known = groups.get(key);
    if (known) {
      known.count += 1;
      continue;
    }
    const source = task.metadata?.ics;
    groups.set(key, {
      key,
      label: source?.file ?? (key === "google" ? "Google Calendar" : "Earlier imports"),
      ...(source?.calendar ? { detail: source.calendar } : {}),
      count: 1,
    });
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.key === "unknown") - Number(b.key === "unknown") ||
      a.label.localeCompare(b.label),
  );
}
