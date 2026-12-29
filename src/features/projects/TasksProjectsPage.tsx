import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DateTime } from "luxon";
import { IoAdd, IoFolderOpenOutline } from "react-icons/io5";
import { useBreadcrumbs } from "@/app/shell/breadcrumbs/useBreadcrumbs";
import { useProjectsStore } from "@/features/projects/projectsStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import {
  isCourseProject,
  nextDueInProject,
  projectColor,
  projectPath,
  projectProgress,
  sortProjects,
  visibleProjects,
} from "@/features/projects/projects";
import { useCalendarIntegrationsStore } from "@/features/integrations/calendarIntegrationsStore";
import { CanvasLmsIcon } from "@/features/integrations/canvas/CanvasLmsIcon";
import type { Project, Task } from "@/types";
import { ProjectProgressBar } from "./ProjectProgressBar";
import { ProjectBanner } from "./ProjectBanner";
import { ProjectIcon } from "./ProjectIcon";
import { useProjectFormPopup } from "@/features/projects/useProjectFormPopup";

export function TasksProjectsPage() {
  useBreadcrumbs([{ label: "Your Tasks", to: "/tasks" }, { label: "Projects" }]);
  const projects = useProjectsStore((s) => s.projects);
  const tasks = useTasksStore((s) => s.tasks);
  const { openCreate } = useProjectFormPopup();
  const [showArchived, setShowArchived] = useState(false);

  const showCourses = useCalendarIntegrationsStore((s) => s.canvasCourseProjects);
  const sorted = useMemo(
    () => sortProjects(visibleProjects(projects, showCourses)),
    [projects, showCourses],
  );
  const active = sorted.filter((p) => !p.archived && !isCourseProject(p));
  const courses = sorted.filter((p) => !p.archived && isCourseProject(p));
  const archived = sorted.filter((p) => p.archived);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto pb-24 pt-6">
        <div className="mx-auto w-full max-w-3xl px-5 xl:max-w-5xl">
          <header className="mb-6 flex items-end justify-between gap-4">
            <h1 className="font-display text-left text-3xl font-bold tracking-tight">
              Projects
            </h1>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-canvas transition-opacity hover:opacity-90"
            >
              <IoAdd className="h-3.5 w-3.5" aria-hidden />
              New project
            </button>
          </header>


          {active.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong/80 bg-surface/30 px-6 py-12 text-center">
              <IoFolderOpenOutline className="mx-auto h-10 w-10 text-faint" />
              <p className="mt-3 text-sm font-medium text-muted">No active projects</p>
              <p className="mt-1 text-sm text-muted">
                A project is a goal with an end. Group the tasks that get you there.
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line/70 px-3.5 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-surface/80 hover:text-ink"
              >
                <IoAdd className="h-3.5 w-3.5" aria-hidden />
                Create a project
              </button>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {active.map((project) => (
                <ProjectCard key={project.id} project={project} tasks={tasks} />
              ))}
            </ul>
          )}

          {courses.length > 0 ? (
            <section className="mt-8" aria-label="Courses">
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold uppercase tracking-wide text-muted">
                <CanvasLmsIcon color="#D64027"  />
                Courses
              </h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {courses.map((project) => (
                  <ProjectCard key={project.id} project={project} tasks={tasks} />
                ))}
              </ul>
            </section>
          ) : null}

          {archived.length > 0 ? (
            <section className="mt-8">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted hover:text-ink"
              >
                {showArchived ? "Hide" : "Show"} archived ({archived.length})
              </button>
              {showArchived ? (
                <ul className="grid grid-cols-1 gap-3 opacity-70 sm:grid-cols-2">
                  {archived.map((project) => (
                    <ProjectCard key={project.id} project={project} tasks={tasks} />
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ProjectCard({ project, tasks }: { project: Project; tasks: Task[] }) {
  const progress = projectProgress(tasks, project.id);
  const nextDue = nextDueInProject(tasks, project.id);
  const color = projectColor(project);

  return (
    <li className="list-none">
      <Link
        to={projectPath(project.id)}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-line/60 bg-surface/45 shadow-sm ring-1 ring-line/40 backdrop-blur-xl transition-colors hover:bg-surface/80"
      >
        <ProjectBanner image={project.headerImage} color={color} className="h-20 w-full">
          <ProjectIcon
            project={project}
            className="absolute bottom-2.5 left-4 h-9 w-9 rounded-xl shadow-sm"
            iconClassName="h-5 w-5"
          />
        </ProjectBanner>
        <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-ink">
            {project.name}
          </span>

          {project.deadline ? (
            <span className="shrink-0 text-xs font-medium text-muted">
              Due {DateTime.fromJSDate(project.deadline).toFormat("LLL d")}
            </span>
          ) : null}
        </div>
        <ProjectProgressBar progress={progress} color={color} />
        <p className="text-xs text-muted">
          {progress.total === 0
            ? "No tasks yet"
            : progress.remaining === 0
              ? `All ${progress.total} done`
              : `${progress.remaining} left of ${progress.total}`}
          {nextDue
            ? ` · next ${DateTime.fromJSDate(nextDue).toRelativeCalendar() ?? ""}`
            : ""}
        </p>
        </div>
      </Link>
    </li>
  );
}
