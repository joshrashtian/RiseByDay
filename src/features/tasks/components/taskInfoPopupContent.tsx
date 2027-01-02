import { DateTime } from "luxon";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  IoArrowUndo,
  IoCheckmark,
  IoClose,
  IoCode,
  IoContract,
  IoExpand,
  IoOpenOutline,
  IoPencil,
  IoTrash,
} from "react-icons/io5";
import { formatTaskDue } from "../lib/taskDates";
import { getTaskKindVisual } from "../lib/taskKinds";
import { recurrenceLabel } from "../lib/taskRecurrenceLabel";
import type { Task } from "@/types";
import { usePopup } from "@/app/providers/PopupProvider";
import { TaskJSONPopup } from "./TaskJSONPopup";
import { SubtaskChecklist } from "./SubtaskChecklist";
import { isIcsTask } from "../lib/icsTasks";
import { CanvasLmsIcon } from "@/features/integrations/canvas/CanvasLmsIcon";
import { useTasksStore } from "@/features/tasks/tasksStore";
import { openExternal } from "@/lib/openExternal";
import { splitDescriptionLinks } from "@/features/tasks/lib/descriptionLinks";

const NOTES_SAVE_DELAY_MS = 400;

type Args = {
  task: Task;
  closePopup: () => void;
  onToggle?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Opens this task in its own OS window. Omit to hide the pop-out button. */
  onPopOut?: () => void;
  /** "window" renders the pop-out layout: always full size, no popup chrome. */
  variant?: "popup" | "window";
};

function formatWhen(task: Task): string | null {
  if (!task.dueDate) return null;
  const start = formatTaskDue(task.dueDate);
  if (!task.endDate) return start;
  return `${start} – ${formatTaskDue(task.endDate)}`;
}

function formatStamp(date: Date | undefined): string | null {
  if (!date) return null;
  return DateTime.fromJSDate(date).toLocaleString(DateTime.DATETIME_MED);
}

const actionBtn =
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function DescriptionText({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-wrap break-words text-muted">
      {splitDescriptionLinks(text).map((seg, i) =>
        seg.kind === "text" ? (
          seg.text
        ) : (
          <a
            key={i}
            href={seg.url}
            title={seg.url}
            onClick={(e) => {
              e.preventDefault();
              openExternal(seg.url);
            }}
            className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors hover:decoration-ink"
          >
            {seg.label}
          </a>
        ),
      )}
    </span>
  );
}

const chromeBtn =
  "flex size-8 items-center justify-center rounded-lg text-sm text-muted transition-colors hover:bg-sunken/60 hover:text-ink";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase  text-muted">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

