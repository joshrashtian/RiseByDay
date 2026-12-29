import { useEffect } from "react";
import {
  CANVAS_FATAL_ERRORS,
  useCalendarIntegrationsStore,
} from "@/features/integrations/calendarIntegrationsStore";
import { syncCourseProjects } from "@/features/integrations/canvas/courseProjects";

/**
 * Keeps `canvas-ics` tasks in step with the Canvas calendar feed. Enabled
 * exactly when a feed link is saved — there's no separate on/off flag.
 *
 * - On launch: syncs if the last attempt was over `STARTUP_MIN_GAP_MS` ago, so
 *   quitting and reopening the app doesn't re-download each time.
 * - While running: checks hourly and syncs once `REFRESH_INTERVAL_MS` has
 *   passed. An hourly check (rather than one 5-hour timer) survives the Mac
 *   sleeping through the deadline.
 * - Pacing uses the last *attempt*, so failures also wait for the next window.
 * - A fatal error (revoked or invalid link) stops automatic syncs until a new
 *   link is saved; "Refresh now" in settings still works.
 */
export const CANVAS_REFRESH_INTERVAL_MS = 5 * 60 * 60_000;
const STARTUP_MIN_GAP_MS = 30 * 60_000;
const CHECK_INTERVAL_MS = 60 * 60_000;

export function useCanvasFeedSync(): void {
  const feedUrl = useCalendarIntegrationsStore((s) => s.canvasFeedUrl);
  const courseProjects = useCalendarIntegrationsStore((s) => s.canvasCourseProjects);

  // Files already-imported assignments on launch, without waiting for the
  // next feed download (which may be hours away).
  useEffect(() => {
    if (courseProjects) syncCourseProjects();
  }, [courseProjects]);

  useEffect(() => {
    if (!feedUrl) return;

    const maybeSync = (minGapMs: number) => {
      const { canvasLastAttemptAt, canvasError, syncCanvasFeed } =
        useCalendarIntegrationsStore.getState();
      if (canvasError && CANVAS_FATAL_ERRORS.has(canvasError.kind)) return;
      const last = canvasLastAttemptAt ? Date.parse(canvasLastAttemptAt) : 0;
      if (Date.now() - last < minGapMs) return;
      void syncCanvasFeed();
    };

    // Runs on launch and whenever a new link is saved (which clears
    // `canvasLastAttemptAt`, so the first sync happens immediately).
    maybeSync(STARTUP_MIN_GAP_MS);
    const timer = window.setInterval(
      () => maybeSync(CANVAS_REFRESH_INTERVAL_MS),
      CHECK_INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, [feedUrl]);
}
