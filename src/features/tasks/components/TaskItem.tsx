import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  IoAdd,
  IoCheckmark,
  IoChevronDown,
  IoClose,
  IoCodeDownloadOutline,
  IoCopy,
  IoFolderOpenOutline,
  IoRemoveCircleOutline,
  IoOpen,
  IoPencil,
  IoRepeatOutline,
  IoTrash,
} from "react-icons/io5";
import { renderCategoryIcon } from "@/ui/icons/categoryIcons";
import { resolveCategoryVisual } from "../lib/taskCategories";
import { formatTaskDue, taskDueToIso } from "../lib/taskDates";
import { recurrenceLabel } from "../lib/taskRecurrenceLabel";
import { useContextMenu } from "@/app/providers/ContextMenuProvider";
import { usePopup } from "@/app/providers/PopupProvider";
import { taskInfoPopupContent } from "./taskInfoPopupContent";
import { openTaskWindow } from "../lib/taskWindow";
import { isTauri } from "@/lib/tauriEnv";
import type { Task, TaskPriority } from "@/types";
import { normalizeTaskTags } from "@/types/task";
import { isIcsTask } from "../lib/icsTasks";
import { getSubtasks, subtaskProgress } from "../lib/subtasks";
import { useTasksStore } from "../tasksStore";
import { SubtaskChecklist } from "./SubtaskChecklist";
import { useProjectsStore } from "@/features/projects/projectsStore";
import {
  activeProjects,
  canEditProjectTasks,
  isOthersTask,
  visibleProjects,
} from "@/features/projects/projects";
import { useCalendarIntegrationsStore } from "@/features/integrations/calendarIntegrationsStore";
import type { ContextMenuItem } from "@/app/providers/ContextMenuProvider";

/** "Move to project" entries; subtasks follow their parent, so they get none. */
function projectMenuItems(task: Task): ContextMenuItem[] {
  if (task.parentId || isIcsTask(task)) return [];
  const showCourses = useCalendarIntegrationsStore.getState().canvasCourseProjects;
  const allProjects = useProjectsStore.getState().projects;
  // A task in a view-only project can't be moved out of it either.
  const current = allProjects.find((p) => p.id === task.projectId);
  if (current && !canEditProjectTasks(current)) return [];
  // A collaborator's task can't become this user's personal task, and moving
  // it between shared projects would surprise its owner: leave it where it is.
  if (isOthersTask(task, useTasksStore.getState().syncedUserId)) return [];
  const projects = activeProjects(
    visibleProjects(allProjects, showCourses),
  ).filter(
    (p) => p.id !== task.projectId && canEditProjectTasks(p),
  );
  if (projects.length === 0 && !task.projectId) return [];
  const setTaskProject = useTasksStore.getState().setTaskProject;
  return [
    { id: "project-break", type: "break" },
    {
      id: "project-header",
      type: "header",
      icon: <IoFolderOpenOutline />,
      header: "Move to project",
    },
    ...projects.slice(0, 8).map(
      (p): ContextMenuItem => ({
        id: `project-${p.id}`,
        label: p.name,
        icon: (
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: p.color ?? "#94a3b8" }}
          />
        ),
        onSelect: () => setTaskProject(task.id, p.id),
      }),
    ),
    ...(task.projectId
      ? [
          {
            id: "project-remove",
            label: "Remove from project",
            icon: <IoRemoveCircleOutline />,
            onSelect: () => setTaskProject(task.id, undefined),
          } satisfies ContextMenuItem,
        ]
      : []),
  ];
}

type Props = {
  task: Task;
  onToggle: () => void;
  onDelete?: () => void;
  onEditTask?: () => void;
  onSetTags?: (tags: string[] | undefined) => void;
};

function priorityLabel(p: TaskPriority) {
  return p.charAt(0).toUpperCase() + p.slice(1);
}

function priorityChipClass(p: TaskPriority) {
  if (p === "high")
    return "bg-rose-500/15 text-rose-800 ring-rose-500/25 dark:text-rose-200";
  if (p === "medium")
    return "bg-amber-500/15 text-amber-900 ring-amber-500/25 dark:text-amber-100";
  return "bg-slate-500/12 text-slate-800 ring-slate-500/20";
}