/** Real component so hooks are allowed; `taskInfoPopupContent` below is the plain factory the popup API expects. */
function TaskInfoPopup({
  task: initialTask,
  closePopup,
  onToggle,
  onEdit,
  onDelete,
  onPopOut,
  variant = "popup",
}: Args): ReactNode {
  // Read live from the store so edits from another window (or a sync pull)
  // show up here; fall back to the snapshot if the task was just removed.
  const liveTask = useTasksStore((s) => s.tasks.find((t) => t.id === initialTask.id));
  const task = liveTask ?? initialTask;
  const setTaskTitle = useTasksStore((s) => s.setTaskTitle);
  const setTaskNotes = useTasksStore((s) => s.setTaskNotes);
  const titleEditable = !isIcsTask(task);

  const [titleDraft, setTitleDraft] = useState(task.title);
  const [notesDraft, setNotesDraft] = useState(task.notes ?? "");
  const titleFocused = useRef(false);
  const notesFocused = useRef(false);
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesLatest = useRef(notesDraft);

  // Pick up outside changes, but never clobber what's being typed.
  useEffect(() => {
    if (!titleFocused.current) setTitleDraft(task.title);
  }, [task.title]);
  useEffect(() => {
    if (!notesFocused.current) setNotesDraft(task.notes ?? "");
  }, [task.notes]);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed || !titleEditable) {
      setTitleDraft(task.title);
      return;
    }
    if (trimmed !== task.title) setTaskTitle(task.id, trimmed);
  };

  const flushNotes = () => {
    if (notesTimer.current) clearTimeout(notesTimer.current);
    notesTimer.current = null;
    setTaskNotes(initialTask.id, notesLatest.current);
  };

  const onNotesChange = (value: string) => {
    setNotesDraft(value);
    notesLatest.current = value;
    if (notesTimer.current) clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(flushNotes, NOTES_SAVE_DELAY_MS);
  };

  // Closing the popup or window mid-debounce still saves.
  useEffect(
    () => () => {
      if (notesTimer.current) flushNotes();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const kindVisual = getTaskKindVisual(task.kind);
  const when = formatWhen(task);
  // The top-level copy doesn't survive a restart or sync.
  const location = task.metadata?.class?.location ?? task.classLocation;
  const repeats = recurrenceLabel(task);
  const tags = task.tags ?? [];
  const created = formatStamp(task.createdAt);
  const completed = task.done ? formatStamp(task.lastCompletedAt) : null;

  const { open: openPopupJSON, expanded, setExpanded } = usePopup();
  const isWindow = variant === "window";
  // The pop-out window always uses the full-size layout.
  const full = expanded || isWindow;

  const canvasUrl =
    task.kind === "canvas-ics" ? task.metadata?.canvas?.assignmentUrl : undefined;

  const openJSON = () => {
    openPopupJSON(<TaskJSONPopup task={task} />);
  };

  return (
    <div
      className={`relative p-5 sm:p-6 ${
        full ? "flex min-h-full flex-col sm:p-10" : ""
      }`}
    >
      <div
        className={`flex max-w-3xl flex-row items-center gap-3 ${
          isWindow ? "" : "pr-24"
        }`}
      >
{task.kind === "canvas-ics" && <CanvasLmsIcon className="text-xl" />}
        <div className="min-w-0 flex-1 ">
          {task.kind !== "canvas-ics" ?
            <p className="text-xs font-eudoxus font-semibold uppercase tracking-wide text-muted">
              {kindVisual.label}

            </p>
            : <p className="text-xs font-eudoxus font-semibold uppercase tracking-wide text-muted">
              Canvas Assignment
            </p>}
          <input
            aria-label="Task title"
            readOnly={!titleEditable}
            className={`mt-1 w-full bg-transparent text-2xl font-black text-ink outline-none ${
              task.done ? "line-through opacity-70" : ""
            }`}
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onFocus={() => {
              titleFocused.current = true;
            }}
            onBlur={() => {
              titleFocused.current = false;
              commitTitle();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                // Revert instead of letting Escape close the popup.
                e.stopPropagation();
                const input = e.currentTarget;
                setTitleDraft(task.title);
                titleFocused.current = false;
                requestAnimationFrame(() => input.blur());
              }
            }}
          />
        </div>
      </div>

      <dl className="mt-5 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
        {when ? <Field label="When">{when}</Field> : null}
        {task.block ? <Field label="Block">{task.block}</Field> : null}
        {task.category ? <Field label="Category">{task.category}</Field> : null}
        {task.priority ? (
          <Field label="Priority">
            {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}
          </Field>
        ) : null}
        {repeats ? <Field label="Repeats">{repeats}</Field> : null}
        {location ? (
          <Field label="Location">{location}</Field>
        ) : null}
        {task.kind === "canvas-ics" &&
          <Field label="Class">{task.metadata?.canvas?.course}</Field>}
        {task.classGrade ? (
          <Field label="Grade">{task.classGrade}</Field>
        ) : null}
        {tags.length ? (
          <Field label="Tags">
            <span className="flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-violet-500/12 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-violet-900 ring-1 ring-violet-500/25 dark:text-violet-200"
                >
                  {tag}
                </span>
              ))}
            </span>
          </Field>
        ) : null}
        {task.description ? (
          <div className="sm:col-span-2">
            <Field label={task.kind === "canvas-ics" ? "Assignment Information" : "Description"}>
              <DescriptionText text={task.description} />
            </Field>
          </div>
        ) : null}

        <div className="sm:col-span-2">
          <Field label="Notes">
            <textarea
              value={notesDraft}
              placeholder="Add notes…"
              onChange={(e) => onNotesChange(e.target.value)}
              onFocus={() => {
                notesFocused.current = true;
              }}
              onBlur={() => {
                notesFocused.current = false;
                if (notesTimer.current) flushNotes();
              }}
              className="w-full rounded-lg border border-line bg-surface/60 px-3 py-2 text-sm text-ink outline-none placeholder:text-faint focus:ring-2 focus:ring-line-strong/50"
              rows={full ? 6 : 3}
            />
          </Field>
        </div>
        {!task.parentId && !isIcsTask(task) ? (
          <div className="sm:col-span-2">
            <Field label="Subtasks">
              <SubtaskChecklist parentId={task.id} />
            </Field>
          </div>
        ) : null}
        {created ? (
          <Field label="Created">
            <span className="text-muted">{created}</span>
          </Field>
        ) : null}
        {completed ? (
          <Field label="Completed">
            <span className="text-muted">{completed}</span>
          </Field>
        ) : null}
      </dl>

      <footer
        className={`flex items-center gap-2 ${
          full
            ? // sticky, not fixed: the popup dialog is transformed by Motion,
              // which would make `fixed` position against it unpredictably.
              "sticky bottom-0 mt-auto -mx-5 -mb-5 border-t border-line/60 bg-accent-ink px-5 py-4 sm:-mx-10 sm:-mb-10 sm:px-10"
            : "mt-6"
        }`}
      >
        {onToggle ? (
          <button
            type="button"
            onClick={() => {
              onToggle();
              closePopup();
            }}
            className={`${actionBtn} bg-ink text-white hover:bg-ink/85 dark:bg-black dark:hover:bg-black/70 ${
              full ? "" : "flex-1"
            }`}
          >
            {task.done ? (
              <IoArrowUndo className="size-4" aria-hidden />
            ) : (
              <IoCheckmark className="size-4" aria-hidden />
            )}
            {task.done ? "Mark not done" : "Mark done"}
          </button>
        ) : null}
        {onEdit ? (
          <button
            type="button"
            onClick={() => {
              closePopup();
              onEdit();
            }}
            className={`${actionBtn} border border-line bg-surface text-ink hover:bg-sunken/60`}
          >
            <IoPencil className="size-3.5" aria-hidden />
            Edit
          </button>
        ) : null}
        {full ? (
          <button
            type="button"
            onClick={openJSON}
            className={`${actionBtn} text-muted hover:bg-sunken/60 hover:text-ink`}
          >
            <IoCode className="size-4" aria-hidden />
            View JSON
          </button>
        ) : null}
        {full && canvasUrl && (
          <button
            type="button"
            onClick={() => openExternal(canvasUrl)}
            title={canvasUrl}
            className={`${actionBtn} text-muted hover:bg-sunken/60 hover:text-ink`}
          >
            <CanvasLmsIcon />
            Source
          </button>
        )}
        {onDelete ? (
          <button
            type="button"
            onClick={() => {
              onDelete();
              closePopup();
            }}
            aria-label="Delete task"
            title="Delete task"
            className={`${actionBtn} ml-auto text-red-600 hover:bg-red-500/10 focus-visible:outline-red-500 dark:text-red-400 ${
              full ? "" : "w-10 px-0"
            }`}
          >
            <IoTrash className="size-4" aria-hidden />
            {full ? "Delete" : null}
          </button>
        ) : null}
      </footer>
      {isWindow ? null : (
        <div className="absolute right-3 top-3 flex items-center">
          {onPopOut ? (
            <button
              type="button"
              onClick={() => {
                flushNotes();
                onPopOut();
              }}
              aria-label="Open in new window"
              title="Open in new window"
              className={chromeBtn}
            >
              <IoOpenOutline />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? "Exit full screen" : "Full screen"}
            title={expanded ? "Exit full screen" : "Full screen"}
            className={chromeBtn}
          >
            {expanded ? <IoContract /> : <IoExpand />}
          </button>
          <button
            type="button"
            onClick={closePopup}
            aria-label="Close"
            title="Close"
            className={chromeBtn}
          >
            <IoClose />
          </button>
        </div>
      )}
    </div>
  );
}

export function taskInfoPopupContent(args: Args): ReactNode {
  return <TaskInfoPopup {...args} />;
}
