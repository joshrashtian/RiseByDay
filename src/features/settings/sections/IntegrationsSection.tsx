import { DateTime } from "luxon";
import { IoChevronForward } from "react-icons/io5";
import { FcGoogle } from "react-icons/fc";
import { twMerge } from "tailwind-merge";
import spotifyIcon from "@/assets/spotifysvg.svg";
import { HevyLogo } from "@/features/integrations/hevy/HevyLogo";
import { SPOTIFY_ENABLED } from "@/lib/featureFlags";
import { useSettings } from "@/features/settings/SettingsProvider";
import {
  CANVAS_FATAL_ERRORS,
  useCalendarIntegrationsStore,
} from "@/features/integrations/calendarIntegrationsStore";
import { useSpotifyStore } from "@/features/integrations/spotify/spotifyStore";
import {
  selectHevyApiKey,
  useIntegrationsConfigStore,
} from "@/features/integrations/integrationsConfigStore";
import { IntegrationsConfigEditor } from "@/features/settings/components/IntegrationsConfigEditor";
import { CanvasLmsIcon } from "@/features/integrations/canvas/CanvasLmsIcon";
import Container from "@/features/settings/components/Container";
import SettingsHeader from "@/features/settings/components/Header";
import type { SettingsSection } from "./sections";

type IntegrationState = "connected" | "attention" | "off";

type IntegrationCard = {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  state: IntegrationState;
  local?: boolean;
  detail: string;
  section: SettingsSection;
};


function relative(iso: string | number | undefined): string | null {
  if (iso === undefined) return null;
  const dt =
    typeof iso === "number" ? DateTime.fromMillis(iso) : DateTime.fromISO(iso);
  return dt.isValid ? (dt.toRelative() ?? "just now") : null;
}

const STATE_LABEL: Record<IntegrationState, string> = {
  connected: "Connected",
  attention: "Needs attention",
  off: "Not connected",
};

const STATE_DOT: Record<IntegrationState, string> = {
  connected: "bg-emerald-500",
  attention: "bg-amber-500",
  off: "bg-zinc-400 dark:bg-zinc-600",
};

export function IntegrationsSection() {
  const { navigate } = useSettings();

  const google = useCalendarIntegrationsStore((s) => s.google);
  const googleStatus = useCalendarIntegrationsStore((s) => s.googleStatus);
  const googleError = useCalendarIntegrationsStore((s) => s.googleError);
  const hasHevyKey = useIntegrationsConfigStore((s) => Boolean(selectHevyApiKey(s)));
  const canvasFeedUrl = useCalendarIntegrationsStore((s) => s.canvasFeedUrl);
  const canvasLastSyncedAt = useCalendarIntegrationsStore(
    (s) => s.canvasLastSyncedAt,
  );
  const canvasError = useCalendarIntegrationsStore((s) => s.canvasError);
  const spotifyStatus = useSpotifyStore((s) => s.status);
  const spotifyError = useSpotifyStore((s) => s.error);
  const spotifyLastSyncedAt = useSpotifyStore((s) => s.lastSyncedAt);

  const enabledGoogleCalendars = google.calendars.filter((c) => c.enabled).length;

  const cards: IntegrationCard[] = [
    {
      id: "google",
      label: "Google Calendar",
      description: "Import events from your Google calendars",
      icon: <FcGoogle />,

      section: "connected-calendars",
      ...(googleStatus === "error"
        ? {
            state: "attention" as const,
            detail: googleError ?? "Something went wrong. Reconnect to continue.",
          }
        : google.connected
          ? {
              state: "connected" as const,
              detail: [
                google.accountEmail,
                `${enabledGoogleCalendars} ${enabledGoogleCalendars === 1 ? "calendar" : "calendars"}`,
                relative(google.lastImportAt) &&
                  `imported ${relative(google.lastImportAt)}`,
              ]
                .filter(Boolean)
                .join(" · "),
            }
          : { state: "off" as const, detail: "Sign in with Google to import events." }),
    },
    {
      id: "canvas",
      label: "Canvas",
      description: "Assignments and course events from your Canvas feed",
      icon: <CanvasLmsIcon />,
      section: "canvas",
      ...(!canvasFeedUrl
        ? { state: "off" as const, detail: "Paste your Canvas calendar feed link." }
        : canvasError && CANVAS_FATAL_ERRORS.has(canvasError.kind)
          ? { state: "attention" as const, detail: canvasError.message }
          : {
              state: "connected" as const,
              detail: relative(canvasLastSyncedAt)
                ? `Synced ${relative(canvasLastSyncedAt)}`
                : "Waiting for the first sync",
            }),
    },

    {
      id: "hevy",
      label: "Hevy",
      description: "Show your workouts on the calendar",
      icon: <HevyLogo />,
      section: "hevy",
            local: true,
      state: hasHevyKey ? "connected" : "off",
      detail: hasHevyKey
        ? "Using your API key from integrations.json."
        : "Needs your own Hevy Pro API key.",
    },
  ];

  if (SPOTIFY_ENABLED) {
    cards.push({
      id: "spotify",
      label: "Spotify",
      description: "Log listening history onto your calendar",
      icon: <img src={spotifyIcon} alt="" className="size-[1em]" aria-hidden />,
            local: true,
      section: "spotify",
      ...(spotifyStatus === "error"
        ? {
            state: "attention" as const,
            detail: spotifyError ?? "Something went wrong. Reconnect to continue.",
          }
        : spotifyStatus === "connected"
          ? {
              state: "connected" as const,
              detail: relative(spotifyLastSyncedAt)
                ? `Synced ${relative(spotifyLastSyncedAt)}`
                : "Connected",
            }
          : { state: "off" as const, detail: "Connect to start logging plays." }),
    });
  }

  return (
    <div className="space-y-5">
      <SettingsHeader>
        <SettingsHeader.Title>Integrations</SettingsHeader.Title>


      </SettingsHeader>

      <Container className="p-3">
        <ul className="flex flex-col gap-1.5">
          {cards.map((card) => (
            <li key={card.id}>
              <button
                type="button"
                onClick={() => navigate(card.section)}
                className="group flex w-full items-center gap-4 rounded-xl bg-surface/70 p-4 text-left transition-all hover:bg-surface hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line/60 bg-surface text-xl text-ink">
                  {card.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between items-center gap-2">
                    <span className="text-base font-semibold text-ink">
                      {card.label}
                    </span>
                    <span
                      className={twMerge(
                        "inline-flex items-center gap-1.5 rounded-full px-2 justify-center py-0.5 text-[12px] font-medium",
                        card.state === "connected" &&
                          "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                        card.state === "attention" &&
                          "bg-amber-500/10 text-amber-700 dark:text-amber-300",
                        card.state === "off" && "bg-sunken text-muted",
                      )}
                    >
                      <span
                        className={twMerge("size-1.5 rounded-full", STATE_DOT[card.state])}
                        aria-hidden
                      />
                      {STATE_LABEL[card.state]}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {card.description}
                  </span>
                  <span
                    className={twMerge(
                      "mt-1 block truncate text-xs",
                      card.state === "attention"
                        ? "text-amber-700 dark:text-amber-300"
                        : "text-faint",
                    )}
                  >
                    {card.detail}
                  </span>
                </span>
                <IoChevronForward
                  className="shrink-0 text-faint transition-colors group-hover:text-ink"
                  aria-hidden
                />
              </button>
            </li>
          ))}
        </ul>
      </Container>

      <IntegrationsConfigEditor />
    </div>
  );
}
