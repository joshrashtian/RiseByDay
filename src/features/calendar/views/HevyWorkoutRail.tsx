import { DateTime } from "luxon";
import type { HevyWorkoutSummary } from "@/features/integrations/hevy/hevyStore";
import { HevyLogo } from "@/features/integrations/hevy/HevyLogo";
import { Tooltip, TooltipTrigger } from "@/ui/tooltip/tooltip";

const MINUTES_PER_DAY = 24 * 60;
/** Keeps a very short (or end-less) workout hoverable. */
const MIN_BAR_MINUTES = 15;

function minuteOfDay(dt: DateTime, day: DateTime): number {
  const minutes = dt.diff(day.startOf("day"), "minutes").minutes;
  return Math.max(0, Math.min(MINUTES_PER_DAY, minutes));
}

function formatDuration(start: DateTime, end: DateTime): string {
  const mins = Math.max(0, Math.round(end.diff(start, "minutes").minutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Workouts that overlap `day`, in local time. */
export function workoutsForDay(
  workouts: HevyWorkoutSummary[],
  day: DateTime,
): HevyWorkoutSummary[] {
  const dayStart = day.startOf("day");
  const dayEnd = day.endOf("day");
  return workouts.filter((w) => {
    const start = DateTime.fromISO(w.start);
    const end = DateTime.fromISO(w.end);
    return start <= dayEnd && end >= dayStart;
  });
}

function totalSets(w: HevyWorkoutSummary): number {
  return w.exercises.reduce((sum, e) => sum + e.sets, 0);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * Labelled, translucent block behind a day column's events marking a Hevy
 * workout, so the session reads at a glance without hovering. The block itself
 * ignores the pointer (slot clicks and drags pass through); only the label
 * takes hover/focus and opens the exercise breakdown.
 */
export function HevyWorkoutBlocks({
  day,
  workouts,
  rightInset = 0,
}: {
  day: DateTime;
  workouts: HevyWorkoutSummary[];
  /** Space left free on the right edge, e.g. for the listening rail. */
  rightInset?: number;
}) {
  if (workouts.length === 0) return null;

  return (
    <div
      className="pointer-events-none absolute inset-y-0 left-0 z-[5]"
      style={{ right: rightInset }}
      aria-label="Hevy workouts"
    >
      {workouts.map((w) => {
        const startDt = DateTime.fromISO(w.start);
        const endDt = DateTime.fromISO(w.end);
        const start = minuteOfDay(startDt, day);
        const end = Math.max(
          minuteOfDay(endDt, day),
          Math.min(MINUTES_PER_DAY, start + MIN_BAR_MINUTES),
        );
        const duration = formatDuration(startDt, endDt);
        const sets = totalSets(w);
        const timeRange = `${startDt.toFormat("h:mm")} – ${endDt.toFormat("h:mm a")}`;
        const meta = [duration, sets > 0 ? plural(sets, "set") : null]
          .filter(Boolean)
          .join(" · ");
        const shown = w.exercises.slice(0, 8);
        const more = w.exercises.length - shown.length;

        return (
          <div
            key={w.id}
            className="@container absolute left-0.5 right-0.5 overflow-hidden rounded-md border border-[#2F7DF6]/30 bg-[#2F7DF6]/10 dark:border-[#5B9BFF]/35 dark:bg-[#5B9BFF]/15"
            style={{
              top: `${(start / MINUTES_PER_DAY) * 100}%`,
              height: `${((end - start) / MINUTES_PER_DAY) * 100}%`,
            }}
          >
            <Tooltip
              title={w.title}
              description={
                <span className="flex min-w-48 flex-col gap-2">
                  <span className="opacity-70">
                    {timeRange} · {meta}
                  </span>
                  {shown.length > 0 ? (
                    <span className="flex flex-col gap-1">
                      {shown.map((e, i) => (
                        <span key={i} className="flex justify-between gap-4">
                          <span className="truncate">{e.title}</span>
                          <span className="shrink-0 tabular-nums opacity-70">
                            {plural(e.sets, "set")}
                          </span>
                        </span>
                      ))}
                      {more > 0 ? (
                        <span className="opacity-70">+{more} more</span>
                      ) : null}
                    </span>
                  ) : null}
                </span>
              }
              placement="left"
              delay={200}
              icon={<HevyLogo className="size-4 text-black" />}
            >
              <TooltipTrigger
                aria-label={`Workout ${w.title}, ${timeRange}, ${meta}`}
                className="pointer-events-auto flex max-w-full cursor-default flex-col items-start rounded-md px-1.5 py-1 text-left text-[#1A4FA8] outline-none focus-visible:ring-2 focus-visible:ring-[#2F7DF6]/50 dark:text-[#A9C8FF]"
              >
                <span className="flex max-w-full items-center gap-1 text-[11px] font-semibold leading-tight">
                  <HevyLogo className="hidden size-3 shrink-0 @[120px]:block" />
                  <span className="truncate">{w.title}</span>
                </span>
                <span className="hidden max-w-full truncate text-[10px] leading-tight opacity-80 @[110px]:block">
                  {meta}
                </span>
              </TooltipTrigger>
            </Tooltip>
          </div>
        );
      })}
    </div>
  );
}
