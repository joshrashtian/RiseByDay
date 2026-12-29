import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@/lib/tauriEnv";

/** Window label of the first-run welcome window (see src-tauri/src/welcome.rs). */
export const WELCOME_WINDOW_LABEL = "welcome";

/**
 * True in the welcome window. In a plain browser (`bun run dev`), the
 * `#/welcome` hash opens the same screen.
 */
export const isWelcomeWindow = isTauri()
  ? getCurrentWindow().label === WELCOME_WINDOW_LABEL
  : window.location.hash.startsWith("#/welcome");

/**
 * Where this install keeps its data. Device-level on purpose: it describes this
 * machine's storage, not the account, so it lives in localStorage, not synced
 * settings.
 *
 * TODO(beta): the sync engine should check this and do nothing in "local" mode.
 */
export type StorageMode = "cloud" | "local";

const STORAGE_MODE_KEY = "risebyday-storage-mode";

export function getStorageMode(): StorageMode | null {
  const value = localStorage.getItem(STORAGE_MODE_KEY);
  return value === "cloud" || value === "local" ? value : null;
}

export function setStorageMode(mode: StorageMode) {
  localStorage.setItem(STORAGE_MODE_KEY, mode);
}

/**
 * The welcome window ignores the saved Animations setting so the flow always
 * looks as designed — until the user picks one in the preferences step, after
 * which their choice is previewed live. Read by MotionPreferenceProvider.
 */
let motionChosenInWelcome = false;
export const hasChosenMotionInWelcome = () => motionChosenInWelcome;
export function markMotionChosenInWelcome() {
  motionChosenInWelcome = true;
}

/** Shows the main window and closes the welcome window. */
export async function finishWelcome() {
  if (!isTauri()) {
    // Browser dev (`bun run dev`): just go to the app.
    // App picks its window type once at load, so reload into the main app.
    window.location.hash = "#/";
    window.location.reload();
    return;
  }
  await invoke("finish_welcome");
}
