import { IoCalendarOutline, IoClose, IoSearch, IoSwapVertical } from "react-icons/io5";
import type { TaskViewMode } from "./taskView";
import type { Selection } from "react-aria-components";
import type { MultiSelectItemType } from "../base/input/multi-select";
import FilterInput from "@/ui/filter/FilterInput";
import FilterSelect from "@/ui/filter/FilterSelect";
import FilterButton from "@/ui/filter/FilterButton";
import type { GroupSortConfig, TaskSortConfig } from "../../lib/taskSort";
import { sortLabel } from "../../lib/taskSort";
import { TasksSortMenu } from "./TasksSortMenu";

export type TasksHeaderProps = {
  taskSearch: string;
  onTaskSearchChange: (value: string) => void;
  blockFilters: Set<string>;
  onBlockFiltersChange: (value: Set<string>) => void;
  categoryFilters: Set<string>;
  onCategoryFiltersChange: (value: Set<string>) => void;
  dueTodayOnly: boolean;
  onDueTodayOnlyChange: (value: boolean) => void;
  blocks: string[];
  categories: string[];
  sortMenuOpen: boolean;
  onSortMenuOpenChange: (open: boolean) => void;
  taskSort: TaskSortConfig;
  onTaskSortChange: (config: TaskSortConfig) => void;
  groupSort: GroupSortConfig;
  onGroupSortChange: (config: GroupSortConfig) => void;
  viewMode: TaskViewMode;
  hideCategoryFilter?: boolean;
};

const toItems = (values: string[]): MultiSelectItemType[] =>
  values.map((value) => ({ id: value, label: value, textValue: value }));

const selectionToSet = (selection: Selection, values: string[]): Set<string> => {
  if (selection === "all") return new Set(values);
  return new Set(Array.from(selection, (value) => String(value)));
};

/** One selection reads as its name ("Morning"); more reads as a count ("3 blocks"). */
const summarize = (selected: Set<string>, noun: string) => (count: number) =>
  count === 1 ? Array.from(selected)[0] : `${count} ${noun}s`;

export function TasksHeader({
  taskSearch,
  onTaskSearchChange,
  blockFilters,
  onBlockFiltersChange,
  categoryFilters,
  onCategoryFiltersChange,
  dueTodayOnly,
  onDueTodayOnlyChange,
  blocks,
  categories,
  sortMenuOpen,
  onSortMenuOpenChange,
  taskSort,
  onTaskSortChange,
  groupSort,
  onGroupSortChange,
  viewMode,
  hideCategoryFilter = false,
}: TasksHeaderProps) {
  const showCategoryFilter = !hideCategoryFilter && categories.length > 0;
  const showBlockFilter = blocks.length > 0;

  const hasFilters =
    taskSearch.trim() !== "" ||
    blockFilters.size > 0 ||
    (!hideCategoryFilter && categoryFilters.size > 0) ||
    dueTodayOnly;

  const clearFilters = () => {
    onTaskSearchChange("");
    onBlockFiltersChange(new Set());
    if (!hideCategoryFilter) onCategoryFiltersChange(new Set());
    onDueTodayOnlyChange(false);
  };

  return (
    <header className="shrink-0 px-5 pb-3 pt-4 sm:px-8 sm:pt-6">
      {/* The fixed TasksSideRail sits 16px from the right edge and is 60px wide;
          cap the centered column so its right edge always clears it. */}
      <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 sm:max-w-[min(48rem,calc(100%-6.5rem))] xl:max-w-[min(56rem,calc(100%-6.5rem))]">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <FilterInput
            type="search"
            icon={<IoSearch />}
            value={taskSearch}
            onChange={(e) => onTaskSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && taskSearch) {
                e.preventDefault();
                onTaskSearchChange("");
              }
            }}
            placeholder="Search tasks…"
            autoComplete="off"
            aria-label="Search tasks by title, category, or tags"
            title="Searches titles, categories and tags · Esc to clear"
            className="min-w-48 flex-1 basis-60"
            inputClassName="[&::-webkit-search-cancel-button]:hidden"
          />

          {showBlockFilter ? (
            <div className="max-w-44 shrink-0">
              <FilterSelect
                aria-label="Filter by block"
                items={toItems(blocks)}
                selectedKeys={blockFilters}
                onSelectionChange={(keys) => onBlockFiltersChange(selectionToSet(keys, blocks))}
                placeholder="Block"
                showFooter
                selectedCountFormatter={summarize(blockFilters, "block")}
                popoverClassName="min-w-56"
              />
            </div>
          ) : null}

          {showCategoryFilter ? (
            <div className="max-w-48 shrink-0">
              <FilterSelect
                aria-label="Filter by category"
                items={toItems(categories)}
                selectedKeys={categoryFilters}
                onSelectionChange={(keys) =>
                  onCategoryFiltersChange(selectionToSet(keys, categories))
                }
                placeholder="Category"
                showFooter
                selectedCountFormatter={(count) =>
                  count === 1 ? Array.from(categoryFilters)[0] : `${count} categories`
                }
                popoverClassName="min-w-56"
              />
            </div>
          ) : null}

          <FilterButton
            icon={<IoCalendarOutline />}
            active={dueTodayOnly}
            onClick={() => onDueTodayOnlyChange(!dueTodayOnly)}
            title="Only show tasks due today"
          >
            Today
          </FilterButton>

          <FilterButton
            icon={<IoSwapVertical />}
            active={sortMenuOpen}
            aria-expanded={sortMenuOpen}
            aria-label="Sort"
            onClick={() => onSortMenuOpenChange(!sortMenuOpen)}
            className="px-2.5 sm:hidden"
          />

          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-muted transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-accent outline-none"
            >
              <IoClose className="size-4" aria-hidden />
              Clear
            </button>
          ) : null}
        </div>

        {sortMenuOpen ? (
          <div className="sm:hidden">
            <TasksSortMenu
              open={sortMenuOpen}
              onClose={() => onSortMenuOpenChange(false)}
              taskSort={taskSort}
              onTaskSortChange={onTaskSortChange}
              groupSort={groupSort}
              onGroupSortChange={onGroupSortChange}
              hideSectionOrder={viewMode === "all"}
              className="w-full"
            />
            <p className="mt-2 text-xs text-muted">{sortLabel(taskSort)}</p>
          </div>
        ) : null}
      </div>
    </header>
  );
}
