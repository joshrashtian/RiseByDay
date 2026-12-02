// Pure project helpers: no React, no stores.

import type { Project, Task } from "@/types";

export const PROJECTS_BASE_PATH = "/tasks/projects";

export function projectPath(projectId: string): string {
  return `${PROJECTS_BASE_PATH}/${projectId}`;
}

/** The project id in `/tasks/projects/:id` (and anything under it). */
export function projectIdFromPath(pathname: string): string | undefined {
  const prefix = `${PROJECTS_BASE_PATH}/`;
  if (!pathname.startsWith(prefix)) return undefined;
  const id = pathname.slice(prefix.length).split("/")[0];
  return id ? decodeURIComponent(id) : undefined;
}

/** Dot colors offered for a new project; picked in turn so neighbours differ. */
export const PROJECT_COLORS = [
  "#60a5fa",
  "#f472b6",
  "#34d399",
  "#fbbf24",
  "#a78bfa",
  "#f87171",
  "#2dd4bf",
  "#fb923c",
] as const;

export function suggestProjectColor(existing: Project[]): string {
  return PROJECT_COLORS[existing.length % PROJECT_COLORS.length];
}

export const DEFAULT_PROJECT_COLOR = "#94a3b8";

export function projectColor(project: Pick<Project, "color">): string {
  return project.color ?? DEFAULT_PROJECT_COLOR;
}

/** Top-level tasks in a project; subtasks show inside their parent's row. */
export function tasksInProject(tasks: Task[], projectId: string): Task[] {
  return tasks.filter((t) => t.projectId === projectId && !t.parentId);
}

export type ProjectProgress = { done: number; total: number; remaining: number };

export function projectProgress(tasks: Task[], projectId: string): ProjectProgress {
  const inProject = tasksInProject(tasks, projectId);
  const done = inProject.filter((t) => t.done).length;
  return { done, total: inProject.length, remaining: inProject.length - done };
}

/** Next undone due date in the project, for "next up" hints. */
export function nextDueInProject(tasks: Task[], projectId: string): Date | undefined {
  let next: Date | undefined;
  for (const task of tasksInProject(tasks, projectId)) {
    if (task.done || !task.dueDate) continue;
    if (!next || task.dueDate < next) next = task.dueDate;
  }
  return next;
}

/** Active first; then by deadline (soonest first, none last), then name. */
export function sortProjects(projects: Project[]): Project[] {
  return [...projects].sort((a, b) => {
    if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
    const ad = a.deadline?.getTime() ?? Number.POSITIVE_INFINITY;
    const bd = b.deadline?.getTime() ?? Number.POSITIVE_INFINITY;
    if (ad !== bd) return ad - bd;
    return a.name.localeCompare(b.name);
  });
}

export function activeProjects(projects: Project[]): Project[] {
  return sortProjects(projects.filter((p) => !p.archived));
}

export function isCourseProject(project: Pick<Project, "courseId">): boolean {
  return Boolean(project.courseId);
}

/** Drops course projects while the Canvas "course projects" setting is off. */
export function visibleProjects(projects: Project[], showCourses: boolean): Project[] {
  return showCourses ? projects : projects.filter((p) => !p.courseId);
}
