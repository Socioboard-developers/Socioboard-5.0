// The links "Shorten links" finds in a post's text (P3-F4). The same reading as the publish job's
// auto-shorten (packages/core/src/modules/shortlinks/service.ts, linkSpans): keep the two alike.

/** Links longer than the shortlinks contract allows are left as they are. */
const MAX_URL = 2048;
/** Characters that end a sentence rather than a link ("see https://x.com/a."). */
const TRAILING = /[.,!?;:'"\]}>]+$/;

const count = (s: string, ch: string) => s.split(ch).length - 1;

/** Where each http(s) link sits in `text`, without the punctuation around it. */
export function linkSpans(text: string): { start: number; end: number; url: string }[] {
  const spans: { start: number; end: number; url: string }[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    let link = match[0].replace(TRAILING, '');
    // A closing bracket belongs to the link only when it opened one: "(see https://x.com/a)".
    while (link.endsWith(')') && count(link, '(') < count(link, ')')) {
      link = link.slice(0, -1).replace(TRAILING, '');
    }
    if (link.length > MAX_URL) continue;
    try {
      const url = new URL(link);
      if (url.hostname.includes('.')) {
        spans.push({ start: match.index, end: match.index + link.length, url: link });
      }
    } catch {
      // Not a URL after all.
    }
  }
  return spans;
}

/** The different links in `text` still to shorten: those not already on the shortener's domain. */
export function linksToShorten(text: string, domain: string): string[] {
  const urls = linkSpans(text)
    .map((s) => s.url)
    .filter((url) => new URL(url).hostname !== domain);
  return [...new Set(urls)];
}

/** `text` with each link found in `short` replaced where it sits; others left as they are. */
export function replaceLinks(text: string, short: ReadonlyMap<string, string>): string {
  let out = text;
  for (const span of linkSpans(text).reverse()) {
    const replacement = short.get(span.url);
    if (replacement) out = out.slice(0, span.start) + replacement + out.slice(span.end);
  }
  return out;
}
