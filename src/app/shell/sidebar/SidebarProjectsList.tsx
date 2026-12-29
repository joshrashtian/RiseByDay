import { useMemo } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { IoAdd } from "react-icons/io5";
import { useShallow } from "zustand/react/shallow";
import { useProjectsStore } from "@/features/projects/projectsStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import {
  PROJECTS_BASE_PATH,
  activeProjects,
  isCourseProject,
  projectColor,
  projectIdFromPath,
  projectPath,
  projectProgress,
  visibleProjects,
} from "@/features/projects/projects";
import { sidebarTokens as tokens } from "./sidebarTokens";
import { useProjectFormPopup } from "@/features/projects/useProjectFormPopup";
import { useCalendarIntegrationsStore } from "@/features/integrations/calendarIntegrationsStore";

/** How many active projects the sidebar lists before "View all". */
const MAX_LISTED = 6;

type Props = {
  /** False in the icon-only rail: rows shrink to colored dots. */
  showLabel: boolean;
};

/** Active projects, listed under the Tasks nav item. */
export function SidebarProjectsList({ showLabel }: Props) {
  const projects = useProjectsStore((s) => s.projects);
  const showCourses = useCalendarIntegrationsStore((s) => s.canvasCourseProjects);
  // Own projects first, then courses: a term's worth of courses shouldn't
  // push the user's projects out of view.
  const active = useMemo(() => {
    const sorted = activeProjects(visibleProjects(projects, showCourses));
    return [
      ...sorted.filter((p) => !isCourseProject(p)),
      ...sorted.filter(isCourseProject),
    ];
  }, [projects, showCourses]);
  const listed = active.slice(0, MAX_LISTED);
  const remaining = useTasksStore(
    useShallow((s) =>
      listed.map((p) => projectProgress(s.tasks, p.id).remaining),
    ),
  );
  const { pathname } = useLocation();
  const currentId = projectIdFromPath(pathname);
  const onOverview = pathname === PROJECTS_BASE_PATH;
  const { openCreate } = useProjectFormPopup();

  if (!showLabel) {
    if (listed.length === 0) return null;
    return (
      <div className="mt-1 flex flex-col items-center gap-1 border-t border-sidebar-line pt-2">
        {listed.map((project) => (
          <NavLink
            key={project.id}
            to={projectPath(project.id)}
            aria-label={project.name}
            title={project.name}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              currentId === project.id ? tokens.navItemActive : tokens.navItemIdle
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: projectColor(project) }}
            />
          </NavLink>
        ))}
      </div>
    );
  }

  return (
    <section aria-label="Projects" className="mt-3 flex min-h-0 flex-col">
      <div className="flex items-center justify-between px-2 pb-1">
        <NavLink
          to={PROJECTS_BASE_PATH}
          className={`font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            onOverview ? "text-sidebar-ink-active" : "text-faint hover:text-sidebar-ink-active"
          }`}
        >
          Projects
        </NavLink>
        <button
          type="button"
          onClick={openCreate}
          aria-label="New project"
          title="New project"
          className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${tokens.utilityButton}`}
        >
          <IoAdd className="text-sm" />
        </button>
      </div>

      {listed.length === 0 ? (
        <button
          type="button"
          onClick={openCreate}
          className="mx-2 rounded-lg border border-dashed border-sidebar-line px-2 py-2 text-left text-xs text-faint transition-colors hover:text-sidebar-ink-active"
        >
          Group tasks toward a goal
        </button>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {listed.map((project, i) => {
            const isActive = currentId === project.id;
            const left = remaining[i] ?? 0;
            const startsCourses =
              isCourseProject(project) && (i === 0 || !isCourseProject(listed[i - 1]));
            return (
              <li key={project.id} className="list-none">
                {startsCourses ? (
                  <p className="px-2 pb-1 pt-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-faint">
                    Courses
                  </p>
                ) : null}
                <NavLink
                  to={projectPath(project.id)}
                  className={`flex h-8 items-center gap-2.5 rounded-lg pl-4 pr-2 text-sm transition-colors ${
                    isActive ? tokens.navItemActive : tokens.navItemIdle
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: projectColor(project) }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {project.name}
                  </span>
                  {left > 0 ? (
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums text-faint">
                      {left}
                    </span>
                  ) : null}
                </NavLink>
              </li>
            );
          })}
          {active.length > MAX_LISTED ? (
            <li className="list-none">
              <NavLink
                to={PROJECTS_BASE_PATH}
                className="flex h-7 items-center pl-8 text-xs text-faint transition-colors hover:text-sidebar-ink-active"
              >
                View all {active.length}
              </NavLink>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
