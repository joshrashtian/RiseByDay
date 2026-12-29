import { useEffect } from "react";
import { applyAppZoomToDocument } from "@/lib/appZoom";
import { useSettingsStore } from "@/features/settings/settingsStore";

export function useAppZoom() {
  const zoomLevel = useSettingsStore((s) => s.zoomLevel);

  useEffect(() => {
    applyAppZoomToDocument(zoomLevel);
  }, [zoomLevel]);
}
