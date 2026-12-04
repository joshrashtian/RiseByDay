import { createHevyClient, HevyError, type Workout } from "hevy-javascript";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const STORAGE_KEY = "risebyday-hevy";
const HEVY_API_KEY = import.meta.env.VITE_HEVY_API as string | undefined;

/** The API caps pageSize at 10. */
const PAGE_SIZE = 10;
/** Hard stop so scrolling far back in time can't page through years of history. */
const MAX_PAGES_PER_SYNC = 12;
/** Re-fetching the newest page more often than this is wasted quota. */
const REFRESH_INTERVAL_MS = 5 * 60_000;
/** Bounds the persisted log, which lives in localStorage. */
const MAX_STORED_WORKOUTS = 500;

export const HEVY_ENABLED = Boolean(HEVY_API_KEY);

/** What the calendar needs from a Hevy workout: no per-set detail. */
export type HevyWorkoutSummary = {
  id: string;
  title: string;
  /** ISO 8601 */
  start: string;
  /** ISO 8601 */
  end: string;
  exercises: { title: string; sets: number }[];
};

function summarize(w: Workout): HevyWorkoutSummary | null {
  if (!w.id || !w.start_time) return null;
  return {
    id: w.id,
    title: w.title?.trim() || "Workout",
    start: w.start_time,
    end: w.end_time ?? w.start_time,
    exercises: (w.exercises ?? []).map((e) => ({
      title: e.title ?? "Exercise",
      sets: e.sets?.length ?? 0,
    })),
  };
}

const client = HEVY_API_KEY ? createHevyClient({ apiKey: HEVY_API_KEY }) : null;

type HevyState = {
  workouts: HevyWorkoutSummary[];
  /** Earliest start_time we have paged back to; older history isn't loaded. */
  coveredSince: string | null;
  lastSyncedAt: number | null;
  syncing: boolean;
  error: string | null;
  /** Loads every workout starting at or after `sinceIso`. */
  ensureCovered: (sinceIso: string) => Promise<void>;
};

export const useHevyStore = create<HevyState>()(
  persist(
    (set, get) => ({
      workouts: [],
      coveredSince: null,
      lastSyncedAt: null,
      syncing: false,
      error: null,

      ensureCovered: async (sinceIso) => {
        if (!client || get().syncing) return;
        const sinceMs = Date.parse(sinceIso);
        const { coveredSince, lastSyncedAt } = get();
        const fresh =
          lastSyncedAt !== null && Date.now() - lastSyncedAt < REFRESH_INTERVAL_MS;
        const covered = coveredSince !== null && Date.parse(coveredSince) <= sinceMs;
        if (fresh && covered) return;

        set({ syncing: true, error: null });
        try {
          const fetched = new Map<string, HevyWorkoutSummary>();
          let oldestSeenMs = Infinity;
          let exhausted = false;

          // Workouts come back newest first, so page until we pass `since`.
          for (let page = 1; page <= MAX_PAGES_PER_SYNC; page++) {
            const res = await client.getWorkouts(page, PAGE_SIZE);
            for (const w of res.workouts ?? []) {
              const s = summarize(w);
              if (!s) continue;
              fetched.set(s.id, s);
              oldestSeenMs = Math.min(oldestSeenMs, Date.parse(s.start));
            }
            if (page >= res.page_count || (res.workouts ?? []).length === 0) {
              exhausted = true;
              break;
            }
            if (oldestSeenMs < sinceMs) break;
          }

          // The fetched window is authoritative: anything stored inside it
          // that Hevy no longer returned was deleted there.
          const windowStartMs = exhausted ? -Infinity : oldestSeenMs;
          const kept = get().workouts.filter(
            (w) => Date.parse(w.start) < windowStartMs && !fetched.has(w.id),
          );
          const merged = [...fetched.values(), ...kept]
            .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))
            .slice(0, MAX_STORED_WORKOUTS);

          const prevCovered = get().coveredSince;
          const reached = exhausted
            ? new Date(0).toISOString()
            : new Date(oldestSeenMs).toISOString();
          set({
            workouts: merged,
            coveredSince:
              prevCovered && Date.parse(prevCovered) < Date.parse(reached)
                ? prevCovered
                : reached,
            lastSyncedAt: Date.now(),
            syncing: false,
          });
        } catch (err) {
          set({
            syncing: false,
            error:
              err instanceof HevyError ? `Hevy error ${err.status}` : String(err),
          });
        }
      },
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({
        workouts: s.workouts,
        coveredSince: s.coveredSince,
        lastSyncedAt: s.lastSyncedAt,
      }),
    },
  ),
);
