import { useCallback } from "react";
import type { Task } from "@/types";
import { usePopup } from "@/providers/PopupProvider";
import { openTaskWindow } from "@/lib/taskWindow";
import { isTauri } from "@/lib/tauriEnv";
import { taskInfoPopupContent } from "./taskInfoPopupContent";

type Actions = {
  onToggle?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
};

/** Opens the shared task info popup (the one task rows use) for any task. */
export function useTaskInfoPopup() {
  const { open: openPopup, close: closePopup } = usePopup();

  return useCallback(
    (task: Task, actions: Actions = {}) => {
      openPopup(
        taskInfoPopupContent({
          task,
          closePopup,
          ...actions,
          onPopOut: isTauri()
            ? () => {
                closePopup();
                void openTaskWindow(task.id, task.title);
              }
            : undefined,
        }),
      );
    },
    [openPopup, closePopup],
  );
}
