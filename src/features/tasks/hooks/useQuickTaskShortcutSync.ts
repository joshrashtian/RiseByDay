import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/tauriEnv";
import { useSettingsStore } from "@/features/settings/settingsStore";

/**
 * Applies the "quick task from anywhere" preference to the native global
 * shortcut. Rust registers Alt+R on launch; this turns it off again if the
 * user disabled it, and follows later toggles.
 */
export function useQuickTaskShortcutSync() {
  const enabled = useSettingsStore((s) => s.features.quickTaskShortcut);

  useEffect(() => {
    if (!isTauri()) return;
    invoke("set_quick_task_shortcut_enabled", { enabled }).catch((e) =>
      console.error("Failed to update quick task shortcut", e),
    );
  }, [enabled]);
}
