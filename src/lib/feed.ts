import type { Day } from "./build";
import { configKey, site } from "./config";
import { longDate } from "./format";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] ?? c);

/** One entry's HTML: the featured article, the word and the first picture, each when the day has it. */
function summary(day: Day): string {
  const lines = [
    day.featured && `Featured article: <a href="${esc(day.featured.url)}">${esc(day.featured.title)}</a>`,
    day.word && `Word of the day: <a href="${esc(day.word.url)}">${esc(day.word.word)}</a>, ${esc(day.word.gloss)}`,
    day.pictures[0] && `Picture: <a href="${esc(day.pictures[0].pageUrl)}">${esc(day.pictures[0].title)}</a>`,
  ].filter(Boolean);
  return lines.map((line) => `<p>${line}</p>`).join("");
}

/**
 * The Atom feed of the stored days, newest first. Entry ids are tag URIs of the configuration and
 * date, so a rebuilt day keeps its id. Every entry links to the site root: the page shows only the
 * current day, and the entry's content carries the day itself.
 */
export function atomFeed(days: Day[]): string {
  const host = new URL(site.site.url).host;
  const id = (what: string) => `tag:${host},2026:${configKey}/${what}`;
  // a retry that found nothing new moves generatedAt but not changedAt
  const changed = (d: Day) => d.changedAt ?? d.generatedAt;
  const updated = days.map(changed).sort().at(-1) ?? new Date(0).toISOString();
  const entries = days.map(
    (day) => `<entry>
<id>${id(day.date)}</id>
<title>${esc(longDate(day.date))}</title>
<updated>${esc(changed(day))}</updated>
<link rel="alternate" type="text/html" href="${esc(site.site.url)}/"/>
<content type="html">${esc(summary(day))}</content>
</entry>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<id>${id("feed")}</id>
<title>${esc(site.site.title)}</title>
<subtitle>${esc(site.site.description)}</subtitle>
<updated>${esc(updated)}</updated>
<author><name>${esc(site.site.title)}</name></author>
<link rel="self" type="application/atom+xml" href="${esc(site.site.url)}/feed.xml"/>
<link rel="alternate" type="text/html" href="${esc(site.site.url)}/"/>
${entries.join("\n")}
</feed>
`;
}
