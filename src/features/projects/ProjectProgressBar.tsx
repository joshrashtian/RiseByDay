import type { ProjectProgress } from "@/features/projects/projects";

export function ProjectProgressBar({
  progress,
  color,
}: {
  progress: ProjectProgress;
  color: string;
}) {
  const pct = progress.total === 0 ? 0 : (progress.done / progress.total) * 100;
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-500/15"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.done}
      aria-label={`${progress.done} of ${progress.total} tasks done`}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%`, backgroundColor: color }}
      />
    </div>
  );
}
