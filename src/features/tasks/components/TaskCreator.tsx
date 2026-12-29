import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { IoArrowUp, IoChevronDown, IoPencil, IoWarning } from "react-icons/io5";
import { parseDueLocalInput } from "../lib/taskDates";
import { collectAvailableBlocks } from "@/features/blocks/taskBlocks";
import type { AddTaskPayload, TaskPriority } from "@/types";
import { parseTagsInput } from "@/types/task";
import { parseTaskChatInput } from "../parsing/parseTokens";
import { motion } from "motion/react";
import { useTasksStore } from "../tasksStore";

type Props = {
  onAdd: (payload: AddTaskPayload) => void;
  variant?: "default" | "chatDock";

  onOpenFullForm?: () => void;
};

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export function TaskCreator({
  onAdd,
  variant = "default",
  onOpenFullForm,
}: Props) {
  const [title, setTitle] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [dueLocal, setDueLocal] = useState("");
  const [priority, setPriority] = useState<TaskPriority | "">("");
  const [critical, setCritical] = useState(false);
  const [block, setBlock] = useState("");
  const [category, setCategory] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const tasks = useTasksStore((s) => s.tasks);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const blockSuggestions = useMemo(() => collectAvailableBlocks(tasks), [tasks]);

  const isChatDock = variant === "chatDock";

  const chatParse = useMemo(
    () => (isChatDock ? parseTaskChatInput(title) : null),
    [isChatDock, title],
  );

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    const next = Math.min(el.scrollHeight, 200);
    el.style.height = `${Math.max(next, 48)}px`;
  };

  useEffect(() => {
    if (isChatDock) adjustTextareaHeight();
  }, [title, isChatDock]);

  const commitTask = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (isChatDock) {
      const parsed = parseTaskChatInput(trimmed);
      if (!parsed.title.trim() || parsed.hints.some((h) => h.partial)) return;
      onAdd({
        title: parsed.title.trim(),
        ...(parsed.priority ? { priority: parsed.priority } : {}),
        ...(parsed.critical ? { critical: true } : {}),
        ...(parsed.block ? { block: parsed.block } : {}),
        ...(parsed.category ? { category: parsed.category } : {}),
        ...(parsed.tags?.length ? { tags: parsed.tags } : {}),
        ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
        ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
      });
    } else {
      const dueDate = parseDueLocalInput(dueLocal);
      const cat = category.trim();
      const trimmedBlock = block.trim();
      const tags = parseTagsInput(tagsInput);
      onAdd({
        title: trimmed,
        ...(dueDate ? { dueDate } : {}),
        ...(priority ? { priority } : {}),
        ...(critical ? { critical } : {}),
        ...(trimmedBlock ? { block: trimmedBlock } : {}),
        ...(cat ? { category: cat } : {}),
        ...(tags ? { tags } : {}),
      });
    }
    setTitle("");
    setDueLocal("");
    setPriority("");
    setCritical(false);
    setBlock("");
    setCategory("");
    setTagsInput("");
    if (isChatDock) {
      textareaRef.current?.focus();
      requestAnimationFrame(() => adjustTextareaHeight());
    } else {
      inputRef.current?.focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    commitTask();
  };

  const onChatKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      commitTask();
    }
  };

  const shellClass = isChatDock
    ? "max-w-screen w-full rounded-[1.75rem] border border-line/90 bg-surface/90 shadow-[0_8px_44px_rgba(15,15,15,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-line/5 backdrop-blur-xl backdrop-saturate-150 dark:shadow-[0_12px_48px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)]"
    : "max-w-screen w-full rounded-2xl border border-line/70 bg-surface/45 shadow-[0_4px_24px_rgba(15,15,15,0.06),inset_0_1px_0_rgba(255,255,255,0.85)] ring-1 ring-line/30 backdrop-blur-xl backdrop-saturate-150 dark:shadow-[0_4px_28px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]";

  return (
    <div className={shellClass}>
      <form
        onSubmit={submit}
        className={isChatDock ? "p-2.5 pl-4" : "p-2 pl-3"}
      >
        <div className={`flex gap-2 ${isChatDock ? "items-start" : ""}`}>
          {isChatDock ? (
            <div className="min-w-0 flex-1">
              <textarea
                ref={textareaRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={onChatKeyDown}
                rows={1}
                placeholder="What needs to get done?"
                autoComplete="off"
                onInput={adjustTextareaHeight}
                className="min-h-12 max-h-[200px] w-full resize-none bg-transparent py-2.5 text-base leading-relaxed text-ink outline-none placeholder:text-faint"
                aria-label="New task"
              />
              {chatParse && chatParse.hints.length > 0 ? (
                <div
                  className="flex flex-wrap gap-1.5 pb-1 pt-0.5"
                  aria-live="polite"
                >
                  {chatParse.hints.map((h, i) => (
                    <motion.span
                      key={`${i}-${h.key}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.5,
                        ease: "easeInOut",
                        delay: i * 0.1,
                      }}
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold font-display tracking-wide ${
                        h.partial
                          ? "border-dashed text-amber-900 "
                          : "text-ink"
                      }`}
                    >
                      {h.label.split("").map((char, j) => (
                        <motion.span
                          key={`${i}-${h.key}-${j}-${char}`}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.5,
                            ease: "easeInOut",
                          }}
                        >
                          {char}
                        </motion.span>
                      ))}
                    </motion.span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <input
              ref={inputRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs doing?"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent py-2 text-lg text-ink outline-none placeholder:text-faint"
              aria-label="New task title"
            />
          )}
          {isChatDock ? (
            <>
              <button
                type="submit"
                disabled={
                  !title.trim() ||
                  !chatParse?.title.trim() ||
                  chatParse.hints.some((h) => h.partial)
                }
                aria-label="Add task"
                className="mb-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-opacity enabled:hover:bg-ink disabled:cursor-not-allowed disabled:opacity-30"
              >
                <IoArrowUp className="h-5 w-5" aria-hidden />
              </button>
              {onOpenFullForm ? (
                <button
                  type="button"
                  onClick={onOpenFullForm}
                  aria-label="Open full task form"
                  className="mb-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong/90 bg-surface/80 text-ink transition-colors hover:bg-surface"
                >
                  <IoPencil className="h-5 w-5" aria-hidden />
                </button>
              ) : null}
            </>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              {onOpenFullForm ? (
                <button
                  type="button"
                  onClick={onOpenFullForm}
                  className="rounded-xl border border-line-strong/80 bg-surface/50 px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface"
                >
                  Full form
                </button>
              ) : null}
              <button
                type="submit"
                disabled={!title.trim()}
                className="rounded-xl bg-overlay px-4 py-2 text-sm font-semibold text-white transition-opacity enabled:hover:bg-ink disabled:cursor-not-allowed disabled:opacity-35"
              >
                Add
              </button>
            </div>
          )}
        </div>

        {!isChatDock ? (
          <>
            <div className="mt-2 space-y-2">
              <div>
                <label htmlFor="task-block" className="sr-only">
                  Block segment
                </label>
                <input
                  id="task-block"
                  list="task-block-suggestions"
                  type="text"
                  value={block}
                  onChange={(e) => setBlock(e.target.value)}
                  placeholder="Block (optional — e.g. Morning, Work, Home)"
                  autoComplete="off"
                  className="w-full rounded-xl border border-line-strong/50 bg-surface/40 px-3 py-2 text-sm text-ink outline-none placeholder:text-faint focus:border-zinc-500 focus:ring-1 focus:ring-line-strong/40"
                />
                <datalist id="task-block-suggestions">
                  {blockSuggestions.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="task-category" className="sr-only">
                  Category — used when you search the list
                </label>
                <input
                  id="task-category"
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Category (optional — matched by task search)"
                  autoComplete="off"
                  className="w-full rounded-xl border border-line-strong/50 bg-surface/40 px-3 py-2 text-sm text-ink outline-none placeholder:text-faint focus:border-zinc-500 focus:ring-1 focus:ring-line-strong/40"
                />
              </div>
              <div>
                <label htmlFor="task-tags" className="sr-only">
                  Tags — comma-separated, searchable
                </label>
                <input
                  id="task-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Tags (optional — e.g. school, urgent)"
                  autoComplete="off"
                  className="w-full rounded-xl border border-line-strong/50 bg-surface/40 px-3 py-2 text-sm text-ink outline-none placeholder:text-faint focus:border-zinc-500 focus:ring-1 focus:ring-line-strong/40"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface/40 hover:text-ink"
            >
              <IoChevronDown
                className={`h-4 w-4 shrink-0 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
                aria-hidden
              />
              {expanded ? "Hide details" : "Due & priority"}
            </button>

            <div
              className={`grid transition-[grid-template-rows] duration-300 ease-out ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="space-y-3 border-t border-line/50 pt-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="task-due"
                      className="text-xs font-semibold uppercase tracking-wide text-muted"
                    >
                      Due
                    </label>
                    <input
                      id="task-due"
                      type="datetime-local"
                      value={dueLocal}
                      onChange={(e) => setDueLocal(e.target.value)}
                      className="rounded-xl border border-line-strong/80 bg-surface/60 px-3 py-2 text-sm text-ink outline-none focus:border-zinc-500 focus:ring-1 focus:ring-line-strong/50"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Priority
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setPriority("")}
                        className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                          priority === ""
                            ? "border-line bg-ink text-white"
                            : "border-line-strong/80 bg-surface/50 text-muted hover:border-line-strong"
                        }`}
                      >
                        None
                      </button>
                      {PRIORITIES.map(({ value, label }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setPriority(value)}
                          className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                            priority === value
                              ? value === "high"
                                ? "border-rose-500/60 bg-rose-500/20 text-rose-900 dark:text-rose-100"
                                : value === "medium"
                                  ? "border-amber-500/60 bg-amber-500/20 text-amber-900 dark:text-amber-100"
                                  : "border-slate-500/50 bg-slate-500/15 text-slate-800"
                              : "border-line-strong/80 bg-surface/50 text-muted hover:border-line-strong"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCritical(!critical)}
                        className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors"
                      >
                        <IoWarning
                          className={`h-4 w-4 ${critical ? "text-red-500" : "text-muted"}`}
                        />{" "}
                        {critical ? "Critical Event" : "Not Critical"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </form>
    </div>
  );
}
