import { useEffect, useMemo } from "react";
import { DateTime } from "luxon";
import {
  useHevyEnabled,
  useHevyStore,
} from "@/features/integrations/hevy/hevyStore";
import {
  playsForDay,
  summarizeDay,
} from "@/features/integrations/spotify/history";
import { useSpotifyStore } from "@/features/integrations/spotify/spotifyStore";
import { SPOTIFY_ENABLED } from "@/lib/featureFlags";
import { formatCountdown } from "../lib/dayColumns";
import { workoutsForDay } from "./HevyWorkoutRail";

type Tile = { id: string; detail: string; title: string };

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function useDayTiles(day: DateTime): Tile[] {
  const hevyEnabled = useHevyEnabled();
  const workouts = useHevyStore((s) => s.workouts);
  const ensureCovered = useHevyStore((s) => s.ensureCovered);
  const plays = useSpotifyStore((s) => s.plays);
  const dayIso = day.toISODate();

  useEffect(() => {
    if (!hevyEnabled || !dayIso) return;
    if (DateTime.fromISO(dayIso) > DateTime.local()) return;
    void ensureCovered(dayIso);
  }, [hevyEnabled, ensureCovered, dayIso]);

  return useMemo(() => {
    if (!dayIso) return [];
    const target = DateTime.fromISO(dayIso);
    const tiles: Tile[] = [];

    if (hevyEnabled) {
      for (const workout of workoutsForDay(workouts, target)) {
        const sets = workout.exercises.reduce((sum, e) => sum + e.sets, 0);
        tiles.push({
          id: `hevy:${workout.id}`,
          detail: `did ${plural(sets, "set")}`,
          title: workout.title,
        });
      }
    }

    const { playCount, totalMs } = summarizeDay(
      SPOTIFY_ENABLED ? playsForDay(plays, target) : [],
    );
    if (playCount > 0) {
      tiles.push({
        id: "spotify",
        detail: `listened ${formatCountdown(totalMs)}`,
        title: plural(playCount, "song"),
      });
    }
    return tiles;
  }, [dayIso, hevyEnabled, workouts, plays]);
}

/** "Today, you:" column. Takes no space on days with nothing to show. */
export default function DayWidgets({ day }: { day: DateTime }) {
  const tiles = useDayTiles(day);
  if (tiles.length === 0) return null;

  const isToday = day.hasSame(DateTime.local(), "day");
  return (
    <section className="flex shrink-0 flex-col">
      <h2 className="pb-2 text-lg font-bold text-ink">
        {isToday ? "Today, you:" : "That day, you:"}
      </h2>
      <ul className="grid min-h-0 flex-1 auto-cols-[11.25rem] grid-flow-col grid-rows-3 gap-3">
        {tiles.map((tile) => (
          <li
            key={tile.id}
            className="flex min-h-0 flex-col justify-between overflow-hidden rounded-2xl bg-sunken p-4"
          >
            <p className="text-sm font-medium text-muted">{tile.detail}</p>
            <p className="line-clamp-2 font-bold leading-tight text-ink">
              {tile.title}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
