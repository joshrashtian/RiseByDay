import { isIcsTask } from "@/features/tasks/lib/icsTasks";
import { isOthersTask } from "@/features/projects/projects";
import { collectDescendantIds } from "@/features/tasks/lib/subtasks";
import type { GoogleFetchScope, ImportIcsTaskPayload, Task } from "@/types";
import { googleEventUid } from "./api";

/** Slack at both ends of the fetched range. All-day events are placed by the
 * calendar's time zone, so one on the edge can be missing without being gone. */
const EDGE_MS = 24 * 60 * 60_000;

export type GoogleReconcileResult = {
  tasks: Task[];
  added: number;
  updated: number;
  removedIds: Set<string>;
};

function sameTime(a: Date | undefined, b: Date | undefined): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

/**
 * Brings imported Google events in line with a fresh fetch: adds new ones,
 * refreshes Google-owned fields (title, dates, description, location) and drops
 * events that left the calendar. `done`, notes, category, block, priority and
 * tags belong to the user and are kept.
 *
 * Removal is limited to `scope`, i.e. what was actually fetched: an event in
 * another calendar or outside the date range is missing for other reasons.
 * Collaborators' copies in shared projects are never changed.
 */
export function reconcileGoogleEvents(
  current: Task[],
  payloads: ImportIcsTaskPayload[],
  scope: GoogleFetchScope,
  userId: string | null,
  now: Date,
): GoogleReconcileResult {
  const incoming = new Map<string, ImportIcsTaskPayload>();
  for (const payload of payloads) {
    if (payload.title.trim()) incoming.set(payload.icsUid, payload);
  }

  const prefixes = scope.calendarIds.map((id) => googleEventUid(id, ""));
  const from = scope.timeMin.getTime() + EDGE_MS;
  const to = scope.timeMax.getTime() - EDGE_MS;
  const wasFetched = (task: Task) => {
    const start = task.dueDate?.getTime();
    return (
      start !== undefined &&
      start >= from &&
      start < to &&
      prefixes.some((prefix) => task.icsUid?.startsWith(prefix))
    );
  };

  const seen = new Set<string>();
  const removedIds = new Set<string>();
  let updated = 0;

  const tasks = current.map((task) => {
    if (!task.icsUid || !isIcsTask(task)) return task;
    const payload = incoming.get(task.icsUid);
    if (payload) seen.add(payload.icsUid);
    if (isOthersTask(task, userId)) return task;

    if (!payload) {
      if (wasFetched(task)) {
        removedIds.add(task.id);
        for (const id of collectDescendantIds(current, task.id)) removedIds.add(id);
      }
      return task;
    }

    const title = payload.title.trim();
    const description = payload.description?.trim() || undefined;
    const location = payload.classLocation?.trim() || undefined;
    // Only real changes bump updatedAt, so unchanged events aren't re-pushed.
    // Location is read from metadata: the top-level copy doesn't survive sync.
    if (
      task.title === title &&
      sameTime(task.dueDate, payload.dueDate) &&
      sameTime(task.endDate, payload.endDate) &&
      (task.description || undefined) === description &&
      (task.metadata?.class?.location || undefined) === location
    ) {
      return task;
    }

    updated += 1;
    const { class: oldClass, ...otherMetadata } = task.metadata ?? {};
    const nextClass = {
      ...(oldClass?.grade ? { grade: oldClass.grade } : {}),
      ...(location ? { location } : {}),
    };
    const metadata = {
      ...otherMetadata,
      ...(Object.keys(nextClass).length ? { class: nextClass } : {}),
    };
    return {
      ...task,
      title,
      dueDate: payload.dueDate,
      endDate: payload.endDate,
      description,
      classLocation: location,
      metadata: Object.keys(metadata).length ? metadata : undefined,
      updatedAt: now,
    };
  });

  const kept = removedIds.size ? tasks.filter((t) => !removedIds.has(t.id)) : tasks;

  let added = 0;
  for (const payload of incoming.values()) {
    if (seen.has(payload.icsUid)) continue;
    added += 1;
    const description = payload.description?.trim() || undefined;
    const location = payload.classLocation?.trim() || undefined;
    kept.push({
      id: crypto.randomUUID(),
      kind: "ics",
      title: payload.title.trim(),
      done: false,
      createdAt: now,
      updatedAt: now,
      dueDate: payload.dueDate,
      ...(payload.endDate ? { endDate: payload.endDate } : {}),
      ...(description ? { description } : {}),
      ...(location
        ? { classLocation: location, metadata: { class: { location } } }
        : {}),
      icsUid: payload.icsUid,
    });
  }

  return { tasks: kept, added, updated, removedIds };
}
