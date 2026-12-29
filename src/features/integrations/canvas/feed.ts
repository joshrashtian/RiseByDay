import type { CanvasTaskMetadata, ImportCanvasTaskPayload } from "@/types";
import {
  parseIcsFile,
  type ParsedIcsEvent,
} from "@/features/integrations/ics/parseIcsFile";

/** A malformed or hostile feed can't flood the task store (or Supabase). */
export const MAX_CANVAS_EVENTS = 2000;
const MAX_TITLE_LENGTH = 300;
const MAX_DESCRIPTION_LENGTH = 4000;

export type CanvasFeedParseResult = {
  payloads: ImportCanvasTaskPayload[];
  skipped: number;
  /** True when the feed had more than `MAX_CANVAS_EVENTS` events. */
  truncated: boolean;
};

/** Turns a Canvas `.ics` feed into import payloads. Pure. */
export function parseCanvasFeed(text: string): CanvasFeedParseResult {
  const { events, skipped } = parseIcsFile(text);
  const truncated = events.length > MAX_CANVAS_EVENTS;
  const payloads: ImportCanvasTaskPayload[] = [];
  let dropped = 0;

  for (const event of events.slice(0, MAX_CANVAS_EVENTS)) {
    const payload = eventToPayload(event);
    if (payload) payloads.push(payload);
    else dropped += 1;
  }

  return { payloads, skipped: skipped + dropped, truncated };
}

function eventToPayload(event: ParsedIcsEvent): ImportCanvasTaskPayload | null {
  const { title, course } = splitCanvasTitle(event.title);
  if (!title) return null;

  const assignmentUrl = safeHttpsUrl(event.url);
  const courseId = assignmentUrl ? courseIdFromUrl(assignmentUrl) : undefined;
  const canvas: CanvasTaskMetadata = {
    ...(course ? { course } : {}),
    ...(courseId ? { courseId } : {}),
    ...(assignmentUrl ? { assignmentUrl } : {}),
  };
  const description = event.description
    ? clip(event.description, MAX_DESCRIPTION_LENGTH)
    : undefined;

  return {
    icsUid: event.uid,
    title: clip(title, MAX_TITLE_LENGTH),
    dueDate: event.dueDate,
    ...(event.endDate ? { endDate: event.endDate } : {}),
    ...(description ? { description } : {}),
    canvas,
  };
}

/**
 * Canvas appends the course to every title: `Homework 3 [CS 101-01 Fall 2026]`.
 * Splits that off; titles without a trailing `[...]` are returned unchanged.
 */
export function splitCanvasTitle(raw: string): { title: string; course?: string } {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.*?)\s*\[([^[\]]+)\]$/);
  if (!match) return { title: trimmed };
  const title = match[1].trim();
  const course = match[2].trim();
  // A title that is *only* a bracket keeps it as the title.
  if (!title) return { title: trimmed };
  return { title, ...(course ? { course } : {}) };
}

/**
 * The Canvas course id in an assignment link. Handles both shapes:
 * - `https://school.instructure.com/courses/12345/assignments/678`
 * - `https://school.instructure.com/calendar?include_contexts=course_12345#assignment_678`
 *   (what calendar feeds actually use)
 */
export function courseIdFromUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const fromPath = parsed.pathname.match(/\/courses\/(\d+)(?:\/|$)/)?.[1];
    if (fromPath) return fromPath;
    const contexts = parsed.searchParams.get("include_contexts") ?? "";
    return contexts.match(/(?:^|,)course_(\d+)(?:,|$)/)?.[1];
  } catch {
    return undefined;
  }
}

/** Only https links are kept, so a feed can't smuggle in `javascript:` URLs. */
function safeHttpsUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}
