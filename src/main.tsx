import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./app/App";
import ContextMenuProvider from "./app/providers/ContextMenuProvider";
import PopupProvider from "./app/providers/PopupProvider";
import { DayTransitionProvider } from "./app/providers/DayTransitionProvider";
import { ProfileProvider } from "./app/providers/ProfileProvider";
import { RightPanelProvider } from "./app/providers/RightPanelProvider";
import GuideProvider from "./app/providers/GlobalHelpProvider";
import { MotionPreferenceProvider } from "./app/providers/MotionPreferenceProvider";
import { applyTheme, readPersistedThemePreference } from "./features/themes/appTheme";
import { applyColorTheme, readPersistedColorTheme } from "./features/themes/colorThemes";
import { installTaskUndo, installUndoShortcuts } from "./features/undo/undoStore";
import { startIntegrationsConfig } from "./features/integrations/integrationsConfigStore";
import { migrateLegacySpotifyClientId } from "./features/integrations/spotify/spotifyStore";

// Before anything renders, so every component picks up the recording task
// actions.
installTaskUndo();
installUndoShortcuts();
// API keys come from integrations.json on this machine, never the build.
void startIntegrationsConfig().then(migrateLegacySpotifyClientId);

// Before first paint, so the app never flashes light on a dark-mode launch.
// The color theme must be applied here too: App.css holds no token values.
applyTheme(readPersistedThemePreference());
const persistedColorTheme = readPersistedColorTheme();
applyColorTheme(persistedColorTheme.id, persistedColorTheme.customThemes);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <HashRouter>
      <MotionPreferenceProvider>
        <GuideProvider>
          <ContextMenuProvider>
            <PopupProvider>
              <DayTransitionProvider>
                <ProfileProvider>
                  <RightPanelProvider>
                    <App />
                  </RightPanelProvider>
                </ProfileProvider>
              </DayTransitionProvider>
            </PopupProvider>
          </ContextMenuProvider>
        </GuideProvider>
      </MotionPreferenceProvider>
    </HashRouter>
  </React.StrictMode>,
);
