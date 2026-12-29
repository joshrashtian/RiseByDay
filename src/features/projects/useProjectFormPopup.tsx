import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { usePopup } from "@/app/providers/PopupProvider";
import { ProjectFormPopup } from "@/features/projects/ProjectFormPopup";
import { projectPath } from "@/features/projects/projects";
import type { Project } from "@/types";

/** Opens the project form popup: `openCreate()` then lands on the new
 * project's page; `openEdit(project)` edits in place. */
export function useProjectFormPopup() {
  const { open, close } = usePopup();
  const navigate = useNavigate();

  const openCreate = useCallback(() => {
    open(
      <ProjectFormPopup
        onClose={close}
        onCreated={(id) => navigate(projectPath(id))}
      />,
    );
  }, [open, close, navigate]);

  const openEdit = useCallback(
    (project: Project) => {
      open(<ProjectFormPopup key={project.id} project={project} onClose={close} />);
    },
    [open, close],
  );

  return { openCreate, openEdit };
}
