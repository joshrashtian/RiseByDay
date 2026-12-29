/**
 * Canvas calendar feed links look like
 * `https://<school>.instructure.com/feeds/calendars/user_<token>.ics`.
 * Schools on a custom domain (e.g. `canvas.school.edu`) keep the same path, so
 * only the path shape is checked, not the host.
 */

const FEED_PATH_PREFIX = "/feeds/calendars/";

export type CanvasFeedUrlCheck =
  | { ok: true; url: string; host: string }
  | { ok: false; error: string };

export function checkCanvasFeedUrl(raw: string): CanvasFeedUrlCheck {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Paste your Canvas calendar feed link." };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "That doesn't look like a link." };
  }

  // Mirrors `validate_feed_url` in src-tauri/src/canvas_feed.rs, which is the
  // real guard; this copy only exists to show errors before saving.
  if (url.protocol !== "https:") {
    return { ok: false, error: "The feed link should start with https://." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "The feed link can't contain a username or password." };
  }
  if (url.port) {
    return { ok: false, error: "The feed link can't use a custom port." };
  }
  if (
    url.hostname === "localhost" ||
    url.hostname.startsWith("[") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)
  ) {
    return { ok: false, error: "The feed link must use your school's Canvas domain." };
  }
  const token = url.pathname.startsWith(FEED_PATH_PREFIX)
    ? url.pathname.slice(FEED_PATH_PREFIX.length)
    : "";
  if (token.length <= ".ics".length || !token.endsWith(".ics") || token.includes("/")) {
    return {
      ok: false,
      error:
        "That's not a calendar feed link. In Canvas, open Calendar → Calendar Feed and copy the link there.",
    };
  }

  return { ok: true, url: url.toString(), host: url.host };
}
