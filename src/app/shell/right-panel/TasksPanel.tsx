import { useCallback } from "react";
import { IoAdd, IoPencil, IoTrash } from "react-icons/io5";
import { useShallow } from "zustand/react/shallow";
import { useLocation } from "react-router-dom";
import type { Task } from "@/types";
import { useTodayTasksScope } from "./TodayTasksPanel";
import { useSettingsStore } from "@/features/settings/settingsStore";
import { useHomeFocusStore } from "@/features/home/homeFocusStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import { usePopup } from "@/app/providers/PopupProvider";
import { useRightPanel } from "@/app/providers/RightPanelProvider";
import { useContextMenu } from "@/app/providers/ContextMenuProvider";
import { taskEditorPopupContent } from "@/features/tasks/components/taskEditorPopupContent";
import { isIcsTask } from "@/features/tasks/lib/icsTasks";
import { isCalendarGridPath } from "@/features/calendar/lib/calendarRoutes";
import { useDisplayedBlockName } from "@/features/blocks/useDisplayedBlockName";
import { sidebarTokens as tokens } from "../sidebar/sidebarTokens";

function formatTaskDuration(task: Task): string | null {
  if (!task.dueDate || !task.endDate) return null;
  const mins = Math.round(
    (task.endDate.getTime() - task.dueDate.getTime()) / 60000,
  );
  if (mins <= 0) return null;
  if (mins >= 60) return `${Math.round(mins / 60)} hr`;
  return `${mins} min`;
}

/**
 * Right-panel tab listing today's tasks (scoped to the active block on Home).
 * Rows can be dragged onto Home to focus them, or onto the calendar grid to
 * schedule them.
 */
export function TasksPanel() {
  const location = useLocation();
  const onHome = location.pathname === "/";
  const onCalendar = isCalendarGridPath(location.pathname);
  const canDragTask = onHome || onCalendar;
  const displayedBlockName = useDisplayedBlockName();
  const { panelTasks, activeCount, scopeLabel } = useTodayTasksScope();
  const categoryConfigs = useSettingsStore((s) => s.categoryConfigs);
  const focusedTaskId = useHomeFocusStore((s) => s.focusedTaskId);
  const setFocusedTaskId = useHomeFocusStore((s) => s.setFocusedTaskId);
  const startTaskDrag = useHomeFocusStore((s) => s.startTaskDrag);
  const { tasks, updateTask, removeTask } = useTasksStore(
    useShallow((s) => ({
      tasks: s.tasks,
      updateTask: s.updateTask,
      removeTask: s.removeTask,
    })),
  );
  const { open: openPopup, close: closePopup } = usePopup();
  const contextMenu = useContextMenu();

  const editTask = useCallback(
    (taskId: string) => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;
      openPopup(
        taskEditorPopupContent({ task, updateTask, removeTask, closePopup }),
      );
    },
    [tasks, openPopup, updateTask, removeTask, closePopup],
  );

  const { openTaskCreator } = useRightPanel();
  const openTaskFormPopup = useCallback(() => {
    openTaskCreator({
      initialBlock:
        onHome && displayedBlockName ? displayedBlockName : undefined,
    });
  }, [openTaskCreator, onHome, displayedBlockName]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      {/* Section header */}
      <div className="flex items-center justify-between px-1 pt-1">
        <span
          className={`font-eudoxus text-[10px] font-semibold uppercase tracking-[0.12em] ${tokens.mutedText}`}
        >
          {scopeLabel}
        </span>
        <span
          className={`rounded-full px-1.5 py-0.5 font-eudoxus text-[10px] font-medium ${tokens.softChip}`}
        >
          {activeCount} active
        </span>
      </div>

      {/* Task rows */}
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {panelTasks.length === 0 ? (
          <p className={`px-2 py-2 font-eudoxus text-xs ${tokens.mutedText}`}>
            Nothing scheduled.
          </p>
        ) : (
          panelTasks.map((task) => {
            const category = categoryConfigs.find(
              (c) => c.name === task.category,
            );
            const duration = formatTaskDuration(task);
            const isFocused = focusedTaskId === task.id;

            return (
              <button
                key={task.id}
                type="button"
                onClick={() => setFocusedTaskId(task.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  contextMenu.openMenu(e, [
                    {
                      id: "edit-task",
                      label: "Edit task",
                      icon: <IoPencil />,
                      onSelect: () => editTask(task.id),
                    },
                    {
                      id: "delete-task",
                      label: "Delete",
                      icon: <IoTrash />,
                      destructive: true,
                      onSelect: () => {
                        removeTask(task.id);
                        if (focusedTaskId === task.id) setFocusedTaskId(null);
                      },
                    },
                  ]);
                }}
                onPointerDown={(e) => {
                  // Keep the panel's swipe-to-close from reading a task drag.
                  e.stopPropagation();
                  if (!canDragTask || isIcsTask(task)) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  startTaskDrag(
                    task.id,
                    e.clientX,
                    e.clientY,
                    e.clientX - rect.left,
                    e.clientY - rect.top,
                    onCalendar ? "schedule" : "focus",
                  );
                }}
                className={`w-full rounded-xl px-2.5 py-2 text-left transition-colors ${
                  isFocused ? tokens.focusedItem : tokens.rowHover
                } ${task.done ? "opacity-50" : ""} ${
                  canDragTask && !isIcsTask(task)
                    ? "cursor-grab active:cursor-grabbing"
                    : ""
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span
                    className={`flex-1 truncate font-eudoxus text-[12.5px] font-medium leading-snug ${tokens.primaryText} ${
                      task.done ? "line-through" : ""
                    }`}
                  >
                    {task.title}
                  </span>
                  {isFocused && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-px font-eudoxus text-[9px] font-bold uppercase tracking-wide ${tokens.softChip}`}
                    >
                      Focus
                    </span>
                  )}
                </div>
                {(category || duration) && (
                  <div
                    className={`mt-0.5 flex items-center gap-1 font-eudoxus text-[10px] ${tokens.mutedText}`}
                  >
                    {category && (
                      <>
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: category.color }}
                        />
                        <span>{category.name}</span>
                      </>
                    )}
                    {category && duration && <span>·</span>}
                    {duration && <span>{duration}</span>}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Add task */}
      <button
        type="button"
        onClick={openTaskFormPopup}
        className={`flex shrink-0 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2 font-eudoxus text-[11px] font-medium transition-colors ${tokens.addButton}`}
      >
        <IoAdd className="text-sm" aria-hidden />
        Add a task
      </button>
    </div>
  );
}
