import { DateTime, Duration, type Zone } from "luxon";
import { expandIcsRule, parseIcsRule } from "./icsRecurrence";
import { parseUtcOffset, resolveIcsZone, type IcsZoneOffsets } from "./icsTime";

export type ParsedIcsEvent = {
  /** The event's UID. Later occurrences of a repeating event add `::<start>`;
   * the first keeps the bare UID. */
  uid: string;
  title: string;
  dueDate: Date;
  endDate?: Date;
  location?: string;
  category?: string;
  description?: string;
  url?: string;
};

export type ParseIcsResult = {
  events: ParsedIcsEvent[];
  skipped: number;
  /** Every event UID in the file, including cancelled events. */
  uids: Set<string>;
  /** Repeating events are only expanded inside this range. */
  range: { from: Date; to: Date };
  /** `X-WR-CALNAME`, the calendar's own name. */
  calendarName?: string;
};

/** A daily event with no end date would otherwise go on forever. */
const PAST_DAYS = 90;
const FUTURE_DAYS = 365;

type IcsProperty = { key: string; params: Map<string, string>; value: string };
type IcsTime = { at: DateTime; allDay: boolean };
type ZoneLookup = (tzid: string | undefined) => Zone | undefined;

function unfoldIcsLines(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

function unescapeIcsText(value: string): string {
  return value.replace(/\\([nN,;\\:"])/g, (_, c: string) =>
    c === "n" || c === "N" ? "\n" : c,
  );
}

/** Splits on `separator`, ignoring any inside double quotes. */
function splitUnquoted(value: string, separator: string): string[] {
  const parts = [""];
  let quoted = false;
  for (const char of value) {
    if (char === '"') quoted = !quoted;
    if (char === separator && !quoted) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts;
}

function parseIcsProperty(line: string): IcsProperty | null {
  const head = splitUnquoted(line, ":")[0];
  if (!head || head.length === line.length) return null;
  const [name, ...rawParams] = splitUnquoted(head, ";");
  const params = new Map(
    rawParams.map((param) => {
      const eq = param.indexOf("=");
      return [
        param.slice(0, eq).toUpperCase(),
        param.slice(eq + 1).replace(/^"|"$/g, ""),
      ] as const;
    }),
  );
  return { key: name.trim().toUpperCase(), params, value: line.slice(head.length + 1) };
}

function parseIcsTime(raw: string, zone: Zone | undefined): IcsTime | undefined {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i);
  if (!m) return undefined;
  const allDay = m[4] === undefined;
  const at = DateTime.fromObject(
    {
      year: Number(m[1]),
      month: Number(m[2]),
      day: Number(m[3]),
      hour: Number(m[4] ?? 0),
      minute: Number(m[5] ?? 0),
      // A leap second (60) is valid here but not in luxon.
      second: Math.min(59, Number(m[6] ?? 0)),
    },
    { zone: allDay ? "local" : m[7] ? "utc" : (zone ?? "local") },
  );
  return at.isValid ? { at, allDay } : undefined;
}

/** Names one occurrence of a repeating event, the same on every device. */
function occurrenceKey({ at, allDay }: IcsTime): string {
  return allDay
    ? at.toFormat("yyyyMMdd")
    : at.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
}

/** The event UID behind an id made by this parser. */
export function baseIcsUid(uid: string): string {
  return uid.replace(/::\d{8}(T\d{6}Z)?$/, "");
}

type RawEvent = {
  uid: string;
  start: IcsTime;
  /** How long it lasts: whole days when all-day, milliseconds otherwise. */
  length: number;
  recurrenceKey?: string;
  cancelled: boolean;
  sequence: number;
  props: IcsProperty[];
  details: Omit<ParsedIcsEvent, "uid" | "dueDate" | "endDate">;
};

function readEvent(props: IcsProperty[], zoneFor: ZoneLookup): RawEvent | null {
  const find = (key: string) => props.find((p) => p.key === key);
  const text = (key: string) =>
    unescapeIcsText(find(key)?.value ?? "").trim() || undefined;
  const time = (key: string) => {
    const prop = find(key);
    return prop && parseIcsTime(prop.value, zoneFor(prop.params.get("TZID")));
  };

  const start = time("DTSTART");
  if (!start) return null;

  let end = time("DTEND")?.at;
  const rawDuration = find("DURATION")?.value.trim();
  if (!end && rawDuration) {
    const duration = Duration.fromISO(rawDuration.replace(/^\+/, ""));
    if (duration.isValid) end = start.at.plus(duration);
  }
  const length = end
    ? Math.max(
        0,
        start.allDay
          ? Math.round(end.diff(start.at, "days").days)
          : end.toMillis() - start.at.toMillis(),
      )
    : 0;

  const title = text("SUMMARY") ?? "(No title)";
  const recurrenceId = time("RECURRENCE-ID");
  const location = text("LOCATION");
  const rawCategory = find("CATEGORIES")?.value.match(/^(?:\\.|[^,\\])*/)?.[0];
  const category = rawCategory ? unescapeIcsText(rawCategory).trim() : undefined;
  const description = text("DESCRIPTION");
  const url = text("URL");

  return {
    // Some school portals leave the UID out.
    uid: text("UID") ?? `no-uid:${title}:${occurrenceKey(start)}`,
    start,
    length,
    ...(recurrenceId ? { recurrenceKey: occurrenceKey(recurrenceId) } : {}),
    cancelled: text("STATUS")?.toUpperCase() === "CANCELLED",
    sequence: Number(find("SEQUENCE")?.value) || 0,
    props,
    details: {
      title,
      ...(location ? { location } : {}),
      ...(category ? { category } : {}),
      ...(description ? { description } : {}),
      ...(url ? { url } : {}),
    },
  };
}

/** All-day events sit at the end of their (last) day, like date-only tasks.
 * DTEND is the day *after* the last one. */
function toParsedEvent(event: RawEvent, uid: string, start: IcsTime): ParsedIcsEvent {
  const dueDate = (start.allDay ? start.at.endOf("day") : start.at).toJSDate();
  const end = start.allDay
    ? event.length > 1
      ? start.at.plus({ days: event.length - 1 }).endOf("day")
      : undefined
    : event.length > 0
      ? start.at.plus({ milliseconds: event.length })
      : undefined;
  return { uid, ...event.details, dueDate, ...(end ? { endDate: end.toJSDate() } : {}) };
}

/** Start of every occurrence in range, plus the first one wherever it is. */
function occurrenceStarts(
  event: RawEvent,
  zoneFor: ZoneLookup,
  range: { from: DateTime; to: DateTime },
): IcsTime[] {
  const { start } = event;
  const times = (key: string) =>
    event.props
      .filter((p) => p.key === key)
      .flatMap((p) =>
        p.value.split(",").flatMap((raw) => {
          // An RDATE can be a period (`start/end`); only its start matters.
          const time = parseIcsTime(raw.split("/")[0], zoneFor(p.params.get("TZID")));
          return time ? [time] : [];
        }),
      );

  const starts = [start];
  const rawRule = event.props.find((p) => p.key === "RRULE")?.value;
  const rule = rawRule ? parseIcsRule(rawRule) : null;
  if (rule) {
    const until = rule.until
      ? parseIcsTime(rule.until, start.at.zone)
      : undefined;
    const lastAllowed = until && (until.allDay ? until.at.endOf("day") : until.at);
    const onDay = (day: DateTime) =>
      start.at.set({ year: day.year, month: day.month, day: day.day });
    const firstDay = DateTime.utc(start.at.year, start.at.month, start.at.day);
    const isPast = (day: DateTime) => {
      const at = onDay(day);
      if (at > range.to) return true;
      if (!lastAllowed) return false;
      // A date-only UNTIL means that calendar day, whatever the zone.
      return until.allDay ? at.toISODate()! > until.at.toISODate()! : at > lastAllowed;
    };
    for (const day of expandIcsRule(rule, firstDay, isPast)) {
      const at = onDay(day);
      if (at >= range.from && day > firstDay) starts.push({ at, allDay: start.allDay });
    }
  }
  for (const extra of times("RDATE")) {
    if (extra.at >= range.from && extra.at <= range.to) starts.push(extra);
  }

  const excluded = new Set(times("EXDATE").map(occurrenceKey));
  const seen = new Set<string>();
  return starts.filter((time) => {
    const key = occurrenceKey(time);
    // Some exporters exclude a timed occurrence by its date alone.
    const day = time.at.toFormat("yyyyMMdd");
    if (excluded.has(key) || excluded.has(day) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function readBlocks(lines: string[]) {
  const events: IcsProperty[][] = [];
  const zones = new Map<string, IcsZoneOffsets>();
  let calendarName: string | undefined;
  const stack: string[] = [];
  let event: IcsProperty[] = [];
  let tzid = "";

  for (const line of lines) {
    const prop = parseIcsProperty(line);
    if (!prop) continue;
    const block = prop.value.trim().toUpperCase();
    if (prop.key === "BEGIN") {
      if (block === "VEVENT") {
        // An event left open by a broken file still counts.
        if (stack.includes("VEVENT")) {
          events.push(event);
          stack.splice(stack.indexOf("VEVENT"));
        }
        event = [];
      }
      stack.push(block);
      continue;
    }
    if (prop.key === "END") {
      const at = stack.lastIndexOf(block);
      if (at === -1) continue;
      stack.splice(at);
      if (block === "VEVENT") events.push(event);
      continue;
    }

    // Only the innermost block owns a line: an alarm inside an event has its
    // own SUMMARY and DESCRIPTION.
    const current = stack[stack.length - 1];
    if (current === "VEVENT") {
      event.push(prop);
    } else if (current === "VTIMEZONE" && prop.key === "TZID") {
      tzid = prop.value.trim();
      zones.set(tzid, {});
    } else if (prop.key === "TZOFFSETTO" && zones.has(tzid)) {
      const offsets = zones.get(tzid)!;
      // Later blocks describe more recent rules.
      if (current === "STANDARD") offsets.standard = parseUtcOffset(prop.value);
      if (current === "DAYLIGHT") offsets.daylight = parseUtcOffset(prop.value);
    } else if (prop.key === "X-WR-CALNAME") {
      calendarName = unescapeIcsText(prop.value).trim() || undefined;
    }
  }
  if (stack.includes("VEVENT")) events.push(event);
  return { events, zones, calendarName };
}

export function parseIcsFile(text: string, now: Date = new Date()): ParseIcsResult {
  const { events: blocks, zones, calendarName } = readBlocks(unfoldIcsLines(text));
  const today = DateTime.fromJSDate(now).startOf("day");
  const range = {
    from: today.minus({ days: PAST_DAYS }),
    to: today.plus({ days: FUTURE_DAYS }).endOf("day"),
  };

  const zoneCache = new Map<string, Zone | undefined>();
  const zoneFor: ZoneLookup = (tzid) => {
    if (!tzid) return undefined;
    if (!zoneCache.has(tzid)) {
      zoneCache.set(tzid, resolveIcsZone(tzid, zones.get(tzid)));
    }
    return zoneCache.get(tzid);
  };

  let skipped = 0;
  const masters = new Map<string, RawEvent>();
  // uid → the occurrences that were moved, edited or cancelled on their own.
  const overrides = new Map<string, Map<string, RawEvent>>();
  for (const props of blocks) {
    const event = readEvent(props, zoneFor);
    if (!event) {
      skipped += 1;
      continue;
    }
    if (event.recurrenceKey) {
      const list = overrides.get(event.uid) ?? new Map<string, RawEvent>();
      const known = list.get(event.recurrenceKey);
      if (!known || event.sequence >= known.sequence) list.set(event.recurrenceKey, event);
      overrides.set(event.uid, list);
      continue;
    }
    const known = masters.get(event.uid);
    if (known && known.sequence === event.sequence) {
      const key = occurrenceKey(event.start);
      // Some exporters reuse one UID for every meeting of a class.
      if (key !== occurrenceKey(known.start)) masters.set(`${event.uid}::${key}`, event);
      else skipped += 1;
    } else if (!known || event.sequence > known.sequence) {
      masters.set(event.uid, event);
    }
  }

  const events: ParsedIcsEvent[] = [];
  for (const [uid, event] of masters) {
    const changed = overrides.get(uid);
    overrides.delete(uid);
    if (event.cancelled) continue;
    const firstKey = occurrenceKey(event.start);
    for (const start of occurrenceStarts(event, zoneFor, range)) {
      const key = occurrenceKey(start);
      const id = key === firstKey ? uid : `${uid}::${key}`;
      const override = changed?.get(key);
      if (override?.cancelled) continue;
      events.push(
        override
          ? toParsedEvent(override, id, override.start)
          : toParsedEvent(event, id, start),
      );
    }
  }
  // Changed occurrences whose repeating event isn't in the file.
  for (const [uid, list] of overrides) {
    for (const [key, event] of list) {
      if (!event.cancelled) events.push(toParsedEvent(event, `${uid}::${key}`, event.start));
    }
  }

  return {
    events,
    skipped,
    uids: new Set([...masters.keys(), ...overrides.keys()].map(baseIcsUid)),
    range: { from: range.from.toJSDate(), to: range.to.toJSDate() },
    ...(calendarName ? { calendarName } : {}),
  };
}
