/**
 * Splits plain-text descriptions into text and link segments.
 *
 * Canvas's calendar feed flattens assignment HTML to text and writes each
 * `<a>` as `[label] (url)`, with a space, so it is not Markdown. Markdown's
 * `[label](url)` and bare http(s) URLs are handled too. Only http(s) links are
 * ever produced, so a description can't smuggle in `javascript:` or `file:`.
 */
export type DescriptionSegment =
  | { kind: "text"; text: string }
  | { kind: "link"; label: string; url: string };

const LINK_PATTERN =
  /\[([^\]\n]+)\] ?\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()[\]]*[^\s<>()[\].,;:!?'"])/g;

export function splitDescriptionLinks(text: string): DescriptionSegment[] {
  const segments: DescriptionSegment[] = [];
  let last = 0;

  for (const match of text.matchAll(LINK_PATTERN)) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ kind: "text", text: text.slice(last, start) });
    const [, label, labelledUrl, bareUrl] = match;
    const url = labelledUrl ?? bareUrl;
    segments.push({ kind: "link", label: label?.trim() || url, url });
    last = start + match[0].length;
  }

  if (last < text.length) segments.push({ kind: "text", text: text.slice(last) });
  return segments;
}
