import { IoFolderOutline, IoSchoolOutline } from "react-icons/io5";
import { getCategoryIconOption } from "@/ui/icons/categoryIcons";
import { isCourseProject, projectColor } from "@/features/projects/projects";
import type { Project } from "@/types";

/**
 * A project's icon in white on a tile of its color. Projects without a chosen
 * icon get a folder, courses a graduation cap.
 */
export function ProjectIcon({
  project,
  className = "h-8 w-8 rounded-lg",
  iconClassName = "h-4 w-4",
}: {
  project: Pick<Project, "icon" | "color" | "courseId">;
  className?: string;
  iconClassName?: string;
}) {
  const color = projectColor(project);
  const Icon =
    getCategoryIconOption(project.icon)?.Icon ??
    (isCourseProject(project) ? IoSchoolOutline : IoFolderOutline);
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center text-white ${className}`}
      style={{ backgroundColor: color }}
      aria-hidden
    >
      <Icon className={iconClassName} />
    </span>
  );
}
