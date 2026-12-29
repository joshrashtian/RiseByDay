// The user's integration keys, from `<app config dir>/integrations.json`
// (see src-tauri/src/integrations_config.rs).
//
// Keys are never baked into the build and never synced: each user brings
// their own, and they stay in that file on their machine. The file can be
// edited in Settings or in any text editor; it's re-read whenever the window
// regains focus, so hand edits apply without a restart.
//
// Outside the desktop app (`bun run dev` in a browser) there is no file, so
// the same JSON is kept in localStorage instead.

import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { isTauri } from "@/lib/tauriEnv";

export type IntegrationsConfig = {
  version?: number;
  hevy?: { apiKey?: string };
  spotify?: { clientId?: string };
  /** Anything else the user added is kept as-is. */
  [key: string]: unknown;
};

const BROWSER_STORAGE_KEY = "risebyday-integrations-config";

const DEFAULT_CONFIG: IntegrationsConfig = {
  version: 1,
  hevy: { apiKey: "" },
  spotify: { clientId: "" },
};

type ConfigFile = { path: string; text: string };

type IntegrationsConfigState = {
  loaded: boolean;
  /** Where the file lives, for display. Null outside the desktop app. */
  path: string | null;
  /** The file's text exactly as saved. */
  text: string;
  /** Last successfully parsed config. Kept when the file has a typo, so a bad
   * hand-edit doesn't switch every integration off. */
  config: IntegrationsConfig;
  /** Set when the file on disk isn't valid JSON. */
  parseError: string | null;
  load: () => Promise<void>;
  /** Saves raw JSON (the editor). Throws with a readable message if invalid. */
  saveText: (text: string) => Promise<void>;
  /** Sets one value and saves, keeping everything else in the file. */
  setValue: (section: "hevy" | "spotify", key: string, value: string) => Promise<void>;
  revealFile: () => Promise<void>;
};

function parse(text: string): IntegrationsConfig {
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("integrations.json must be a JSON object.");
  }
  return value as IntegrationsConfig;
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

async function readFile(): Promise<ConfigFile> {
  if (isTauri()) return invoke<ConfigFile>("read_integrations_config");
  const text =
    localStorage.getItem(BROWSER_STORAGE_KEY) ?? JSON.stringify(DEFAULT_CONFIG, null, 2);
  return { path: "", text };
}

async function writeFile(text: string): Promise<void> {
  if (isTauri()) {
    await invoke("write_integrations_config", { text });
    return;
  }
  localStorage.setItem(BROWSER_STORAGE_KEY, text);
}

export const useIntegrationsConfigStore = create<IntegrationsConfigState>()(
  (set, get) => ({
    loaded: false,
    path: null,
    text: "",
    config: {},
    parseError: null,

    load: async () => {
      try {
        const file = await readFile();
        try {
          const config = parse(file.text);
          set({
            loaded: true,
            path: file.path || null,
            text: file.text,
            config,
            parseError: null,
          });
        } catch (err) {
          set({
            loaded: true,
            path: file.path || null,
            text: file.text,
            parseError: errorMessage(err, "Invalid JSON"),
          });
        }
      } catch (err) {
        console.error("Could not read integrations.json", err);
        set({ loaded: true, parseError: errorMessage(err, "Could not read the file.") });
      }
    },

    saveText: async (text) => {
      const config = parse(text);
      try {
        await writeFile(text);
      } catch (err) {
        throw new Error(errorMessage(err, "Could not save integrations.json."));
      }
      set({ text, config, parseError: null });
    },

    setValue: async (section, key, value) => {
      // Start from the file as it is now, so a hand-edit made since the last
      // load isn't overwritten.
      await get().load();
      const { config, parseError } = get();
      if (parseError) {
        throw new Error(
          "integrations.json has a JSON error. Fix it in the editor below first.",
        );
      }
      const current = (config[section] as Record<string, unknown> | undefined) ?? {};
      const next = { ...config, [section]: { ...current, [key]: value.trim() } };
      await get().saveText(JSON.stringify(next, null, 2));
    },

    revealFile: async () => {
      if (!isTauri()) return;
      await invoke("reveal_integrations_config");
    },
  }),
);

// ── Selectors ─────────────────────────────────────────────────────────────

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function selectHevyApiKey(s: IntegrationsConfigState): string | undefined {
  return nonEmpty(s.config.hevy?.apiKey);
}

export function selectSpotifyClientId(s: IntegrationsConfigState): string | undefined {
  return nonEmpty(s.config.spotify?.clientId);
}

export function getHevyApiKey(): string | undefined {
  return selectHevyApiKey(useIntegrationsConfigStore.getState());
}

export function getSpotifyClientId(): string | undefined {
  return selectSpotifyClientId(useIntegrationsConfigStore.getState());
}

// ── Startup ───────────────────────────────────────────────────────────────

let started = false;

/** Loads the file and keeps it fresh: re-read on focus picks up edits made
 * in another editor or another window. */
export function startIntegrationsConfig(): Promise<void> {
  if (started) return Promise.resolve();
  started = true;
  window.addEventListener("focus", () => {
    void useIntegrationsConfigStore.getState().load();
  });
  return useIntegrationsConfigStore.getState().load();
}
