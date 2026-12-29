import {
  IoCloudOutline,
  IoColorPaletteOutline,
  IoHomeOutline,
  IoPersonOutline,
  IoCalendarOutline,
  IoVolumeHighOutline,
  IoLayersOutline,
  IoGridOutline,
  IoFlashOutline,
} from "react-icons/io5";
import spotifyIcon from "@/assets/spotifysvg.svg";
import { HevyLogo } from "@/features/integrations/hevy/HevyLogo";
import { useMemo } from "react";
import { SPOTIFY_ENABLED } from "@/lib/featureFlags";
import { useSettingsStore } from "@/features/settings/settingsStore";
import { CanvasLmsIcon } from "@/features/integrations/canvas/CanvasLmsIcon";

export type SettingsSection =
  | "home"
  | "appearance"
  | "weather"
  | "categories"
  | "profile"
  | "integrations"
  | "connected-calendars"
  | "calendar"
  | "features"
  | "canvas"
  | "spotify"
  | "hevy"
  | "audio";

export const DEFAULT_SECTION: SettingsSection = "home";

export type SettingsGroup = "overview" | "personalize" | "account" | "integrations" | "general";

export const GROUPS: { id: SettingsGroup; label: string | null }[] = [
  { id: "overview", label: null },
  { id: "personalize", label: "Personalize" },
    { id: "general", label: "General"},
  { id: "account", label: "Account" },
  { id: "integrations", label: "Integrations" },

];

export interface SectionMeta {
  id: SettingsSection;
  label: string;
  description: string;
  icon: React.ReactNode;
  group: SettingsGroup;
  subgroup?: string;
}

export const LOCAL_INTEGRATIONS = "Local Integrations";

const ALL_SECTIONS: SectionMeta[] = [
  {
    id: "home",
    label: "Home",
    description: "Settings overview",
    icon: <IoHomeOutline />,
    group: "overview",
  },
  {
    id: "appearance",
    label: "Appearance",
    description: "Light, dark, or system",
    icon: <IoLayersOutline />,
    group: "personalize",
  },
  {
    id: "weather",
    label: "Weather",
    description: "Set your location for weather",
    icon: <IoCloudOutline />,
    group: "personalize",
  },
  {
    id: "categories",
    label: "Categories",
    description: "Create and manage task categories",
    icon: <IoColorPaletteOutline />,
    group: "personalize",
  },
  {
    id: "features",
    label: "Features",
    description: "Turn parts of the app on or off",
    icon: <IoFlashOutline />,
    group: "general",
  },
  {
    id: "calendar",
    label: "Calendar",
    description: "Settings for the Calendar Aspect of RiseByDay.",
    icon: <IoCalendarOutline />,
    group: "general",
  },
  {
    id: "profile",
    label: "Profile",
    description: "Your profile and Supabase sync",
    icon: <IoPersonOutline />,
    group: "account",
  },
  {
    id: "integrations",
    label: "All Integrations",
    description: "See what's connected and what needs attention",
    icon: <IoGridOutline />,
    group: "integrations",
  },
  {
    id: "connected-calendars",
    label: "Connected Calendars",
    description: "Manage connected calendar feeds",
    icon: <IoCalendarOutline />,
    group: "integrations",
  },
  {
    id: "canvas",
    label: "Canvas Calendar",
    description: "Fetch tasks and assignments automatically via Canvas Calendar",
    icon: <CanvasLmsIcon />,group: "integrations"
  },
  {
    id: "spotify",
    label: "Spotify",
    description: "Log listening history onto your calendar",
    icon: <img src={spotifyIcon} alt="" className="size-[1em]" aria-hidden />,
    group: "integrations",
    subgroup: LOCAL_INTEGRATIONS,
  },
  {
    id: "hevy",
    label: "Hevy",
    description: "Show your workouts on the calendar",
    icon: <HevyLogo />,
    group: "integrations",
    subgroup: LOCAL_INTEGRATIONS,
  },
  {
    id: "audio",
    label: "Audio",
    description: "Sounds and volume",
    icon: <IoVolumeHighOutline />,
    group: "personalize",
  },
];

export const SECTIONS = ALL_SECTIONS.filter(
  (s) => SPOTIFY_ENABLED || s.id !== "spotify",
);

export const GROUPED_SECTIONS = GROUPS.map((group) => ({
  ...group,
  sections: SECTIONS.filter((s) => s.group === group.id),
})).filter((g) => g.sections.length > 0);

export const NON_HOME_SECTIONS = SECTIONS.filter((s) => s.id !== "home");

export const getSectionMeta = (id: SettingsSection): SectionMeta | undefined =>
  SECTIONS.find((s) => s.id === id);

/** Sections whose feature is switched off in Settings → Features are hidden from the nav. */
export function useVisibleSections() {
  const weatherEnabled = useSettingsStore((s) => s.features.weather);
  return useMemo(() => {
    const sections = SECTIONS.filter(
      (s) => weatherEnabled || s.id !== "weather",
    );
    return {
      sections,
      grouped: GROUPS.map((group) => ({
        ...group,
        sections: sections.filter((s) => s.group === group.id),
      })).filter((g) => g.sections.length > 0),
      nonHome: sections.filter((s) => s.id !== "home"),
    };
  }, [weatherEnabled]);
}
