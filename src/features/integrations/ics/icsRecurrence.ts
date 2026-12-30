// Expands an RRULE (RFC 5545) into calendar days. Works on plain days, held as
// UTC midnights; the caller puts the time and time zone back, so a 9am class
// stays at 9am across a clock change.

import { DateTime } from "luxon";

const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
/** Stops a nonsense rule (Feb 30, forever) from looping without end. */
const MAX_PERIODS = 50_000;

type ByDay = { weekday: number; ordinal?: number };

export type IcsRule = {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count?: number;
  /** Raw UNTIL value; it can be a date or a date-time. */
  until?: string;
  byDay?: ByDay[];
  byMonthDay?: number[];
  byMonth?: number[];
  bySetPos?: number[];
  weekStart: number;
};

/** Null when the rule uses something this can't expand correctly. */
export function parseIcsRule(raw: string): IcsRule | null {
  const parts = new Map(
    raw
      .trim()
      .toUpperCase()
      .split(";")
      .filter(Boolean)
      .map((part) => {
        const eq = part.indexOf("=");
        return [part.slice(0, eq), part.slice(eq + 1)] as const;
      }),
  );
  const freq = parts.get("FREQ");
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") {
    return null;
  }
  for (const key of ["BYHOUR", "BYMINUTE", "BYSECOND", "BYYEARDAY", "BYWEEKNO"]) {
    if (parts.has(key)) return null;
  }

  const numbers = (key: string) => {
    const list = parts.get(key)?.split(",").map(Number).filter(Number.isInteger);
    return list?.length ? list : undefined;
  };
  const byDay = parts.get("BYDAY")?.split(",").flatMap((value): ByDay[] => {
    const m = value.match(/^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/);
    if (!m) return [];
    return [
      {
        weekday: WEEKDAYS.indexOf(m[2]) + 1,
        ...(m[1] ? { ordinal: Number(m[1]) } : {}),
      },
    ];
  });
  const byMonth = numbers("BYMONTH");
  // "The 20th Monday of the year": ordinals would count across the year.
  if (freq === "YEARLY" && byDay?.length && !byMonth) return null;

  const count = Number(parts.get("COUNT"));
  return {
    freq,
    interval: Math.max(1, Math.floor(Number(parts.get("INTERVAL"))) || 1),
    ...(count >= 1 ? { count } : {}),
    ...(parts.get("UNTIL") ? { until: parts.get("UNTIL") } : {}),
    ...(byDay?.length ? { byDay } : {}),
    byMonthDay: numbers("BYMONTHDAY"),
    byMonth,
    bySetPos: numbers("BYSETPOS"),
    weekStart: Math.max(1, WEEKDAYS.indexOf(parts.get("WKST") ?? "MO") + 1),
  };
}

function matchesMonthDay(day: DateTime, monthDays: number[] | undefined): boolean {
  if (!monthDays) return true;
  const fromEnd = day.day - day.daysInMonth! - 1;
  return monthDays.includes(day.day) || monthDays.includes(fromEnd);
}

function matchesWeekday(day: DateTime, byDay: ByDay[] | undefined): boolean {
  if (!byDay) return true;
  const nth = Math.ceil(day.day / 7);
  const nthFromEnd = -Math.ceil((day.daysInMonth! - day.day + 1) / 7);
  return byDay.some(
    ({ weekday, ordinal }) =>
      weekday === day.weekday &&
      (ordinal === undefined || ordinal === nth || ordinal === nthFromEnd),
  );
}

function daysInPeriod(rule: IcsRule, start: DateTime, index: number): DateTime[] {
  const step = index * rule.interval;
  const inMonths = (day: DateTime) => !rule.byMonth || rule.byMonth.includes(day.month);

  if (rule.freq === "DAILY") {
    const day = start.plus({ days: step });
    const plainDays = rule.byDay?.map(({ weekday }) => ({ weekday }));
    return inMonths(day) &&
      matchesMonthDay(day, rule.byMonthDay) &&
      matchesWeekday(day, plainDays)
      ? [day]
      : [];
  }

  if (rule.freq === "WEEKLY") {
    const weekStart = start
      .minus({ days: (start.weekday - rule.weekStart + 7) % 7 })
      .plus({ weeks: step });
    const weekdays = rule.byDay?.map((d) => d.weekday) ?? [start.weekday];
    return Array.from({ length: 7 }, (_, i) => weekStart.plus({ days: i })).filter(
      (day) => weekdays.includes(day.weekday) && inMonths(day),
    );
  }

  const inMonth = (first: DateTime) =>
    Array.from({ length: first.daysInMonth! }, (_, i) => first.plus({ days: i })).filter(
      (day) =>
        rule.byDay || rule.byMonthDay
          ? matchesMonthDay(day, rule.byMonthDay) && matchesWeekday(day, rule.byDay)
          : day.day === start.day,
    );

  if (rule.freq === "MONTHLY") {
    const first = start.startOf("month").plus({ months: step });
    return inMonths(first) ? inMonth(first) : [];
  }

  const year = start.startOf("year").plus({ years: step });
  const months =
    rule.byMonth ??
    (rule.byMonthDay ? Array.from({ length: 12 }, (_, i) => i + 1) : [start.month]);
  return [...months].sort((a, b) => a - b).flatMap((month) => inMonth(year.set({ month })));
}

/**
 * Days the rule falls on, in order, from `start` (always the first one, as the
 * spec says) until `isPast` returns true or the rule runs out.
 */
export function* expandIcsRule(
  rule: IcsRule,
  start: DateTime,
  isPast: (day: DateTime) => boolean,
): Generator<DateTime> {
  let emitted = 1;
  yield start;

  for (let index = 0; index < MAX_PERIODS; index += 1) {
    let days = daysInPeriod(rule, start, index);
    if (rule.bySetPos) {
      const picked = new Set(
        rule.bySetPos.map((pos) => (pos > 0 ? pos - 1 : days.length + pos)),
      );
      days = days.filter((_, i) => picked.has(i));
    }
    for (const day of days) {
      if (day <= start) continue;
      if (rule.count !== undefined && emitted >= rule.count) return;
      if (isPast(day)) return;
      emitted += 1;
      yield day;
    }
    // Periods with no matching day still have to end somewhere.
    if (
      days.length === 0 &&
      isPast(
        start.plus(
          rule.freq === "DAILY"
            ? { days: index * rule.interval }
            : rule.freq === "WEEKLY"
              ? { weeks: (index - 1) * rule.interval }
              : rule.freq === "MONTHLY"
                ? { months: (index - 1) * rule.interval }
                : { years: (index - 1) * rule.interval },
        ),
      )
    ) {
      return;
    }
  }
}
