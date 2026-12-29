import { useRef, useState } from "react";
import { DateTime } from "luxon";
import { IoCheckmark, IoClose, IoImageOutline, IoTrashOutline } from "react-icons/io5";
import { useProjectsStore } from "@/features/projects/projectsStore";
import { PROJECT_COLORS, suggestProjectColor } from "@/features/projects/projects";
import { prepareHeaderImage } from "@/features/projects/projectHeaderImage";
import type { Project } from "@/types";
import { IconPicker } from "@/ui/input/icon-picker";
import { ProjectBanner } from "./ProjectBanner";
import { ProjectIcon } from "./ProjectIcon";

type Props = {
  /** Edit this project; omit to create a new one. */
  project?: Project;
  onClose: () => void;
  /** Called with the new project's id after a create. */
  onCreated?: (id: string) => void;
};

const labelClass = "text-[11px] font-semibold uppercase tracking-wider text-muted";

/** Create / edit form for a project, rendered inside the app popup. */
export function ProjectFormPopup({ project, onClose, onCreated }: Props) {
  const isEdit = Boolean(project);
  const [name, setName] = useState(project?.name ?? "");
  const [color, setColor] = useState(
    () => project?.color ?? suggestProjectColor(useProjectsStore.getState().projects),
  );
  const [icon, setIcon] = useState(project?.icon ?? "");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [deadline, setDeadline] = useState(
    project?.deadline ? (DateTime.fromJSDate(project.deadline).toISODate() ?? "") : "",
  );
  const [headerImage, setHeaderImage] = useState<string | undefined>(project?.headerImage);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const onPickImage = async (file: File | undefined) => {
    if (!file) return;
    setImageError(null);
    setImageBusy(true);
    try {
      setHeaderImage(await prepareHeaderImage(file));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Couldn't use that image.");
    } finally {
      setImageBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const fields = {
      color,
      icon: icon || undefined,
      headerImage,
      deadline: deadline ? DateTime.fromISO(deadline).endOf("day").toJSDate() : undefined,
    };
    const store = useProjectsStore.getState();
    if (project) {
      store.updateProject(project.id, { name: trimmed, ...fields });
      onClose();
      return;
    }
    const id = store.createProject(trimmed, fields);
    onClose();
    if (id) onCreated?.(id);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      // The popup is draggable; keep drags inside the form from moving it.
      onPointerDownCapture={(e) => e.stopPropagation()}
      className="flex flex-col"
    >
      <ProjectBanner image={headerImage} color={color} className="aspect-[5/2] w-full">
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/45 to-transparent" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition-colors hover:bg-black/55"
        >
          <IoClose className="h-4 w-4" />
        </button>
        <div className="absolute bottom-3 left-3 flex gap-2">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={imageBusy}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-black/60 disabled:opacity-60"
          >
            <IoImageOutline className="h-3.5 w-3.5" aria-hidden />
            {imageBusy ? "Processing…" : headerImage ? "Change cover" : "Add cover"}
          </button>
          {headerImage ? (
            <button
              type="button"
              onClick={() => setHeaderImage(undefined)}
              aria-label="Remove cover"
              title="Remove cover"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition-colors hover:bg-black/60"
            >
              <IoTrashOutline className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void onPickImage(e.target.files?.[0])}
        />
      </ProjectBanner>

      <div className="flex flex-col gap-5 p-5 sm:p-6">
        {imageError ? (
          <p className="-mt-2 text-xs text-rose-600 dark:text-rose-400" role="alert">
            {imageError}
          </p>
        ) : null}

        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>{isEdit ? "Project" : "New project"}</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Stats final, Capstone, Move apartments…"
            className="rounded-xl bg-transparent font-display text-2xl font-bold tracking-tight text-ink outline-none placeholder:text-faint"
          />
        </label>

        <div className="flex flex-col gap-2">
          <span className={labelClass}>Color</span>
          <div className="flex flex-wrap gap-2">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={c === color}
                onClick={() => setColor(c)}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 ${
                  c === color ? "ring-2 ring-ink/60 ring-offset-2 ring-offset-surface" : ""
                }`}
                style={{ backgroundColor: c }}
              >
                {c === color ? <IoCheckmark className="h-3.5 w-3.5 text-white" /> : null}
              </button>
            ))}
          </div>
        </div>

        <div
          className="flex flex-col gap-2"
          onKeyDown={(e) => {
            // Enter in the icon search shouldn't submit the project.
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
            }
          }}
        >
          <span className={labelClass}>Icon</span>
          <button
            type="button"
            onClick={() => setIconPickerOpen((v) => !v)}
            aria-expanded={iconPickerOpen}
            className="inline-flex w-fit items-center gap-2.5 rounded-xl border border-line/80 bg-surface/80 py-1.5 pl-1.5 pr-3 text-sm font-medium text-ink transition-colors hover:bg-sunken"
          >
            <ProjectIcon project={{ icon, color, courseId: project?.courseId }} />
            {iconPickerOpen ? "Done" : icon ? "Change icon" : "Choose icon"}
          </button>
          {iconPickerOpen ? (
            <IconPicker value={icon} onChange={setIcon} onClear={() => setIcon("")} />
          ) : null}
        </div>

        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Deadline</span>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="rounded-xl border border-line/80 bg-surface/80 px-3 py-2 text-sm text-ink outline-none ring-accent/40 focus:ring-2"
            />
            {deadline ? (
              <button
                type="button"
                onClick={() => setDeadline("")}
                className="text-xs font-semibold text-muted hover:text-ink"
              >
                Clear
              </button>
            ) : (
              <span className="text-xs text-faint">Optional</span>
            )}
          </div>
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim() || imageBusy}
            className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-canvas transition-opacity disabled:opacity-40"
          >
            {isEdit ? "Save" : "Create project"}
          </button>
        </div>
      </div>
    </form>
  );
}
