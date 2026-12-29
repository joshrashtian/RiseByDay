import { create } from "zustand";
import { persist } from "zustand/middleware";
import { migrateLocalStorageKey } from "@/lib/storageMigration";
import { endFocusSession, startFocusSession } from "@/features/pomodoro/pomodoroSessions";
import { useHomeFocusStore } from "@/features/home/homeFocusStore";
import {
  DEFAULT_POMODORO_STYLE,
  type PomodoroStyleId,
} from "@/features/pomodoro/PomodoroStyles";

const POMODORO_STORAGE_KEY = "risebyday-pomodoro";
migrateLocalStorageKey("daybyday-pomodoro", POMODORO_STORAGE_KEY);

export type PomodoroPhase = "focus" | "shortBreak" | "longBreak";

export type PomodoroHistory = {
    start_time: Date,
    end_time: Date,
    notes: string,
    
}[]

export const POMODORO_DURATIONS: Record<PomodoroPhase, number> = {
  focus: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
};

const LONG_BREAK_EVERY = 4;

function getDayKey(date = new Date()): string {
  return date.toDateString();
}

type PomodoroState = {
  phase: PomodoroPhase;
  secondsLeft: number;
  isRunning: boolean;
  completedFocusSessions: number;
  /** Calendar day (toDateString) the session count last belonged to */
  lastActiveDay: string;
  linkedTaskTitle?: string;
  /** Cloud id of the focus session in progress (see lib/pomodoroSessions) */
  activeSessionId?: string;
  /** Home focus-zone overlay */
  panelOpen: boolean;
  /** Floating dock expanded */
  dockExpanded: boolean;
  /** Visual style of the pomodoro screen */
  styleId: PomodoroStyleId;

  start: () => void;
  pause: () => void;
  reset: () => void;
  skipToNextPhase: () => void;
  tick: () => void;
  checkDayReset: () => void;
  setLinkedTaskTitle: (title?: string) => void;
  setPanelOpen: (open: boolean) => void;
  togglePanelOpen: () => void;
  setDockExpanded: (expanded: boolean) => void;
  toggleDockExpanded: () => void;
  setStyleId: (id: PomodoroStyleId) => void;
};

function nextPhaseAfterFocus(
  completedFocusSessions: number,
): PomodoroPhase {
  const nextCount = completedFocusSessions + 1;
  return nextCount > 0 && nextCount % LONG_BREAK_EVERY === 0
    ? "longBreak"
    : "shortBreak";
}

/** Closes the in-progress focus session, if any. */
function endActiveSession() {
  const { activeSessionId } = usePomodoroStore.getState();
  if (!activeSessionId) return;
  endFocusSession(activeSessionId);
  usePomodoroStore.setState({ activeSessionId: undefined });
}

export const usePomodoroStore = create<PomodoroState>()(
  persist(
    (set, get) => ({
      phase: "focus",
      secondsLeft: POMODORO_DURATIONS.focus,
      isRunning: false,
      completedFocusSessions: 0,
      lastActiveDay: getDayKey(),
      linkedTaskTitle: undefined,
      activeSessionId: undefined,
      panelOpen: false,
      dockExpanded: false,
      styleId: DEFAULT_POMODORO_STYLE,

      checkDayReset: () => {
        const { lastActiveDay } = get();
        const today = getDayKey();
        if (lastActiveDay === today) return;
        set({ completedFocusSessions: 0, lastActiveDay: today });
      },

      start: () => {
        get().checkDayReset();
        const { phase, activeSessionId } = get();
        if (phase === "focus" && !activeSessionId) {
          const focusedTaskId = useHomeFocusStore.getState().focusedTaskId;
          set({ activeSessionId: startFocusSession(focusedTaskId) });
        }
        set({ isRunning: true });
      },
      pause: () => set({ isRunning: false }),

      reset: () => {
        const { phase } = get();
        endActiveSession();
        set({
          isRunning: false,
          secondsLeft: POMODORO_DURATIONS[phase],
        });
      },

      skipToNextPhase: () => {
        const { phase, completedFocusSessions } = get();
        if (phase === "focus") {
          endActiveSession();
          const nextCount = completedFocusSessions + 1;
          const nextPhase = nextPhaseAfterFocus(completedFocusSessions);
          set({
            isRunning: false,
            completedFocusSessions: nextCount,
            phase: nextPhase,
            secondsLeft: POMODORO_DURATIONS[nextPhase],
          });
          return;
        }
        set({
          isRunning: false,
          phase: "focus",
          secondsLeft: POMODORO_DURATIONS.focus,
        });
      },

      tick: () => {
        get().checkDayReset();
        const { isRunning, secondsLeft, phase, completedFocusSessions } = get();
        if (!isRunning) return;

        if (secondsLeft > 1) {
          set({ secondsLeft: secondsLeft - 1 });
          return;
        }

        if (phase === "focus") {
          endActiveSession();
          const nextCount = completedFocusSessions + 1;
          const nextPhase = nextPhaseAfterFocus(completedFocusSessions);
          set({
            isRunning: false,
            completedFocusSessions: nextCount,
            phase: nextPhase,
            secondsLeft: POMODORO_DURATIONS[nextPhase],
          });
          return;
        }

        set({
          isRunning: false,
          phase: "focus",
          secondsLeft: POMODORO_DURATIONS.focus,
        });
      },

      setLinkedTaskTitle: (title) => set({ linkedTaskTitle: title }),
      setPanelOpen: (open) => set({ panelOpen: open }),
      togglePanelOpen: () => set((s) => ({ panelOpen: !s.panelOpen })),
      setDockExpanded: (expanded) => set({ dockExpanded: expanded }),
      toggleDockExpanded: () =>
        set((s) => ({ dockExpanded: !s.dockExpanded })),
      setStyleId: (id) => set({ styleId: id }),
    }),
    {
      name: POMODORO_STORAGE_KEY,
      partialize: (state) => ({
        phase: state.phase,
        secondsLeft: state.secondsLeft,
        isRunning: state.isRunning,
        completedFocusSessions: state.completedFocusSessions,
        lastActiveDay: state.lastActiveDay,
        linkedTaskTitle: state.linkedTaskTitle,
        activeSessionId: state.activeSessionId,
        styleId: state.styleId,
      }),
    },
  ),
);

export function formatPomodoroTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
