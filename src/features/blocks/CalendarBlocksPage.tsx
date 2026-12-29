import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  collectAvailableBlocks,
  CONTEXT_BLOCK_SUGGESTIONS,
  formatMinutesAsTimeInput,
  getActiveBlockNameAt,
  getBlockConfigs,
  parseTimeInputToMinutes,
  removeBlockConfigByName,
  setOrUpdateBlockConfig,
  TIME_BLOCK_SUGGESTIONS,
} from "@/features/blocks/taskBlocks";
import { CALENDAR_PATH } from "@/features/calendar/lib/calendarRoutes";
import { useBreadcrumbs } from "@/app/shell/breadcrumbs/useBreadcrumbs";
import { useTasksStore } from "@/features/tasks/tasksStore";
import { useSettingsStore } from "@/features/settings/settingsStore";
import "./CalendarBlocksPage.css";
import BottomSheet from "@/ui/BottomSheet";
import { IoAdd, IoChevronBack } from "react-icons/io5";
import BlockDial, { getBlockColor } from "@/features/blocks/BlockDial";
import { ColorPicker } from "@/ui/input/color-picker";
import { IconPicker } from "@/ui/input/icon-picker";
import { renderCategoryIcon } from "@/ui/icons/categoryIcons";

const nowMinuteOfDay = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

type BlockRowVariant =
  | "early-morning"
  | "morning"
  | "afternoon"
  | "evening"
  | "night";

type Block = {
  name: string;
  description: string | null;
  taskCount: number;
  startTime: string;
  endTime: string;
  blockKey: string;
  color?: string;
  icon?: string;
  rowVariant?: BlockRowVariant;
};

const blockKeyFromName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const rowClassName = (variant?: BlockRowVariant) => {
  const base = "block-screen__row";
  if (variant === "early-morning") {
    return `${base} block-screen__row--early-morning`;
  }
  if (variant === "afternoon") {
    return `${base} block-screen__row--afternoon`;
  }
  return base;
};

