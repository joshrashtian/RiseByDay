// Time zones named by an `.ics` file. Google and Apple write IANA names;
// Outlook and Exchange write Windows ones, or a made-up name defined only by a
// VTIMEZONE block in the same file.

import { DateTime, FixedOffsetZone, IANAZone, type Zone } from "luxon";

const WINDOWS_ZONES: Record<string, string> = {
  "hawaiian standard time": "Pacific/Honolulu",
  "alaskan standard time": "America/Anchorage",
  "pacific standard time": "America/Los_Angeles",
  "us mountain standard time": "America/Phoenix",
  "mountain standard time": "America/Denver",
  "central standard time": "America/Chicago",
  "canada central standard time": "America/Regina",
  "eastern standard time": "America/New_York",
  "us eastern standard time": "America/Indiana/Indianapolis",
  "atlantic standard time": "America/Halifax",
  "newfoundland standard time": "America/St_Johns",
  "e. south america standard time": "America/Sao_Paulo",
  "sa pacific standard time": "America/Bogota",
  "argentina standard time": "America/Argentina/Buenos_Aires",
  "gmt standard time": "Europe/London",
  "greenwich standard time": "Atlantic/Reykjavik",
  "w. europe standard time": "Europe/Berlin",
  "central europe standard time": "Europe/Budapest",
  "central european standard time": "Europe/Warsaw",
  "romance standard time": "Europe/Paris",
  "e. europe standard time": "Europe/Chisinau",
  "gtb standard time": "Europe/Bucharest",
  "fle standard time": "Europe/Helsinki",
  "turkey standard time": "Europe/Istanbul",
  "israel standard time": "Asia/Jerusalem",
  "egypt standard time": "Africa/Cairo",
  "south africa standard time": "Africa/Johannesburg",
  "w. central africa standard time": "Africa/Lagos",
  "russian standard time": "Europe/Moscow",
  "arab standard time": "Asia/Riyadh",
  "arabian standard time": "Asia/Dubai",
  "iran standard time": "Asia/Tehran",
  "pakistan standard time": "Asia/Karachi",
  "india standard time": "Asia/Kolkata",
  "bangladesh standard time": "Asia/Dhaka",
  "se asia standard time": "Asia/Bangkok",
  "china standard time": "Asia/Shanghai",
  "singapore standard time": "Asia/Singapore",
  "taipei standard time": "Asia/Taipei",
  "tokyo standard time": "Asia/Tokyo",
  "korea standard time": "Asia/Seoul",
  "w. australia standard time": "Australia/Perth",
  "cen. australia standard time": "Australia/Adelaide",
  "aus central standard time": "Australia/Darwin",
  "e. australia standard time": "Australia/Brisbane",
  "aus eastern standard time": "Australia/Sydney",
  "new zealand standard time": "Pacific/Auckland",
  utc: "UTC",
};

/** UTC offsets in minutes from a VTIMEZONE block. */
export type IcsZoneOffsets = { standard?: number; daylight?: number };

/** `-0500` → -300. */
export function parseUtcOffset(raw: string): number | undefined {
  const m = raw.trim().match(/^([+-])(\d{2})(\d{2})/);
  if (!m) return undefined;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === "-" ? -minutes : minutes;
}

/** A real zone with these winter/summer offsets, so DST dates come out right. */
function zoneFromOffsets({ standard, daylight }: IcsZoneOffsets): Zone | undefined {
  if (standard === undefined) return undefined;
  if (daylight === undefined || daylight === standard) {
    return FixedOffsetZone.instance(standard);
  }
  const year = DateTime.now().year;
  for (const name of Object.values(WINDOWS_ZONES)) {
    const offsets = [1, 7].map(
      (month) => DateTime.fromObject({ year, month, day: 15 }, { zone: name }).offset,
    );
    if (Math.min(...offsets) === standard && Math.max(...offsets) === daylight) {
      return IANAZone.create(name);
    }
  }
  return undefined;
}

/** The zone for a `TZID`; undefined means "treat as local time". */
export function resolveIcsZone(
  tzid: string,
  offsets: IcsZoneOffsets | undefined,
): Zone | undefined {
  const id = tzid.trim();
  // Some exporters prefix the name: `/freeassociation.sourceforge.net/Europe/Paris`.
  const parts = id.split("/").filter(Boolean);
  for (let i = 0; i < parts.length; i += 1) {
    const name = parts.slice(i).join("/");
    if (IANAZone.isValidZone(name)) return IANAZone.create(name);
  }
  const windows = WINDOWS_ZONES[id.toLowerCase()];
  if (windows) return IANAZone.create(windows);
  return offsets ? zoneFromOffsets(offsets) : undefined;
}
