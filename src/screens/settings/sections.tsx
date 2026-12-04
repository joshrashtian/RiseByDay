import {
  IoCloudOutline,
  IoColorPaletteOutline,
  IoHomeOutline,
  IoPersonOutline,
  IoCalendarOutline,
  IoVolumeHighOutline,
  IoLayersOutline,
  IoGridOutline,
} from "react-icons/io5";
import spotifyIcon from "@/assets/spotifysvg.svg";
import { HevyLogo } from "@/components/foundations/logos/HevyLogo";
import { SPOTIFY_ENABLED } from "@/lib/featureFlags";
import { CanvasLmsIcon } from "@/ui/icons/CanvasLmsIcon";

export type SettingsSection =
  | "home"
  | "appearance"
  | "weather"
  | "categories"
  | "profile"
  | "integrations"
  | "connected-calendars"
  | "calendar"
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
