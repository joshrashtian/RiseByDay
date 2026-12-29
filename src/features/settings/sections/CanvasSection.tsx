import { useEffect, useId, useState, type FormEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DateTime } from "luxon";
import { checkCanvasFeedUrl } from "@/features/integrations/canvas/feedUrl";
import { useCalendarIntegrationsStore } from "@/features/integrations/calendarIntegrationsStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import Button from "@/ui/Button";
import { CanvasLmsIcon } from "@/features/integrations/canvas/CanvasLmsIcon";
import Container from "@/features/settings/components/Container";
import SettingsHeader from "@/features/settings/components/Header";

/** "Refresh now" waits this long after any attempt, manual or automatic. */
const MANUAL_REFRESH_COOLDOWN_MS = 60_000;

const DOCS_URL = "https://docs.risebyday.com";

const CanvasSettings = () => {
  const inputId = useId();
  const errorId = useId();
  const feedUrl = useCalendarIntegrationsStore((s) => s.canvasFeedUrl);
  const setFeedUrl = useCalendarIntegrationsStore((s) => s.setCanvasFeedUrl);
  const syncCanvasFeed = useCalendarIntegrationsStore((s) => s.syncCanvasFeed);
  const isSyncing = useCalendarIntegrationsStore((s) => s.isSyncingCanvas);
  const lastAttemptAt = useCalendarIntegrationsStore((s) => s.canvasLastAttemptAt);
  const lastSyncedAt = useCalendarIntegrationsStore((s) => s.canvasLastSyncedAt);
  const syncError = useCalendarIntegrationsStore((s) => s.canvasError);
  const canvasTaskCount = useTasksStore(
    (s) => s.tasks.filter((t) => t.kind === "canvas-ics").length,
  );
  const removeAllCanvasTasks = useTasksStore((s) => s.removeAllCanvasTasks);
  const courseProjects = useCalendarIntegrationsStore((s) => s.canvasCourseProjects);
  const setCourseProjects = useCalendarIntegrationsStore(
    (s) => s.setCanvasCourseProjects,
  );
  const courseToggleId = useId();
  const now = useNow(10_000);

  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const savedHost = feedUrl ? safeHost(feedUrl) : null;
  const cooldownLeftMs = lastAttemptAt
    ? MANUAL_REFRESH_COOLDOWN_MS - (now - Date.parse(lastAttemptAt))
    : 0;
  const canRefresh = !isSyncing && cooldownLeftMs <= 0;
  const statusLine = isSyncing
    ? "Syncing…"
    : lastSyncedAt
      ? `Synced ${DateTime.fromISO(lastSyncedAt).toRelative() ?? "just now"} · ${canvasTaskCount} ${canvasTaskCount === 1 ? "item" : "items"}`
      : syncError
        ? "Not synced yet"
        : "Waiting for first sync…";

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = checkCanvasFeedUrl(draft);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setFeedUrl(result.url);
    setDraft("");
    setError(null);
  }

  return (
    <div>
      <SettingsHeader>
        <SettingsHeader.Title>Canvas Calendar</SettingsHeader.Title>
      </SettingsHeader>

      <Container>
        <Container.Header
          heading="Calendar Feed"
          icon={<CanvasLmsIcon color="#D64027" />}
        />

        <Container.Body className="space-y-4 px-4 py-4">
          <p className="text-sm text-muted">
            In Canvas, open{" "}
            <strong className="font-semibold text-ink">Calendar</strong> and
            click{" "}
            <strong className="font-semibold text-ink">Calendar Feed</strong> at
            the bottom right, then paste the link here. Don't know where to
            look?{" "}
            <button
              type="button"
              onClick={() => void openUrl(DOCS_URL)}
              className="font-medium text-ink underline underline-offset-2 hover:text-accent"
            >
              Check the docs
            </button>
            .
          </p>

          {feedUrl ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    Connected{" "}
                    <span className="font-mono text-xs font-normal text-muted">
                      {savedHost}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted" aria-live="polite">
                    {statusLine}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    styling="bordered"
                    disabled={!canRefresh}
                    onClick={() => void syncCanvasFeed()}
                    title={
                      canRefresh || isSyncing
                        ? undefined
                        : `Try again in ${Math.min(60, Math.ceil(cooldownLeftMs / 1000))}s`
                    }
                    className="px-3 py-1.5 text-xs font-semibold"
                  >
                    {isSyncing ? "Syncing…" : "Refresh now"}
                  </Button>
                  <Button
                    type="button"
                    styling="bordered"
                    onClick={() => setFeedUrl(undefined)}
                    className="px-3 py-1.5 text-xs font-semibold"
                  >
                    Remove link
                  </Button>
                </div>
              </div>
              {syncError ? (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {syncError.message}
                </p>
              ) : null}
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-2">
              <div className="flex items-center gap-2">
                <label htmlFor={inputId} className="sr-only">
                  Canvas calendar feed link
                </label>
                <input
                  id={inputId}
                  type="text"
                  inputMode="url"
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="https://school.instructure.com/feeds/calendars/user_….ics"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none ring-accent/40 focus:ring-2"
                />
                <Button
                  type="submit"
                  styling="bordered"
                  className="shrink-0 px-3 py-1.5 text-xs font-semibold"
                >
                  Save
                </Button>
              </div>
              {error ? (
                <p id={errorId} className="text-xs text-red-600 dark:text-red-400">
                  {error}
                </p>
              ) : null}
            </form>
          )}

          {canvasTaskCount > 0 ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted">
                {canvasTaskCount} Canvas {canvasTaskCount === 1 ? "item" : "items"} in
                your tasks.{" "}
                {feedUrl ? "" : "Removing the link keeps them; they just stop updating."}
              </p>
              <Button
                type="button"
                styling="bordered"
                onClick={() => removeAllCanvasTasks()}
                className="shrink-0 px-3 py-1.5 text-xs font-semibold"
              >
                Remove Canvas tasks
              </Button>
            </div>
          ) : null}

          <div className="flex items-start justify-between gap-4 rounded-lg border border-line bg-surface px-3 py-3">
            <div className="min-w-0">
              <p id={courseToggleId} className="text-sm font-medium text-ink">
                Course projects
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Group assignments into one project per course, with progress and
                a Courses section on the Projects page. Turning this off hides
                course projects; nothing is deleted.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={courseProjects}
              aria-labelledby={courseToggleId}
              onClick={() => setCourseProjects(!courseProjects)}
              className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                courseProjects ? "bg-accent" : "bg-line-strong"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  courseProjects ? "translate-x-4.5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          <p className="text-xs text-muted">
            Checks for changes when the app opens and every 5 hours. Due dates
            and titles follow Canvas; your checkmarks, notes and blocks stay.
          </p>

          <p className="text-xs text-muted">
            This link works like a password: anyone with it can see your Canvas
            calendar. It's stored only on this device and never synced.
          </p>
        </Container.Body>
      </Container>
    </div>
  );
};

/** Re-renders every `intervalMs` so relative times and the cooldown tick. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default CanvasSettings;
