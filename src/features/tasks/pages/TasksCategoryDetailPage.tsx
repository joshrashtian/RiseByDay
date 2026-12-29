import { useMemo } from "react";
import { Navigate, useParams } from "react-router-dom";
import { IoSettingsOutline } from "react-icons/io5";
import { TasksWorkspace } from "../components/TasksWorkspace";
import { TASKS_COLUMN_CLASS } from "../lib/taskView";
import { useBreadcrumbs } from "@/app/shell/breadcrumbs/useBreadcrumbs";
import {
  getCategoryConfigByName,
  resolveCategoryVisual,
  slugToCategory,
} from "../lib/taskCategories";
import { renderCategoryIcon } from "@/ui/icons/categoryIcons";

export function TasksCategoryDetailPage() {
  const { categorySlug = "" } = useParams();
  const categoryName = useMemo(
    () => slugToCategory(categorySlug),
    [categorySlug],
  );
  useBreadcrumbs([
    { label: "Your Tasks", to: "/tasks" },
    { label: "Categories", to: "/tasks/categories" },
    { label: categoryName ?? "" },
  ]);

  if (!categoryName) {
    return <Navigate to="/tasks/categories" replace />;
  }

  const visual = resolveCategoryVisual(categoryName);
  const hasStyle = Boolean(getCategoryConfigByName(categoryName));

  return (
    <>
      <header className="shrink-0 px-5 pt-6">
        <div className={`flex flex-wrap items-center justify-between gap-3 ${TASKS_COLUMN_CLASS}`}>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold uppercase tracking-wide"
              style={{
                backgroundColor: visual.bg,
                color: visual.text,
                borderColor: visual.border,
              }}
            >
              {visual.icon ? (
                <span className="inline-flex items-center">
                  {renderCategoryIcon(visual.icon, "h-4 w-4")}
                </span>
              ) : null}
              {categoryName}
            </span>
            {!hasStyle ? (
              <span className="text-xs text-muted">
                Using default colors
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new Event("rbd:open-settings"))
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/50 px-3 py-1.5 text-xs font-semibold text-muted ring-1 ring-line/30 backdrop-blur-xl transition-colors hover:bg-surface/80"
          >
            <IoSettingsOutline className="h-3.5 w-3.5" aria-hidden />
            Edit style
          </button>
        </div>
      </header>
      <TasksWorkspace
        topPadding="none"
        contentWidth="wide"
        composerLayout="none"
        initialCategoryFilter={categoryName}
        lockCategoryFilter
      />
    </>
  );
}
