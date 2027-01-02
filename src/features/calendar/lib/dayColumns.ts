import { DateTime } from "luxon";
import { isMinuteInBlockWindow } from "@/features/blocks/taskBlocks";
import type { BlockConfig, CalendarTaskRow } from "@/types";

export type DayColumn = {
  key: string;
  label: string;
  /** Block new and dropped tasks are filed under; absent on "Anytime". */
  block?: string;
  rows: CalendarTaskRow[];
};

/** Used until the user sets up their own blocks. */
const FALLBACK_BLOCKS: BlockConfig[] = [
  { name: "Morning", startMinutes: 5 * 60, endMinutes: 12 * 60 },
  { name: "Afternoon", startMinutes: 12 * 60, endMinutes: 17 * 60 },
  { name: "Evening", startMinutes: 17 * 60, endMinutes: 5 * 60 },
];

/** Date-only tasks are stored at 11:59 PM, all-day events at midnight. */
export function isDateOnly(date: Date): boolean {
  const { hour, minute } = DateTime.fromJSDate(date);
  return (hour === 23 && minute === 59) || (hour === 0 && minute === 0);
}

function minuteOfDay(dt: DateTime): number {
  return dt.hour * 60 + dt.minute;
}

/** The next unfinished timed task on `day`, when `day` is today. */
export function findNextUp(
  rows: CalendarTaskRow[],
  day: DateTime,
  now: DateTime,
): CalendarTaskRow | undefined {
  if (!day.hasSame(now, "day")) return undefined;
  return rows.find(
    ({ task, displayDueDate }) =>
      !task.done &&
      !isDateOnly(displayDueDate) &&
      displayDueDate.getTime() > now.toMillis(),
  );
}

/** "50 min", "2 h", "2 h 10". */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  const hours = Math.floor(minutes / 60);
  return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
}

/**
 * Splits a day's tasks into one column per block, plus "Anytime". A task's own
 * block wins over its time. Empty blocks that are already over are dropped,
 * and today's finished ones move to the end so the current block leads.
 */
export function buildDayColumns(
  rows: CalendarTaskRow[],
  blockConfigs: BlockConfig[],
  day: DateTime,
  now: DateTime,
): DayColumn[] {
  const blocks = [...(blockConfigs.length ? blockConfigs : FALLBACK_BLOCKS)].sort(
    (a, b) => a.startMinutes - b.startMinutes,
  );
  const byBlock = new Map<string, CalendarTaskRow[]>(
    blocks.map((block) => [block.name, []]),
  );
  const anytime: CalendarTaskRow[] = [];

  for (const row of rows) {
    const named = row.task.block?.trim().toLowerCase();
    const minute = minuteOfDay(DateTime.fromJSDate(row.displayDueDate));
    const block =
      blocks.find((b) => b.name.toLowerCase() === named) ??
      (isDateOnly(row.displayDueDate)
        ? undefined
        : blocks.find((b) => isMinuteInBlockWindow(minute, b)));
    (block ? byBlock.get(block.name)! : anytime).push(row);
  }

  const nextUp = findNextUp(rows, day, now);
  const rank = (row: CalendarTaskRow) =>
    row === nextUp ? 0 : row.task.done ? 2 : 1;
  const arrange = (list: CalendarTaskRow[]) =>
    [...list].sort((a, b) => rank(a) - rank(b));

  const isToday = day.hasSame(now, "day");
  const isPastDay = day.endOf("day") < now;
  const nowMinute = minuteOfDay(now);
  const isOver = (block: BlockConfig) =>
    isPastDay ||
    (isToday &&
      block.startMinutes < block.endMinutes &&
      block.endMinutes <= nowMinute);

  const leading: DayColumn[] = [];
  const finished: DayColumn[] = [];
  for (const block of blocks) {
    const list = byBlock.get(block.name)!;
    if (isOver(block) && list.length === 0) continue;
    const allDone = list.every((row) => row.task.done);
    (isToday && isOver(block) && allDone ? finished : leading).push({
      key: `block:${block.name}`,
      label: block.name,
      block: block.name,
      rows: arrange(list),
    });
  }

  return [
    ...leading,
    { key: "anytime", label: "Anytime", rows: arrange(anytime) },
    ...finished,
  ];
}
