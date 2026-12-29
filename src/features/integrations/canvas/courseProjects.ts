// Course projects: one project per Canvas course, holding its assignments.
// Runs after every Canvas feed sync, and once when the setting is turned on.
//
// Courses are keyed by `metadata.canvas.courseId` (stable across terms, unlike
// the course name). A course project is created the first time a course shows
// up, named `CSC 2050` from `CSC-2050-S09-2268`, and a user's own name sticks.
//
// Only assignments without a project are placed. One moved into another
// project stays there; one removed from every project is placed back in its
// course on the next sync.

import { useProjectsStore } from "@/features/projects/projectsStore";
import { withoutUndo } from "@/features/undo/undoStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import type { Task } from "@/types";
import { courseIdFromUrl } from "./feed";

type CourseInfo = { courseId: string; name: string; taskIds: string[] };

/**
 * `CSC-2050-S09-2268` → `CSC 2050`: drops the section and term codes Canvas
 * appends. Names that don't look like `SUBJ-NUM-…` are returned unchanged.
 */
export function shortCourseName(raw: string): string {
  const match = raw.trim().match(/^([A-Za-z]{2,6})[-\s]?(\d{3,4}[A-Za-z]?)(?:[-\s].*)?$/);
  return match ? `${match[1].toUpperCase()} ${match[2]}` : raw.trim();
}

function collectCourses(tasks: Task[]): Map<string, CourseInfo> {
  const courses = new Map<string, CourseInfo>();
  for (const task of tasks) {
    if (task.kind !== "canvas-ics" || task.parentId) continue;
    const canvas = task.metadata?.canvas;
    // Tasks imported before the feed parser understood `include_contexts`
    // links have no stored courseId yet; derive it from the link.
    const courseId =
      canvas?.courseId?.trim() ||
      (canvas?.assignmentUrl ? courseIdFromUrl(canvas.assignmentUrl) : undefined);
    if (!courseId) continue;
    const info = courses.get(courseId) ?? {
      courseId,
      name: "",
      taskIds: [],
    };
    if (!info.name && canvas?.course?.trim()) info.name = canvas.course.trim();
    info.taskIds.push(task.id);
    courses.set(courseId, info);
  }
  return courses;
}

/** Creates missing course projects and files unplaced assignments into them.
 * Returns how many projects were created and tasks placed. */
export function syncCourseProjects(): { created: number; placed: number } {
  const tasks = useTasksStore.getState().tasks;
  const courses = collectCourses(tasks);
  if (courses.size === 0) return { created: 0, placed: 0 };

  const projectsStore = useProjectsStore.getState();
  const projectByCourse = new Map(
    projectsStore.projects
      .filter((p) => p.courseId)
      .map((p) => [p.courseId!, p.id] as const),
  );

  // Course projects made before names were shortened still carry the raw
  // Canvas name; shorten those, but leave any the user renamed.
  for (const project of projectsStore.projects) {
    const course = project.courseId ? courses.get(project.courseId) : undefined;
    if (!course?.name || project.name !== course.name) continue;
    const short = shortCourseName(course.name);
    if (short !== project.name) projectsStore.updateProject(project.id, { name: short });
  }

  let created = 0;
  for (const course of courses.values()) {
    if (projectByCourse.has(course.courseId)) continue;
    const id = useProjectsStore
      .getState()
      .createProject(course.name ? shortCourseName(course.name) : `Course ${course.courseId}`, {
        courseId: course.courseId,
      });
    if (id) {
      projectByCourse.set(course.courseId, id);
      created += 1;
    }
  }

  const byId = new Map(tasks.map((t) => [t.id, t]));
  const setTaskProject = useTasksStore.getState().setTaskProject;
  let placed = 0;
  for (const course of courses.values()) {
    const projectId = projectByCourse.get(course.courseId);
    if (!projectId) continue;
    for (const taskId of course.taskIds) {
      if (byId.get(taskId)?.projectId) continue;
      // Done by the Canvas sync, not the user: not an undo step.
      withoutUndo(() => setTaskProject(taskId, projectId));
      placed += 1;
    }
  }

  return { created, placed };
}