function priorityCheckboxClass(p: TaskPriority | undefined) {
  if (p === "high")
    return "border-rose-500/70 group-hover:border-rose-500 dark:border-rose-400/70 group-hover:dark:border-rose-400";
  if (p === "medium")
    return "border-amber-500/70 group-hover:border-amber-500 dark:border-amber-400/70 group-hover:dark:border-amber-400";
  if (p === "low")
    return "border-sky-500/60 group-hover:border-sky-500 dark:border-sky-400/60 group-hover:dark:border-sky-400";
  return "border-black/40 dark:border-zinc-200/50 group-hover:dark:border-zinc-200/80 group-hover:border-zinc-500/55";
}

export function TaskItem({
  task,
  onToggle,
  onDelete,
  onEditTask,
  onSetTags,
}: Props) {
  const { openMenu } = useContextMenu();
  const { open: openPopup, close: closePopup } = usePopup();
  const tags = task.tags ?? [];
  const categoryVisual = resolveCategoryVisual(task.category);
  const isDone = task.done;
  // One level of nesting: subtasks and imported events can't hold subtasks.
  const canHaveSubtasks = !task.parentId && !isIcsTask(task);
  const subtasks = useTasksStore(
    useShallow((s) => (canHaveSubtasks ? getSubtasks(s.tasks, task.id) : [])),
  );
  const progress = subtaskProgress(subtasks);
  const [subtasksOpen, setSubtasksOpen] = useState(false);
  const [focusSubtaskInput, setFocusSubtaskInput] = useState(false);

  const startAddingSubtask = () => {
    setFocusSubtaskInput(true);
    setSubtasksOpen(true);
  };

  const openInfo = () => {
    openPopup(
      taskInfoPopupContent({
        task,
        closePopup,
        onToggle,
        onEdit: onEditTask,
        onDelete,
        onPopOut: isTauri()
          ? () => {
              closePopup();
              void openTaskWindow(task.id, task.title);
            }
          : undefined,
      }),
    );
  };

  const removeTag = (label: string) => {
    if (!onSetTags) return;
    const remaining = tags.filter(
      (x) => x.toLowerCase() !== label.toLowerCase(),
    );
    onSetTags(normalizeTaskTags(remaining));
  };

  return (
    <li className="list-none">
      <div
        role="button"
        tabIndex={0}
        onClick={openInfo}
        onContextMenu={(e) =>
          openMenu(
            e,
            [
              {
                id: "copy-header",
                type: "header",
                icon: <IoCopy />,
                header: "Copy Information",
              },
              {
                id: "copy-json",
                type: "item",
                onSelect: () => {
                  navigator.clipboard.writeText(JSON.stringify(task, null, 2));
                },
                icon: <IoCodeDownloadOutline />,
                label: "Copy JSON",
              },
              {
                id: "copy-break",
                type: "break",
              },

              {
                id: "view-task-info",
                type: "item",
                label: "View Task",
                onSelect: openInfo,
                icon: <IoOpen />,
              },
              ...(onEditTask
                ? [
                    {
                      id: "edit-task",
                      label: "Edit task…",
                      onSelect: onEditTask,
                      icon: <IoPencil />,
                    } as const,
                  ]
                : []),
              ...(canHaveSubtasks
                ? [
                    {
                      id: "add-subtask",
                      label: "Add subtask…",
                      onSelect: startAddingSubtask,
                      icon: <IoAdd />,
                    } as const,
                  ]
                : []),
              {
                id: "toggle",
                label: isDone ? "Mark Not Done" : "Mark Done",
                onSelect: onToggle,
                icon: <IoCheckmark />,
              },
              ...(onDelete
                ? [
                    {
                      id: "delete",
                      label: "Delete",
                      onSelect: onDelete,
                      destructive: true,
                      icon: <IoTrash />,
                    } as const,
                  ]
                : []),
              ...projectMenuItems(task),
            ],
            task.title,
          )
        }
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            openInfo();
          } else if (e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className="group relative cursor-pointer overflow-hidden  px-4 py-3.5 outline-none backdrop-blur-xl backdrop-saturate-150 hover:scale-[1.01] duration-300 focus-visible:ring-2 focus-visible:ring-line-strong/50 active:scale-[0.99]"
      >
        <div
          className="pointer-events-none absolute inset-0  dark:bg-zinc-800 to-transparent opacity-80"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute dark:bg-slate-800 bg-slate-100/40 -inset-px  opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          aria-hidden
        />
        <div className="relative flex min-w-0 flex-col  justify-center gap-1">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-colors ${
                isDone
                  ? "border-emerald-500/60 bg-emerald-500/25 text-emerald-800"
                  : priorityCheckboxClass(task.priority)
              }`}
              aria-label={isDone ? "Mark not done" : "Mark done"}
              aria-pressed={isDone}
            >
              {isDone ? (
                <svg
                  className="h-3 w-3"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden
                >
                  <path
                    d="M2.5 6L5 8.5L9.5 3.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : null}
            </button>
            <span
              className={`min-w-0 flex-1 wrap-break-word text-lg font-bold tracking-tight text-ink transition-[color,opacity] ${
                isDone ? "text-muted line-through opacity-70" : ""
              }`}
            >
              {task.title}
            </span>
          </div>
          <div
            className="flex min-w-0 flex-col gap-3  pl-8 text-xs font-medium text-muted"
            onClick={(e) => e.stopPropagation()}
          >

            {task.dueDate ? (
              <time
                dateTime={taskDueToIso(task.dueDate)}
                className="rounded-md font-mono  "
              >
                {formatTaskDue(task.dueDate)}
              </time>
            ) : null}
            <div className="flex flex-wrap gap-3">
            {task.category ? (
              <span
                className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border px-2 py-0.5"
                style={{
                  backgroundColor: categoryVisual.bg,
                  color: categoryVisual.text,
                  borderColor: categoryVisual.border,
                }}
              >
                {categoryVisual.icon
                  ? renderCategoryIcon(categoryVisual.icon)
                  : null}
                <span className="wrap-break-word">{task.category}</span>
              </span>
              ) : null}
            {task.block ? (
              <span className="rounded-md absolute top-0 right-0 bg-sky-700 px-2 py-0.5 text-white  ">
                {task.block}
              </span>
              ) : null}
            {task.priority ? (
              <span
                className={`rounded-md px-2 py-0.5 ring-1 ${priorityChipClass(task.priority)}`}
              >
                {priorityLabel(task.priority)}
              </span>
            ) : null}
            {task.recurrence ? (
              <span
                className="inline-flex items-center gap-0.5 rounded-md bg-surface/50 px-2 py-0.5 ring-1 ring-line/80"
                title={recurrenceLabel(task)}
              >
                <IoRepeatOutline
                  className="h-3.5 w-3.5 shrink-0 opacity-80"
                  aria-hidden
                />
                <span className="sr-only">Repeating task</span>
              </span>
            ) : null}
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex max-w-40 items-center gap-0.5 rounded-md bg-violet-500/12 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-violet-900 ring-1 ring-violet-500/25 dark:text-violet-200"
              >
                <span className="min-w-0 truncate">{tag}</span>
                {onSetTags ? (
                  <button
                    type="button"
                    className="shrink-0 rounded p-0.5 text-violet-700/80 transition-colors hover:bg-violet-500/20 hover:text-violet-950 dark:text-violet-300"
                    aria-label={`Remove tag ${tag}`}
                    onClick={() => removeTag(tag)}
                  >
                    <IoClose className="h-3 w-3" aria-hidden />
                  </button>
                ) : null}
              </span>
            ))}
</div>
            {progress.total > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setFocusSubtaskInput(false);
                  setSubtasksOpen((open) => !open);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ring-1 transition-colors ${
                  progress.done === progress.total
                    ? "bg-emerald-500/12 text-emerald-800 ring-emerald-500/25 dark:text-emerald-200"
                    : "bg-surface/50 ring-line/80 hover:bg-sunken/50"
                }`}
                aria-expanded={subtasksOpen}
                aria-label={`${progress.done} of ${progress.total} subtasks done`}
              >
                <span className="font-mono">
                  {progress.done}/{progress.total}
                </span>
                <IoChevronDown
                  className={`h-3 w-3 transition-transform ${subtasksOpen ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </button>
            ) : null}



            <div className="absolute right-0 bottom-0 flex flex-row gap-1 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={openInfo}
                className="rounded-md p-1 text-muted transition-colors hover:bg-sunken/50 hover:text-ink"
                aria-label="View task"
                title="View task"
              >
                <IoOpen className="h-4 w-4" aria-hidden />
              </button>
              {onEditTask ? (
                <button
                  type="button"
                  onClick={onEditTask}
                  className="rounded-md p-1 text-muted transition-colors hover:bg-sunken/50 hover:text-ink"
                  aria-label="Edit task"
                  title="Edit task"
                >
                  <IoPencil className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
            </div>
          </div>
          {subtasksOpen ? (
            <div className="pl-6">
              <SubtaskChecklist
                parentId={task.id}
                autoFocusAdd={focusSubtaskInput}
                compact
              />
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}
