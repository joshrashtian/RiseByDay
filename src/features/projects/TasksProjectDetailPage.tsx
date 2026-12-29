import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { DateTime } from "luxon";
import {
  IoArchiveOutline,
  IoArrowBack,
  IoCalendarClearOutline,
  IoCreateOutline,
  IoExitOutline,
  IoPeopleOutline,
  IoTrashOutline,
} from "react-icons/io5";
import { useShallow } from "zustand/react/shallow";
import { useBreadcrumbs } from "@/app/shell/breadcrumbs/useBreadcrumbs";
import { useProjectsStore } from "@/features/projects/projectsStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import {
  PROJECTS_BASE_PATH,
  PROJECT_ROLE_LABEL,
  canManageProject,
  projectColor,
  projectProgress,
  projectRole,
} from "@/features/projects/projects";
import { TasksWorkspace } from "@/features/tasks/components/TasksWorkspace";
import { TASKS_COLUMN_CLASS } from "@/features/tasks/lib/taskView";
import { ProjectProgressBar } from "./ProjectProgressBar";
import { ProjectBanner } from "./ProjectBanner";
import { ProjectIcon } from "./ProjectIcon";
import { useProjectFormPopup } from "@/features/projects/useProjectFormPopup";

const chipClass =
  "inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/50 px-3 py-1.5 text-xs font-semibold text-muted ring-1 ring-line/30 backdrop-blur-xl transition-colors hover:bg-surface/80";

export function TasksProjectDetailPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const { project, updateProject, deleteProject } = useProjectsStore(
    useShallow((s) => ({
      project: s.projects.find((p) => p.id === projectId),
      updateProject: s.updateProject,
      deleteProject: s.deleteProject,
    })),
  );
  const progress = useTasksStore(
    useShallow((s) => projectProgress(s.tasks, projectId)),
  );

  const [draftName, setDraftName] = useState(project?.name ?? "");
  const { openEdit } = useProjectFormPopup();
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setDraftName(project?.name ?? "");
    setConfirmDelete(false);
  }, [project?.id, project?.name]);

  useBreadcrumbs([
    { label: "Your Tasks", to: "/tasks" },
    { label: "Projects", to: PROJECTS_BASE_PATH },
    { label: project?.name ?? "" },
  ]);

  if (!project) return <Navigate to={PROJECTS_BASE_PATH} replace />;

  const color = projectColor(project);
  const isOwner = canManageProject(project);
  const role = projectRole(project);
  const commitName = () => {
    if (draftName.trim() && draftName.trim() !== project.name) {
      updateProject(project.id, { name: draftName });
    } else {
      setDraftName(project.name);
    }
  };

  return (
    <>
      <header className="shrink-0 px-5 pb-1 pt-6">
        <div className={`flex flex-col gap-3 ${TASKS_COLUMN_CLASS}`}>
          <Link
            to={PROJECTS_BASE_PATH}
            className="-ml-1 inline-flex w-fit items-center gap-1.5 rounded-md px-1 py-0.5 text-sm font-medium text-muted transition-colors hover:text-ink"
          >
            <IoArrowBack className="h-4 w-4" aria-hidden />
            Back to Projects
          </Link>
          <ProjectBanner
            image={project.headerImage}
            color={color}
            className="h-28 w-full rounded-2xl ring-1 ring-line/40 sm:h-36"
          >
            {isOwner ? (
              <button
                type="button"
                onClick={() => openEdit(project)}
                aria-label="Change project icon"
                title="Change icon"
                className="absolute bottom-2.5 left-2.5 flex rounded-xl transition-opacity hover:opacity-85"
              >
                <ProjectIcon
                  project={project}
                  className="h-11 w-11 rounded-xl shadow-sm"
                  iconClassName="h-6 w-6"
                />
              </button>
            ) : (
              <ProjectIcon
                project={project}
                className="absolute bottom-2.5 left-2.5 h-11 w-11 rounded-xl shadow-sm"
                iconClassName="h-6 w-6"
              />
            )}
            {isOwner ? (
            <button
              type="button"
              onClick={() => openEdit(project)}
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1.5 text-xs font-semibold text-white opacity-80 backdrop-blur transition-opacity hover:opacity-100"
            >
              <IoCreateOutline className="h-3.5 w-3.5" aria-hidden />
              {project.headerImage ? "Change cover" : "Add cover"}
            </button>
            ) : null}
          </ProjectBanner>
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  setDraftName(project.name);
                  e.currentTarget.blur();
                }
              }}
              aria-label="Project name"
              readOnly={!isOwner}
              className="min-w-0 flex-1 rounded-lg bg-transparent font-display text-3xl font-bold tracking-tight text-ink outline-none focus:bg-surface/40"
            />
            {project.archived ? (
              <span className="rounded-full bg-zinc-500/15 px-2.5 py-1 text-xs font-semibold text-muted">
                Archived
              </span>
            ) : null}
            {!isOwner ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
                <IoPeopleOutline className="h-3.5 w-3.5" aria-hidden />
                Shared · {PROJECT_ROLE_LABEL[role]}
              </span>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <ProjectProgressBar progress={progress} color={color} />
            <p className="text-xs text-muted">
              {progress.total === 0
                ? "No tasks yet. Type one in the bar below and it lands here."
                : `${progress.done} of ${progress.total} done`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner ? (
              <button type="button" onClick={() => openEdit(project)} className={chipClass}>
                <IoCreateOutline className="h-3.5 w-3.5" aria-hidden />
                Edit
              </button>
            ) : null}
            {project.deadline ? (
              <span className={chipClass}>
                <IoCalendarClearOutline className="h-3.5 w-3.5" aria-hidden />
                Due {DateTime.fromJSDate(project.deadline).toFormat("ccc, LLL d")}
              </span>
            ) : null}
            {isOwner ? (
              <button
                type="button"
                onClick={() => updateProject(project.id, { archived: !project.archived })}
                className={chipClass}
              >
                <IoArchiveOutline className="h-3.5 w-3.5" aria-hidden />
                {project.archived ? "Unarchive" : "Archive"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                deleteProject(project.id);
                navigate(PROJECTS_BASE_PATH, { replace: true });
              }}
              onBlur={() => setConfirmDelete(false)}
              className={
                confirmDelete
                  ? "inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
                  : chipClass
              }
            >
              {isOwner ? (
                <IoTrashOutline className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <IoExitOutline className="h-3.5 w-3.5" aria-hidden />
              )}
              {isOwner
                ? confirmDelete
                  ? "Delete project? Tasks are kept"
                  : "Delete"
                : confirmDelete
                  ? "Leave project? Your tasks are kept"
                  : "Leave"}
            </button>
          </div>
        </div>
      </header>
      <TasksWorkspace
        topPadding="none"
        contentWidth="wide"
        composerLayout="none"
        projectId={project.id}
      />
    </>
  );
}
