import { useEffect } from "react";
import { useAuthStore } from "@/features/auth/authStore";
import { useTasksStore } from "@/features/tasks/tasksStore";
import { useSettingsStore } from "@/features/settings/settingsStore";
import { syncNow } from "@/cloud/sync/tasksSync";
import { isApplyingRemoteConfigs } from "@/cloud/sync/namedConfigSync";

const SYNC_INTERVAL_MS = 30_000;

export function TasksSyncEngine() {
  const authStatus = useAuthStore((s) => s.status);

  useEffect(() => {
    if (authStatus !== "signedIn") return;

    void syncNow();
    const interval = setInterval(() => void syncNow(), SYNC_INTERVAL_MS);
    const onFocus = () => void syncNow();
    const onOnline = () => void syncNow();

    const unsubscribe = useTasksStore.subscribe((state, prev) => {
      if (state.pendingCreateIds.length > prev.pendingCreateIds.length) {
        void syncNow();
      }
    });

    const unsubscribeConfigs = useSettingsStore.subscribe((state, prev) => {
      if (
        (state.categoryConfigs !== prev.categoryConfigs ||
          state.blockConfigs !== prev.blockConfigs) &&
        !isApplyingRemoteConfigs()
      ) {
        void syncNow();
      }
    });

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(interval);
      unsubscribe();
      unsubscribeConfigs();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [authStatus]);

  return null;
}
