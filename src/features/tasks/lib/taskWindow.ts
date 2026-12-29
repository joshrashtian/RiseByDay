import { WebviewWindow } from "@tauri-apps/api/webviewWindow";

/** Every pop-out task window's label starts with this; capabilities match `task-*`. */
export const TASK_WINDOW_PREFIX = "task-";

/** Window labels allow only `a-zA-Z0-9-/:_`. */
function taskWindowLabel(taskId: string): string {
  return TASK_WINDOW_PREFIX + taskId.replace(/[^a-zA-Z0-9\-/:_]/g, "_");
}

/** Hash route the pop-out window loads; `TaskWindowScreen` reads the id back from it. */
export function taskWindowPath(taskId: string): string {
  return `/task/${encodeURIComponent(taskId)}`;
}

export function taskIdFromWindowPath(pathname: string): string | null {
  const match = /^\/task\/([^/]+)$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Opens a task in its own OS window, one window per task: if that task is
 * already popped out, its window is focused instead of opening a second one.
 */
export async function openTaskWindow(taskId: string, title: string) {
  const label = taskWindowLabel(taskId);
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) {
    await existing.unminimize();
    await existing.setFocus();
    return existing;
  }
  return new WebviewWindow(label, {
    url: `index.html#${taskWindowPath(taskId)}`,
    title,
    width: 560,
    height: 680,
    minWidth: 380,
    minHeight: 420,
    titleBarStyle: "overlay",
    hiddenTitle: true,
  });
}
