import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Project, ProjectRole } from "@/types";
import type { ProjectRow } from "@/types/database";
import { canManageProject, suggestProjectColor } from "@/features/projects/projects";
import { useTasksStore } from "@/features/tasks/tasksStore";

const STORAGE_KEY = "risebyday-projects";

type ProjectPatch = Partial<
  Pick<Project, "name" | "color" | "icon" | "deadline" | "archived" | "headerImage">
>;

type ProjectsState = {
  projects: Project[];
  /** Ids changed locally since the last successful push. */
  dirtyIds: string[];
  /** Ids deleted locally whose tombstone hasn't reached the server. */
  pendingDeletedIds: string[];
  /** Shared projects this user left locally; their membership row still has
   * to be removed on the server. */
  pendingLeaveIds: string[];
  /** `settings` of each project as last pulled, so a push keeps keys this
   * client doesn't know about. */
  remoteSettings: Record<string, ProjectRow["settings"]>;
  syncedUserId: string | null;

  createProject: (
    name: string,
    patch?: Omit<ProjectPatch, "name"> & { courseId?: string },
  ) => string | undefined;
  updateProject: (id: string, patch: ProjectPatch) => void;
  /** Deletes the project if this user owns it, otherwise leaves it. Either
   * way it disappears here; this user's tasks stay, moved out of it. */
  deleteProject: (id: string) => void;

  upsertFromRemote: (project: Project, settings: ProjectRow["settings"]) => void;
  removeFromRemote: (id: string) => void;
  clearDirty: (ids: string[]) => void;
  clearPendingDeletedIds: (ids: string[]) => void;
  clearPendingLeaveIds: (ids: string[]) => void;
  setSyncedUserId: (userId: string) => void;
  resetForAccount: (userId: string) => void;
};

