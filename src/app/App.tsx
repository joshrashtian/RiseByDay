import "./App.css";
import { useEffect, useState } from "react";
import {
  Navigate,
  Routes,
  Route,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { motion } from "motion/react";
import { IoClose } from "react-icons/io5";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@/lib/tauriEnv";
import SignInScreen from "@/features/auth/SignInScreen";
import WelcomeScreen from "@/features/welcome/WelcomeScreen";
import { isWelcomeWindow } from "@/features/welcome/welcome";
import CognitionWindowScreen from "@/features/cognition/CognitionWindowScreen";
import TaskWindowScreen from "@/features/tasks/TaskWindowScreen";
import { TASK_WINDOW_PREFIX } from "@/features/tasks/lib/taskWindow";
import { AnimatedPage } from "./shell/AnimatedPage";
import SideBar from "./shell/sidebar/sidebar";
import { RightPanel } from "./shell/right-panel/RightPanel";
import { HomeScreen } from "@/features/home/HomeScreen";
import { SettingsScreen } from "@/features/settings/SettingsScreen";
import type { SettingsSection } from "@/features/settings/sections/sections";
import { OPEN_SETTINGS_EVENT, type OpenSettingsDetail } from "@/features/settings/openSettings";
import TasksScreen from "@/features/tasks/TasksScreen";
import CalendarScreen from "@/features/calendar/CalendarScreen";
import SpotifyScreen from "@/features/integrations/spotify/SpotifyScreen";
import { SPOTIFY_ENABLED } from "@/lib/featureFlags";
import ToolkitScreen from "@/features/toolkit/ToolkitScreen";
import ToolkitWindowScreen from "@/features/toolkit/ToolkitWindowScreen";
import PomodoroScreen from "@/features/pomodoro/PomodoroScreen";
import CognitionBar from "@/features/cognition/CognitionBar";
import { TaskDragGhost } from "@/features/tasks/components/TaskDragGhost";
import { UndoToast } from "@/features/undo/UndoToast";
import { TopBreadcrumbBar } from "./shell/breadcrumbs/TopBreadcrumbBar";
import { PomodoroTicker } from "@/features/pomodoro/PomodoroTicker";
import { PomodoroLinkedTaskSync } from "@/features/pomodoro/PomodoroLinkedTaskSync";
import { TasksSyncEngine } from "@/cloud/sync/TasksSyncEngine";
import { useAppZoom } from "./hooks/useAppZoom";
import { useQuickTaskShortcutSync } from "@/features/tasks/hooks/useQuickTaskShortcutSync";
import { useSettingsStore } from "@/features/settings/settingsStore";
import { useAppTheme } from "@/features/themes/useAppTheme";
import { useUserThemesSync } from "@/features/themes/useUserThemesSync";
import { useUserSoundsSync } from "@/features/sounds/useUserSoundsSync";
import { useMenuNavigation } from "./hooks/useMenuNavigation";
import { useCreateTaskAction } from "@/features/tasks/hooks/useCreateTaskAction";
import { useGoogleCalendarSync } from "@/features/integrations/google/useGoogleCalendarSync";
import { useCanvasFeedSync } from "@/features/integrations/canvas/useCanvasFeedSync";
import { useTaskNotifications } from "@/features/tasks/hooks/useTaskNotifications";
import { useRightPanel } from "./providers/RightPanelProvider";
import SocialScreen from "@/features/social/SocialScreen";
import ProfileScreen from "@/features/social/ProfileScreen";
import SearchScreen from "@/features/social/SearchScreen";
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

const isSignInWindow = isTauri() && getCurrentWindow().label === "sign-in";
const isCognitionWindow =
  isTauri() && getCurrentWindow().label === "cognition";
// Pop-out task windows. Outside Tauri (plain `bun run dev` in a browser) the
// hash route alone opens the same screen, so it can be checked without the shell.
const isTaskWindow = isTauri()
  ? getCurrentWindow().label.startsWith(TASK_WINDOW_PREFIX)
  : window.location.hash.startsWith("#/task/");
// Lets App.css drop the opaque page background so the window can be see-through.
if (isCognitionWindow) document.documentElement.dataset.window = "cognition";

export default function App() {
  if (isWelcomeWindow) return <WelcomeScreen />;
  if (isSignInWindow) return <SignInScreen />;
  if (isCognitionWindow) return <CognitionWindowScreen />;
  if (isTaskWindow) return <TaskWindowScreen />;

  const location = useLocation();
  const navigate = useNavigate();
  const { togglePanel } = useRightPanel();
  useMenuNavigation();
  useAppZoom();
  useQuickTaskShortcutSync();
  const homeScreenEnabled = useSettingsStore((s) => s.features.homeScreen);
  useAppTheme();
  useUserThemesSync();
  useUserSoundsSync();
  useCreateTaskAction();
  useGoogleCalendarSync();
  useCanvasFeedSync();
  useTaskNotifications();
  const [sidebarOffset, setSidebarOffset] = useState(220);
  const [rightPanelOffset, setRightPanelOffset] = useState(0);
  // Unlike the offset, this is non-zero in overlay mode too.
  const [rightPanelCover, setRightPanelCover] = useState(0);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsSection, setSettingsSection] = useState<
    SettingsSection | undefined
  >(undefined);

  useEffect(() => {
    const onOpenSettings = (event: Event) => {
      const detail = (event as CustomEvent<OpenSettingsDetail | null>).detail;
      setSettingsSection(detail?.section);
      setShowSettingsModal(true);
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpenSettings);
    return () =>
      window.removeEventListener(OPEN_SETTINGS_EVENT, onOpenSettings);
  }, []);

  useEffect(() => {
    if (location.pathname !== "/settings") return;
    setShowSettingsModal(true);
    navigate("/", { replace: true });
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (!import.meta.env.PROD) return; // skip in dev
    (async () => {
      try {
        const update = await check();
        if (update) {
          await update.downloadAndInstall();
          await relaunch();
        }
      } catch (e) {
        console.error('Update check failed', e);
      }
    })();
  }, []);

  useEffect(() => {
    if (!showSettingsModal) return;
    const onEscClose = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSettingsModal(false);
      }
    };

    window.addEventListener("keydown", onEscClose);
    return () => window.removeEventListener("keydown", onEscClose);
  }, [showSettingsModal]);

  return (
    <div id="app-zoom-root" className="h-full w-full overflow-hidden">
      <SideBar
        onWidthChange={setSidebarOffset}
        onOpenProfile={togglePanel}
        onOpenSettings={() => {
          setSettingsSection(undefined);
          setShowSettingsModal(true);
        }}
      />
      <RightPanel
        onWidthChange={setRightPanelOffset}
        onCoverWidthChange={setRightPanelCover}
      />
      <motion.div
        className="relative flex h-full min-h-0 flex-col overflow-hidden transition-[padding] duration-200"
        style={{ paddingLeft: sidebarOffset, paddingRight: rightPanelOffset }}
      >
        {/* Title-bar overlay: the native bar is hidden, so this strip keeps the window draggable */}
        <div
          data-tauri-drag-region
          className="absolute inset-x-0 top-0 z-30 h-7"
          aria-hidden
        />
        <TopBreadcrumbBar left={sidebarOffset} right={rightPanelOffset} />
        {/* With the sidebar away the traffic lights sit over this area, so the
            card drops below them instead of running up to the window edge. */}
        <div
          className={`flex h-full min-h-0 flex-col bg-sidebar px-2 pb-2 ${
            sidebarOffset > 0 ? "pl-0 pt-2" : "pt-7"
          }`}
        >
          <div className="window-card flex min-h-0 flex-1 flex-col">
            <Routes location={location} key={location.pathname}>
              <Route path="/auth/sign-in" element={<SignInScreen />} />
              {SPOTIFY_ENABLED && (
                <Route
                  path="/spotify"
                  element={
                    <AnimatedPage>
                      <SpotifyScreen />
                    </AnimatedPage>
                  }
                />
              )}
              <Route
                path="/"
                element={
                  homeScreenEnabled ? (
                    <AnimatedPage>
                      <HomeScreen />
                    </AnimatedPage>
                  ) : (
                    <Navigate to="/tasks" replace />
                  )
                }
              />
              <Route
                path="/tasks/*"
                element={
                  <AnimatedPage>
                    <TasksScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/calendar/*"
                element={
                  <AnimatedPage>
                    <CalendarScreen />
                  </AnimatedPage>
                }
              />
              {/* Blocks moved under the calendar; keep old links working. */}
              <Route
                path="/blocks"
                element={<Navigate to="/calendar/blocks" replace />}
              />
              <Route
                path="/pomodoro"
                element={
                  <AnimatedPage>
                    <PomodoroScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/toolkit"
                element={
                  <AnimatedPage>
                    <ToolkitScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/toolkit/:panelId"
                element={
                  <AnimatedPage>
                    <ToolkitWindowScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/social/home"
                element={
                  <AnimatedPage>
                    <SocialScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/social/search"
                element={
                  <AnimatedPage>
                    <SearchScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/social/profile"
                element={
                  <AnimatedPage>
                    <ProfileScreen />
                  </AnimatedPage>
                }
              />
              <Route
                path="/social/profile/:userId"
                element={
                  <AnimatedPage>
                    <ProfileScreen />
                  </AnimatedPage>
                }
              />
            </Routes>
          </div>
          {showSettingsModal ? (
            <div
              className="fixed inset-0 z-70 flex items-center justify-center bg-overlay p-4 backdrop-blur-sm"
              onClick={() => setShowSettingsModal(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Settings"
                className="relative flex h-[min(90vh,920px)] w-full max-w-295 overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface/90 text-muted transition-colors hover:bg-sunken hover:text-ink"
                  aria-label="Close settings"
                >
                  <IoClose className="h-5 w-5" />
                </button>
                <div className="h-full w-full overflow-y-auto">
                  <SettingsScreen modal initialSection={settingsSection} />
                </div>
              </div>
            </div>
          ) : null}
        </div>
        <CognitionBar
          left={sidebarOffset}
          right={rightPanelOffset}
          belowOverlay={rightPanelCover > 0 && rightPanelOffset === 0}
        />
        <PomodoroTicker />
        <PomodoroLinkedTaskSync />
        <TasksSyncEngine />
        <TaskDragGhost />
        <UndoToast />
      </motion.div>
    </div>
  );
}
