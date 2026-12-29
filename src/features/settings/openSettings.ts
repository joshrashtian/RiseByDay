import type { SettingsSection } from "@/features/settings/sections/sections";

/** Event App.tsx listens for to open the settings modal. */
export const OPEN_SETTINGS_EVENT = "rbd:open-settings";

export type OpenSettingsDetail = { section?: SettingsSection };

/** Opens the settings modal, optionally on a specific section. */
export function openSettings(section?: SettingsSection): void {
  window.dispatchEvent(
    new CustomEvent<OpenSettingsDetail>(OPEN_SETTINGS_EVENT, {
      detail: { section },
    }),
  );
}
