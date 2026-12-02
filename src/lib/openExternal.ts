import { openUrl } from "@tauri-apps/plugin-opener";
import { isTauri } from "./tauriEnv";

/** The webview won't navigate away for an external link; hand it to the OS browser. */
export function openExternal(url: string) {
  if (isTauri()) void openUrl(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
