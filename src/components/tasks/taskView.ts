export type TaskViewMode = "all" | "block" | "category";

export const TASK_VIEW_MODES: {
  id: TaskViewMode;
  label: string;
  description: string;
}[] = [
  {
    id: "all",
    label: "All tasks",
    description: "One flat list with no grouping",
  },
  {
    id: "block",
    label: "By block",
    description: "Group tasks by time block",
  },
  {
    id: "category",
    label: "By category",
    description: "Group tasks by category",
  },
];

/** Shared size for compact task control icons (side rail, rows). */
export const TASK_ICON_CLASS = "h-5 w-5 shrink-0";

/** Larger icons for front-page spotlight actions. */
export const TASK_ICON_LG_CLASS = "h-6 w-6 shrink-0 sm:h-7 sm:w-7";

/**
 * The centered column shared by the Tasks titles, filters and list. From `sm`
 * up it leaves 3.25rem free on each side so TasksSideRail (60px wide, 8px from
 * the card's right edge) never covers it.
 */
export const TASKS_COLUMN_CLASS =
  "mx-auto w-full max-w-3xl min-w-0 sm:max-w-[min(48rem,calc(100%-6.5rem))] xl:max-w-[min(56rem,calc(100%-6.5rem))]";
