import { DateTime } from "luxon";
import { motion } from "motion/react";
import { IoCheckmark } from "react-icons/io5";
import { useContextMenu } from "@/app/providers/ContextMenuProvider";
import { useTaskInfoPopup } from "@/features/tasks/hooks/useTaskInfoPopup";
import { isIcsTask } from "@/features/tasks/lib/icsTasks";
import { resolveTaskCardVisual } from "@/features/tasks/lib/taskCategories";
import type { CalendarTaskRow, Task } from "@/types";
import { isDateOnly } from "../lib/dayColumns";

const PRIORITY_LEVEL = { low: 1, medium: 2, high: 3 } as const;

function PriorityBars({ task }: { task: Task }) {
  const level = task.critical
    ? 3
    : task.priority
      ? PRIORITY_LEVEL[task.priority]
      : 0;
  if (level === 0) return null;
  const label = task.critical ? "Critical" : `${task.priority} priority`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="flex shrink-0 items-end gap-0.5"
    >
      {[6, 9, 13].map((height, i) => (
        <span
          key={height}
          className={`w-1 rounded-[1px] bg-current ${i < level ? "" : "opacity-30"}`}
          style={{ height }}
        />
      ))}
    </span>
  );
}

function timeLabel({ task, displayDueDate }: CalendarTaskRow): string {
  if (isDateOnly(displayDueDate)) return "Anytime";
  const start = DateTime.fromJSDate(displayDueDate);
  const clock = start.toFormat(start.minute === 0 ? "h a" : "h:mm a");
  const isDeadline =
    !task.endDate && (task.kind === "task" || task.kind === "canvas-ics");
  return isDeadline ? `Due ${clock}` : clock;
}

export function DayTaskCard({
  row,
  countdown,
  onToggle,
  onEdit,
  onDelete,
  onDuplicate,
}: {
  row: CalendarTaskRow;
  /** Time left until this task. Set on the next one up, which is drawn tall. */
  countdown?: string;
  onToggle: (id: string) => void;
  onEdit?: (task: Task) => void;
  onDelete?: (id: string) => void;
  onDuplicate?: (id: string) => void;
}) {
  const { task } = row;
  const { openMenu } = useContextMenu();
  const openTaskInfo = useTaskInfoPopup();
  const visual = resolveTaskCardVisual(task);
  // Imported events can't be completed, so they get no checkbox.
  const canToggle = !isIcsTask(task);

  return (
    <motion.li
      layout="position"
      className={`relative flex min-h-0 flex-col justify-between overflow-hidden rounded-2xl p-4 transition-[filter,opacity] hover:brightness-105 ${
        countdown ? "row-span-2" : ""
      } ${task.done ? "opacity-55 saturate-[0.7]" : ""}`}
      style={{ backgroundColor: visual.color, color: visual.onColor }}
      onContextMenu={(e) =>
        openMenu(e, [
          ...(onEdit
            ? [
                {
                  id: `edit-${task.id}`,
                  label: "Edit task…",
                  onSelect: () => onEdit(task),
                },
              ]
            : []),
          ...(canToggle
            ? [
                {
                  id: `toggle-${task.id}`,
                  label: task.done ? "Mark not done" : "Mark done",
                  onSelect: () => onToggle(task.id),
                },
              ]
            : []),
          ...(onDuplicate
            ? [
                {
                  id: `duplicate-${task.id}`,
                  label: "Duplicate task",
                  onSelect: () => onDuplicate(task.id),
                },
              ]
            : []),
          ...(onDelete
            ? [
                {
                  id: `delete-${task.id}`,
                  label: "Delete",
                  onSelect: () => onDelete(task.id),
                  destructive: true,
                },
              ]
            : []),
        ])
      }
    >
      <button
        type="button"
        aria-label={`Open ${task.title}`}
        className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-current"
        onClick={() =>
          openTaskInfo(task, {
            onToggle: () => onToggle(task.id),
            onEdit: onEdit ? () => onEdit(task) : undefined,
            onDelete: onDelete ? () => onDelete(task.id) : undefined,
          })
        }
      />

      <div className="pointer-events-none flex items-center justify-between gap-3 text-sm font-bold">
        <time dateTime={row.displayDueDate.toISOString()}>{timeLabel(row)}</time>
        <PriorityBars task={task} />
      </div>

      {countdown ? (
        <p className="pointer-events-none truncate font-display text-6xl leading-none">
          {countdown}
        </p>
      ) : null}

      <div className="pointer-events-none flex items-end justify-between gap-3">
        <h3
          className={`line-clamp-2 min-w-0 wrap-break-word font-bold leading-tight tracking-tight ${
            countdown ? "text-3xl" : "text-xl"
          } ${task.done ? "line-through" : ""}`}
        >
          {task.title}
        </h3>
        {canToggle ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={task.done}
            aria-label={`Mark ${task.title} ${task.done ? "not done" : "done"}`}
            onClick={() => onToggle(task.id)}
            className="pointer-events-auto relative grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-current transition-transform hover:scale-110 active:scale-95"
          >
            {task.done ? <IoCheckmark className="h-4 w-4" aria-hidden /> : null}
          </button>
        ) : null}
      </div>
    </motion.li>
  );
}
