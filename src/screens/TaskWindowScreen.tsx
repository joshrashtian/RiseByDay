import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { taskInfoPopupContent } from "../components/tasks/taskInfoPopupContent";
import { taskEditorPopupContent } from "../components/tasks/taskEditorPopupContent";
import { useTasksStore } from "../stores/tasksStore";
import { usePopup } from "../providers/PopupProvider";
import { useAppTheme } from "../hooks/useAppTheme";
import { isTauri } from "../lib/tauriEnv";
import { taskIdFromWindowPath } from "../lib/taskWindow";

const closeWindow = () => {
  if (isTauri()) void getCurrentWindow().close();
};

/**
 * A single task in its own OS window (label `task-<id>`, opened by
 * `openTaskWindow`). Tasks stay in step with the main window through the
 * store's storage-event rehydrate.
 */
export default function TaskWindowScreen() {
  useAppTheme();
  const { pathname } = useLocation();
  const taskId = taskIdFromWindowPath(pathname);
  const task = useTasksStore((s) =>
    taskId ? s.tasks.find((t) => t.id === taskId) : undefined,
  );
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const updateTask = useTasksStore((s) => s.updateTask);
  const removeTask = useTasksStore((s) => s.removeTask);
  const { open: openPopup, close: closePopup } = usePopup();

  useEffect(() => {
    if (task) document.title = task.title;
  }, [task?.title]);

  // Deleted here or in another window: nothing left to show.
  useEffect(() => {
    if (taskId && !task) closeWindow();
  }, [taskId, task]);

  if (!task) {
    return (
      <div className="flex h-full items-center justify-center bg-surface text-sm text-muted">
        Task not found.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-surface">
      {/* The native title bar is hidden; this strip keeps the window draggable. */}
      <div
        data-tauri-drag-region
        className="sticky top-0 z-10 h-7 w-full shrink-0 bg-surface/80 backdrop-blur"
        aria-hidden
      />
      <div className="flex flex-1 flex-col [&>div]:flex-1">
        {taskInfoPopupContent({
          task,
          variant: "window",
          // The window stays open after Mark done so the change is visible.
          closePopup: () => {},
          onToggle: () => toggleTask(task.id),
          onEdit: () =>
            openPopup(
              taskEditorPopupContent({
                task,
                updateTask,
                removeTask: (id) => {
                  removeTask(id);
                  closeWindow();
                },
                closePopup,
              }),
            ),
          onDelete: () => {
            removeTask(task.id);
            closeWindow();
          },
        })}
      </div>
    </div>
  );
}