/** Blocks, as a sub-page of the calendar (`/calendar/blocks`). */
export function CalendarBlocksPage() {
  const location = useLocation();
  useBreadcrumbs([
    { label: "Calendar", to: { pathname: CALENDAR_PATH, search: location.search } },
    { label: "Blocks" },
  ]);
  const storedBlockConfigs = useSettingsStore((s) => s.blockConfigs);
  const tasks = useTasksStore((s) => s.tasks);
  const setTaskBlock = useTasksStore((s) => s.setTaskBlock);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"create" | "edit">("create");
  const [editingBlockName, setEditingBlockName] = useState<string | null>(null);
  const [blockConfigs, setBlockConfigs] = useState(() => getBlockConfigs());
  const [editorBlockName, setEditorBlockName] = useState("");
  const [editorStartTime, setEditorStartTime] = useState("08:00");
  const [editorEndTime, setEditorEndTime] = useState("12:00");
  const [editorColor, setEditorColor] = useState("#ee6c2b");
  const [editorIcon, setEditorIcon] = useState("");
  const [nowMinute, setNowMinute] = useState(() => nowMinuteOfDay());
  useEffect(() => {
    const timer = window.setInterval(
      () => setNowMinute(nowMinuteOfDay()),
      30_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setBlockConfigs(getBlockConfigs());
  }, [storedBlockConfigs]);

  const blockNames = collectAvailableBlocks(tasks);
  const blocks: Block[] = blockNames.map((name) => {
    const normalizedName = name.trim().toLowerCase();
    const inBlock = tasks.filter(
      (task) => task.block?.trim().toLowerCase() === normalizedName,
    );
    const config = blockConfigs.find(
      (cfg) => cfg.name.toLowerCase() === normalizedName,
    );
    const openTitles = inBlock
      .filter((task) => !task.done)
      .map((task) => task.title)
      .slice(0, 3);
    const desc =
      openTitles.length > 0
        ? openTitles.join(" • ")
        : inBlock.length > 0
          ? "All tasks in this block are complete."
          : null;
    return {
      name,
      description: desc,
      taskCount: inBlock.length,
      startTime: formatMinutesAsTimeInput(config?.startMinutes ?? 8 * 60),
      endTime: formatMinutesAsTimeInput(config?.endMinutes ?? 12 * 60),
      blockKey: blockKeyFromName(name),
      color: config?.color,
      icon: config?.icon,
      rowVariant:
        normalizedName === "early morning"
          ? "early-morning"
          : normalizedName === "afternoon"
            ? "afternoon"
            : undefined,
    };
  });

  const activeBlockName = getActiveBlockNameAt(nowMinute);
  const taskCountByBlock = blocks.reduce<Record<string, number>>(
    (acc, block) => {
      acc[block.name.trim().toLowerCase()] = block.taskCount;
      return acc;
    },
    {},
  );

  const openCreateEditor = () => {
    setEditorMode("create");
    setEditingBlockName(null);
    setEditorBlockName("");
    setEditorStartTime("08:00");
    setEditorEndTime("12:00");
    setEditorColor(getBlockColor("", blockConfigs.length));
    setEditorIcon("");
    setEditorOpen(true);
  };

  const openEditEditor = (block: Block) => {
    setEditorMode("edit");
    setEditingBlockName(block.name);
    setEditorBlockName(block.name);
    setEditorStartTime(block.startTime);
    setEditorEndTime(block.endTime);
    setEditorColor(
      block.color ??
        getBlockColor(
          block.name,
          blockConfigs.findIndex(
            (c) => c.name.toLowerCase() === block.name.toLowerCase(),
          ),
        ),
    );
    setEditorIcon(block.icon ?? "");
    setEditorOpen(true);
  };

  const saveEditor = () => {
    const rawName =
      editorMode === "edit"
        ? (editingBlockName ?? editorBlockName)
        : editorBlockName;
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const startMinutes = parseTimeInputToMinutes(editorStartTime);
    const endMinutes = parseTimeInputToMinutes(editorEndTime);
    if (startMinutes == null || endMinutes == null) return;
    const color = /^#([0-9a-fA-F]{6})$/.test(editorColor.trim())
      ? editorColor.trim().toLowerCase()
      : undefined;
    setOrUpdateBlockConfig({
      name: trimmed,
      startMinutes,
      endMinutes,
      color,
      icon: editorIcon.trim() || undefined,
    });
    setEditorOpen(false);
  };

  const deleteBlock = () => {
    const name = editingBlockName?.trim();
    if (!name) return;
    removeBlockConfigByName(name);
    for (const task of tasks) {
      if (task.block?.trim().toLowerCase() === name.toLowerCase()) {
        setTaskBlock(task.id, undefined);
      }
    }
    setEditorOpen(false);
  };

  return (
    <>
      <div id="block-screen" className="block-screen">
        <div className="block-screen__header">
          <div className="block-screen__heading-group">
            <Link
              to={{ pathname: CALENDAR_PATH, search: location.search }}
              className="inline-flex w-fit items-center gap-1 text-sm font-medium text-muted transition-colors hover:text-ink"
            >
              <IoChevronBack className="h-3.5 w-3.5" aria-hidden />
              Calendar
            </Link>
            <h1 className="block-screen__title">Blocks</h1>
          </div>
          <button
            onClick={() => {
              openCreateEditor();
            }}
            className="block-screen__add-button"
            aria-label="Create a new block"
          >
            +
          </button>
        </div>
        {blockConfigs.length > 0 ? (
          <BlockDial
            blocks={blockConfigs}
            nowMinute={nowMinute}
            activeBlockName={activeBlockName}
            taskCountByBlock={taskCountByBlock}
          />
        ) : null}
        <div className="block-screen__list w-full">
          {blocks.length === 0 ? (
            <div className="block-screen__row block-screen__empty">
              <h2 className="block-screen__row--title">No blocks yet</h2>
              <p className="block-screen__row--description">
                Create your own block with custom timing to start segmenting
                your day.
              </p>
              <p className="block-screen__row--description">
                Suggested names: {TIME_BLOCK_SUGGESTIONS.join(", ")},{" "}
                {CONTEXT_BLOCK_SUGGESTIONS.join(", ")}.
              </p>
            </div>
          ) : null}
          {blocks.map((block) => (
            <div
              key={block.name}
              data-block-key={block.blockKey}
              className={rowClassName(block.rowVariant)}
            >
              <div className="block-screen__card-header">
                <div className="block-screen__title-group">
                  {block.color || block.icon ? (
                    <span
                      className="block-screen__icon-badge"
                      style={{
                        background: block.color ?? "rgba(113, 113, 122, 0.16)",
                      }}
                    >
                      {renderCategoryIcon(block.icon, "h-4 w-4 text-white")}
                    </span>
                  ) : null}
                  <h2 className="block-screen__row--title">{block.name}</h2>
                </div>
                <span className="block-screen__count-pill">
                  {block.taskCount} {block.taskCount === 1 ? "task" : "tasks"}
                </span>
              </div>
              {block.description ? (
                <p className="block-screen__row--description">
                  {block.description}
                </p>
              ) : null}
              <div className="block-screen__card-footer">
                <p className="block-screen__time-range">
                  {block.startTime} - {block.endTime}
                </p>
                <button
                  type="button"
                  onClick={() => openEditEditor(block)}
                  className="block-screen__edit-button"
                >
                  Edit timing
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <BottomSheet
        snapPoints={["peek", "half", "full"]}
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editorMode === "create" ? "Create Block" : "Edit Block Timing"}
        titleClassName="font-display"
        titleIcon={<IoAdd />}
      >
        <div className="flex flex-col gap-3">
          <div className="flex min-h-11 items-center gap-3 rounded-xl border border-line/90 bg-sunken/90 px-3 py-2">
            <label
              htmlFor="block-editor-name"
              className="shrink-0 text-sm font-medium text-muted"
            >
              Block name
            </label>
            <input
              id="block-editor-name"
              type="text"
              name="blockName"
              autoComplete="off"
              value={editorBlockName}
              onChange={(e) => setEditorBlockName(e.target.value)}
              placeholder="Morning, Work…"
              disabled={editorMode === "edit"}
              className="min-w-0 flex-1 border-0 bg-transparent py-0.5 text-sm text-ink outline-none placeholder:text-faint disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor="block-editor-start"
              className="text-sm font-medium text-muted"
            >
              Start
            </label>
            <input
              id="block-editor-start"
              type="time"
              value={editorStartTime}
              onChange={(e) => setEditorStartTime(e.target.value)}
              className="rounded-lg border border-line-strong/80 bg-surface/80 px-2 py-1 text-xs text-ink outline-none"
            />
            <label
              htmlFor="block-editor-end"
              className="text-sm font-medium text-muted"
            >
              End
            </label>
            <input
              id="block-editor-end"
              type="time"
              value={editorEndTime}
              onChange={(e) => setEditorEndTime(e.target.value)}
              className="rounded-lg border border-line-strong/80 bg-surface/80 px-2 py-1 text-xs text-ink outline-none"
            />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">
              Color
            </p>
            <ColorPicker
              value={editorColor}
              onChange={setEditorColor}
              aria-label="Block color"
            />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">
              Icon
            </p>
            <IconPicker
              value={editorIcon}
              onChange={setEditorIcon}
              onClear={() => setEditorIcon("")}
            />
          </div>
          <button
            type="button"
            onClick={saveEditor}
            className="self-start rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-ink"
          >
            {editorMode === "create" ? "Create block" : "Save block"}
          </button>
          {editorMode === "edit" ? (
            <button
              type="button"
              onClick={deleteBlock}
              className="self-start rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500"
            >
              Delete block
            </button>
          ) : null}
        </div>
      </BottomSheet>
    </>
  );
}
