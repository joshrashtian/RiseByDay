import { useEffect, useMemo, useState } from "react";
import { DateTime } from "luxon";
import { IoAdd } from "react-icons/io5";
import { useSettingsStore } from "@/features/settings/settingsStore";
import type { Task } from "@/types";
import { tasksByDueDateKeyInRange } from "../lib/calendarUtils";
import {
  buildDayColumns,
  findNextUp,
  formatCountdown,
} from "../lib/dayColumns";
import { DayTaskCard } from "./DayTaskCard";
import DayWidgets from "./DayWidgets";

/** Cards stacked in a column before it wraps into another one beside it. */
const ROWS_PER_COLUMN = 3;

type DayViewProps = {
  day: DateTime;
  tasks: Task[];
  onToggleTask: (id: string) => void;
  onEditTask?: (task: Task) => void;
  onDeleteTask?: (taskId: string) => void;
  onDuplicateTask?: (taskId: string) => void;
  onAddTaskForDay: (day: DateTime, block?: string) => void;
};

function useNow(): DateTime {
  const [now, setNow] = useState(() => DateTime.local());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(DateTime.local()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function DayAgendaView({
  day,
  tasks,
  onToggleTask,
  onEditTask,
  onDeleteTask,
  onDuplicateTask,
  onAddTaskForDay,
}: DayViewProps) {
  const now = useNow();
  const blockConfigs = useSettingsStore((s) => s.blockConfigs);
  const dayIso = day.toISODate() ?? "";

  const rows = useMemo(
    () =>
      tasksByDueDateKeyInRange(tasks, day.startOf("day"), day.endOf("day")).get(
        dayIso,
      ) ?? [],
    [tasks, day, dayIso],
  );
  const nextUp = findNextUp(rows, day, now);
  const columns = buildDayColumns(rows, blockConfigs, day, now);

  return (
    // The bottom padding keeps cards clear of the floating command bar.
    <div className="h-full min-h-0 px-6 pb-20 pt-4">
      <div className="h-full overflow-auto">
        <div className="flex h-full min-h-108 w-max gap-6 pb-2">
          <DayWidgets day={day} />
          {columns.map((column) => {
            const units =
              column.rows.length + (nextUp && column.rows.includes(nextUp) ? 1 : 0);
            // Full columns add from the heading, so no lone tile wraps over.
            const showAddTile = units === 0 || units % ROWS_PER_COLUMN !== 0;
            const addLabel = column.block
              ? `Add to ${column.label.toLowerCase()}`
              : "Add for anytime";
            const add = () => onAddTaskForDay(day, column.block);
            return (
              <section
                key={column.key}
                className="flex shrink-0 flex-col rounded-2xl"
                data-calendar-drop="all-day"
                data-calendar-day={dayIso}
                data-calendar-block={column.block ?? ""}
              >
                <div className="flex items-center justify-between pb-2">
                  <h2 className="text-lg font-bold text-ink">{column.label}</h2>
                  {!showAddTile ? (
                    <button
                      type="button"
                      onClick={add}
                      aria-label={addLabel}
                      title={addLabel}
                      className="rounded-full p-1 text-muted transition-colors hover:bg-sunken hover:text-ink"
                    >
                      <IoAdd className="h-5 w-5" aria-hidden />
                    </button>
                  ) : null}
                </div>
                <ul className="grid min-h-0 flex-1 auto-cols-[min(20.5rem,80vw)] grid-flow-col grid-rows-3 gap-3">
                  {column.rows.map((row) => (
                    <DayTaskCard
                      key={row.rowKey}
                      row={row}
                      countdown={
                        row === nextUp
                          ? formatCountdown(
                              row.displayDueDate.getTime() - now.toMillis(),
                            )
                          : undefined
                      }
                      onToggle={onToggleTask}
                      onEdit={onEditTask}
                      onDelete={onDeleteTask}
                      onDuplicate={onDuplicateTask}
                    />
                  ))}
                  {showAddTile ? (
                    <li className="min-h-0">
                      <button
                        type="button"
                        onClick={add}
                        className="h-full w-full rounded-2xl border-2 border-dashed border-line-strong text-sm font-bold text-muted transition-colors hover:bg-sunken hover:text-ink"
                      >
                        {addLabel}
                      </button>
                    </li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