function reviveProject(raw: Record<string, unknown>): Project | undefined {
  if (typeof raw.id !== "string" || typeof raw.name !== "string") return undefined;
  const date = (value: unknown) => {
    if (value == null || value === "") return undefined;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  const deadline = date(raw.deadline);
  const role: ProjectRole | undefined =
    raw.role === "owner" || raw.role === "editor" || raw.role === "viewer"
      ? raw.role
      : undefined;
  return {
    id: raw.id,
    name: raw.name,
    createdAt: date(raw.createdAt) ?? new Date(0),
    updatedAt: date(raw.updatedAt) ?? new Date(0),
    ...(typeof raw.color === "string" && raw.color ? { color: raw.color } : {}),
    ...(deadline ? { deadline } : {}),
    ...(typeof raw.icon === "string" && raw.icon ? { icon: raw.icon } : {}),
    ...(raw.archived === true ? { archived: true } : {}),
    ...(typeof raw.courseId === "string" && raw.courseId ? { courseId: raw.courseId } : {}),
    ...(typeof raw.headerImage === "string" && raw.headerImage.startsWith("data:image/")
      ? { headerImage: raw.headerImage }
      : {}),
    ...(role ? { role } : {}),
  };
}

function addUnique(list: string[], id: string): string[] {
  return list.includes(id) ? list : [...list, id];
}

export const useProjectsStore = create<ProjectsState>()(
  persist(
    (set, get) => ({
      projects: [],
      dirtyIds: [],
      pendingDeletedIds: [],
      pendingLeaveIds: [],
      remoteSettings: {},
      syncedUserId: null,

      createProject: (name, patch = {}) => {
        const trimmed = name.trim();
        if (!trimmed) return undefined;
        const now = new Date();
        const id = crypto.randomUUID();
        const project: Project = {
          id,
          name: trimmed,
          color: patch.color ?? suggestProjectColor(get().projects),
          createdAt: now,
          updatedAt: now,
          ...(patch.icon ? { icon: patch.icon } : {}),
          ...(patch.deadline ? { deadline: patch.deadline } : {}),
          ...(patch.archived ? { archived: true } : {}),
          ...(patch.headerImage ? { headerImage: patch.headerImage } : {}),
          ...(patch.courseId ? { courseId: patch.courseId } : {}),
        };
        set((s) => ({
          projects: [...s.projects, project],
          dirtyIds: addUnique(s.dirtyIds, id),
        }));
        return id;
      },

      updateProject: (id, patch) =>
        set((s) => {
          const existing = s.projects.find((p) => p.id === id);
          // The server only takes project edits from the owner.
          if (!existing || !canManageProject(existing)) return s;
          const name = patch.name !== undefined ? patch.name.trim() : existing.name;
          if (!name) return s;
          const next: Project = { ...existing, ...patch, name, updatedAt: new Date() };
          if (!next.icon) delete next.icon;
          if (!next.deadline) delete next.deadline;
          if (!next.archived) delete next.archived;
          if (!next.headerImage) delete next.headerImage;
          return {
            projects: s.projects.map((p) => (p.id === id ? next : p)),
            dirtyIds: addUnique(s.dirtyIds, id),
          };
        }),

      deleteProject: (id) => {
        const project = get().projects.find((p) => p.id === id);
        if (!project) return;
        const owns = canManageProject(project);
        useTasksStore.getState().clearProjectFromTasks(id);
        set((s) => {
          const { [id]: _dropped, ...remoteSettings } = s.remoteSettings;
          return {
            projects: s.projects.filter((p) => p.id !== id),
            dirtyIds: s.dirtyIds.filter((d) => d !== id),
            ...(owns
              ? { pendingDeletedIds: addUnique(s.pendingDeletedIds, id) }
              : { pendingLeaveIds: addUnique(s.pendingLeaveIds, id) }),
            remoteSettings,
          };
        });
      },

      upsertFromRemote: (project, settings) =>
        set((s) => {
          const index = s.projects.findIndex((p) => p.id === project.id);
          const projects = [...s.projects];
          // A push echo carries no role; keep the one the last pull gave.
          const role = project.role ?? (index === -1 ? undefined : s.projects[index].role);
          const next = role ? { ...project, role } : project;
          if (index === -1) projects.push(next);
          else projects[index] = next;
          return {
            projects,
            remoteSettings: { ...s.remoteSettings, [project.id]: settings },
          };
        }),

      removeFromRemote: (id) => {
        useTasksStore.getState().clearProjectFromTasks(id);
        set((s) => {
          const { [id]: _dropped, ...remoteSettings } = s.remoteSettings;
          return {
            projects: s.projects.filter((p) => p.id !== id),
            dirtyIds: s.dirtyIds.filter((d) => d !== id),
            remoteSettings,
          };
        });
      },

      clearDirty: (ids) =>
        set((s) => ({ dirtyIds: s.dirtyIds.filter((id) => !ids.includes(id)) })),
      clearPendingDeletedIds: (ids) =>
        set((s) => ({
          pendingDeletedIds: s.pendingDeletedIds.filter((id) => !ids.includes(id)),
        })),
      clearPendingLeaveIds: (ids) =>
        set((s) => ({
          pendingLeaveIds: s.pendingLeaveIds.filter((id) => !ids.includes(id)),
        })),
      setSyncedUserId: (userId) => set({ syncedUserId: userId }),
      resetForAccount: (userId) =>
        set({
          projects: [],
          dirtyIds: [],
          pendingDeletedIds: [],
          pendingLeaveIds: [],
          remoteSettings: {},
          syncedUserId: userId,
        }),
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({
        projects: s.projects,
        dirtyIds: s.dirtyIds,
        pendingDeletedIds: s.pendingDeletedIds,
        pendingLeaveIds: s.pendingLeaveIds,
        remoteSettings: s.remoteSettings,
        syncedUserId: s.syncedUserId,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Record<keyof ProjectsState, unknown>>;
        const base = current as ProjectsState;
        const strings = (v: unknown) =>
          Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
        return {
          ...base,
          projects: Array.isArray(p.projects)
            ? p.projects
                .map((raw) => reviveProject(raw as Record<string, unknown>))
                .filter((x): x is Project => Boolean(x))
            : base.projects,
          dirtyIds: strings(p.dirtyIds),
          pendingDeletedIds: strings(p.pendingDeletedIds),
          pendingLeaveIds: strings(p.pendingLeaveIds),
          remoteSettings:
            p.remoteSettings && typeof p.remoteSettings === "object"
              ? (p.remoteSettings as ProjectsState["remoteSettings"])
              : {},
          syncedUserId: typeof p.syncedUserId === "string" ? p.syncedUserId : null,
        };
      },
    },
  ),
);

// Keep other windows (task pop-outs, quick add) in step, like tasksStore.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) void useProjectsStore.persist.rehydrate();
  });
}
