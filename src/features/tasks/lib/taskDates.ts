import { DateTime } from "luxon";
import type { Task, TaskRecurrence } from "@/types";
import { normalizeRecurrenceWeekdays } from "@/types/task";

const TIME_PARSE_FORMATS = ["h:mma", "h:mm a", "ha", "h a", "HH:mm", "H:mm"] as const;

function parseTimeFragment(s: string): { hour: number; minute: number } | undefined {
  const lower = s.toLowerCase();
  for (const fmt of TIME_PARSE_FORMATS) {
    const dt = DateTime.fromFormat(s, fmt, { zone: "local" });
    if (dt.isValid) return { hour: dt.hour, minute: dt.minute };
    const dt2 = DateTime.fromFormat(lower, fmt, { zone: "local" });
    if (dt2.isValid) return { hour: dt2.hour, minute: dt2.minute };
  }
  return undefined;
}

/** e.g. 4/163:00pm → Apr 16 (local), 3:00 PM — month/day immediately followed by time, no space. */
function parseCompactMdLocalDateTime(trimmed: string): Date | undefined {
  const now = DateTime.now().setZone("local");
  const slashes = trimmed.match(/\//g)?.length ?? 0;

  if (slashes === 2) {
    const m = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(.+)$/);
    if (!m) return undefined;
    const month = Number(m[1]);
    const day = Number(m[2]);
    const year = Number(m[3]);
    const timeStr = m[4];
    if (month < 1 || month > 12 || day < 1 || day > 31 || !timeStr) return undefined;
    const tm = parseTimeFragment(timeStr);
    if (!tm) return undefined;
    let dt = DateTime.fromObject(
      { year, month, day, hour: tm.hour, minute: tm.minute, second: 0, millisecond: 0 },
      { zone: "local" },
    );
    if (!dt.isValid) return undefined;
    return dt.toJSDate();
  }

  if (slashes !== 1) return undefined;

  const m = trimmed.match(/^(\d{1,2})\/(.+)$/);
  if (!m) return undefined;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return undefined;
  const after = m[2];
  if (!after) return undefined;

  for (const dayLen of [2, 1] as const) {
    if (after.length <= dayLen) continue;
    const dayStr = after.slice(0, dayLen);
    const timeStr = after.slice(dayLen);
    const day = Number(dayStr);
    if (day < 1 || day > 31) continue;
    const tm = parseTimeFragment(timeStr);
    if (!tm) continue;
    let dt = DateTime.fromObject(
      { year: now.year, month, day, hour: tm.hour, minute: tm.minute, second: 0, millisecond: 0 },
      { zone: "local" },
    );
    if (!dt.isValid) continue;
    if (dt.startOf("day") < now.startOf("day")) {
      dt = dt.plus({ years: 1 });
    }
    return dt.toJSDate();
  }

  return undefined;
}

function parseLocalizedLocalDateTime(trimmed: string): Date | undefined {
  const formats = [
    "M/d/yyyy, h:mm a",
    "M/d/yyyy, h:mma",
    "M/d/yyyy h:mm a",
    "M/d/yyyy h:mma",
    "M/d/yy, h:mm a",
    "M/d/yy, h:mma",
    "M/d/yy h:mm a",
    "M/d/yy h:mma",
  ] as const;
  for (const fmt of formats) {
    const dt = DateTime.fromFormat(trimmed, fmt, { zone: "local" });
    if (dt.isValid) return dt.toJSDate();
    const dtLower = DateTime.fromFormat(trimmed.toLowerCase(), fmt, {
      zone: "local",
    });
    if (dtLower.isValid) return dtLower.toJSDate();
  }
  return undefined;
}

export function parseDueLocalInput(value: string): Date | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const dt = DateTime.fromISO(trimmed);
  if (dt.isValid) return dt.toJSDate();
  const localized = parseLocalizedLocalDateTime(trimmed);
  if (localized) return localized;
  return parseCompactMdLocalDateTime(trimmed);
}

/**
 * Value for `<input type="datetime-local" />` when picking a calendar day without
 * a specific time: local end of that day (11:59 PM). Must be `yyyy-MM-ddTHH:mm`
 * with no offset — ISO strings from `toISO()` are invalid for datetime-local and
 * show up empty in the browser.
 */
export function dueLocalInputForCalendarDayEnd(day: DateTime): string {
  const end = day.startOf("day").endOf("day");
  return end.toFormat("yyyy-MM-dd'T'HH:mm");
}

/** Format local DateTime for `<input type="datetime-local" />`. */
export function localInputForDateTime(dt: DateTime): string {
  return dt.toFormat("yyyy-MM-dd'T'HH:mm");
}

export function formatTaskDue(d: Date): string {
  const dt = DateTime.fromJSDate(d);
  // Calendar "date-only" dues are stored as local 11:59 PM (end of day).
  if (dt.hour === 23 && dt.minute === 59) {
    return dt.toLocaleString(DateTime.DATE_MED);
  }
  return dt.toLocaleString(DateTime.DATETIME_MED);
}

export function taskDueToIso(d: Date): string {
  return DateTime.fromJSDate(d).toISO() ?? "";
}


export function isTaskDueToday(d: Date | undefined): boolean {
  if (!d) return false;
  const due = DateTime.fromJSDate(d).startOf("day");
  const today = DateTime.now().startOf("day");
  return due.equals(today);
}

export function isTaskOverdue(d: Date | undefined): boolean {
  if (!d) return false;
  const due = DateTime.fromJSDate(d).startOf("day");
  const today = DateTime.now().startOf("day");
  return due < today;
}

export function isCompletedTaskFromPreviousDay(task: {
  done: boolean;
  dueDate?: Date;
}): boolean {
  if (!task.done || !task.dueDate) return false;
  const due = DateTime.fromJSDate(task.dueDate).startOf("day");
  const today = DateTime.now().startOf("day");
  return due < today;
}

export function advanceRecurrenceDate(
  dueDate: Date,
  recurrence: TaskRecurrence,
): Date {
  const dt = DateTime.fromJSDate(dueDate);
  const { frequency, interval } = recurrence;
  if (frequency === "daily") return dt.plus({ days: interval }).toJSDate();
  if (frequency === "weekly") {
    const weekdays = normalizeRecurrenceWeekdays(recurrence.weekdays);
    if (!weekdays) return dt.plus({ weeks: interval }).toJSDate();
    const nextDayInWeek = weekdays.find((day) => day > dt.weekday);
    if (nextDayInWeek) {
      return dt.plus({ days: nextDayInWeek - dt.weekday }).toJSDate();
    }
    const nextWeekStart = dt.startOf("week").plus({ weeks: Math.max(1, interval) });
    return nextWeekStart
      .plus({ days: weekdays[0] - 1 })
      .set({
        hour: dt.hour,
        minute: dt.minute,
        second: dt.second,
        millisecond: dt.millisecond,
      })
      .toJSDate();
  }
  return dt.plus({ months: interval }).toJSDate();
}

export function isRecurringTaskCompletedToday(task: Pick<Task, "lastCompletedAt">): boolean {
  if (!task.lastCompletedAt) return false;
  const completed = DateTime.fromJSDate(task.lastCompletedAt).startOf("day");
  const today = DateTime.now().startOf("day");
  return completed.equals(today);
}
