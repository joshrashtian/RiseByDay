/** Vertical density of the timed calendar grid (Week / 3-Day views). */
export const CALENDAR_DENSITIES = ["compact", "comfortable", "spacious"] as const;

export type CalendarDensity = (typeof CALENDAR_DENSITIES)[number];

export const DEFAULT_CALENDAR_DENSITY: CalendarDensity = "comfortable";

/** Height of one 15-minute slot, in px. An hour is four slots. */
const SLOT_HEIGHT_PX: Record<CalendarDensity, number> = {
  compact: 14,
  comfortable: 20,
  spacious: 28,
};

export function calendarSlotHeightPx(density: CalendarDensity): number {
  return SLOT_HEIGHT_PX[density];
}

export function normalizeCalendarDensity(value: unknown): CalendarDensity {
  return CALENDAR_DENSITIES.includes(value as CalendarDensity)
    ? (value as CalendarDensity)
    : DEFAULT_CALENDAR_DENSITY;
}
