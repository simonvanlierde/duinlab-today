import type { Quote } from "../types";
import { fromFixtures, getJson, safe, stripTags } from "../util";

/** Longer quotes (some days carry a whole paragraph or poem) give way to ZenQuotes' short one. */
const MAX_QUOTE = 400;

/** The quote of the day for `date`; null while ZenQuotes still serves another day's. */
export function parseQuote(body: unknown, date: string): Quote | null {
  const q = Array.isArray(body) ? body[0] : null;
  // Over the rate limit ZenQuotes answers 200 with a notice in place of a quote.
  if (!q || typeof q.q !== "string" || typeof q.a !== "string" || q.a === "Zen Quotes") return null;
  // a quote without a date cannot be checked, so it is kept
  if (typeof q.date === "string" && q.date !== date) return null;
  return {
    text: q.q,
    author: q.a,
    credit: { name: "ZenQuotes", url: "https://zenquotes.io/" },
  };
}

/** "Wikiquote:Quote of the day/December 11, 2026": Wikiquote keeps one page per date. */
export const wikiquotePage = (date: string) =>
  `Wikiquote:Quote of the day/${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00Z`))}`;

/**
 * One template field's wikitext as plain text; null if a template is left. A `<br>` or a new
 * paragraph is a line break (a poem's lines), and a lone newline is a space, as MediaWiki renders it.
 */
function plain(wikitext: string): string | null {
  const text = wikitext
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    // footnotes: <ref name="x" /> and <ref>…</ref>
    .replace(/<ref\b[^>]*\/>|<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/\n\s*\n/g, "<br>")
    .replace(/\n/g, " ")
    .replace(/<br\s*\/?>|<\/p>\s*<p>/gi, "\n")
    .replace(/'{2,}/g, "")
    // [[target|label]] and [[target]] read as their label; [url label] as its label
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\S+\s([^\]]*)\]/g, "$1");
  if (text.includes("{{") || text.includes("[[")) return null;
  const lines = text.split("\n").map((line) => stripTags(line));
  return lines.filter(Boolean).join("\n") || null;
}

/** The quote on Wikiquote's page for one date, from the page's wikitext; null when missing or too long. */
export function parseWikiquote(body: unknown, date: string): Quote | null {
  const page = (
    body as { query?: { pages?: { missing?: boolean; revisions?: { slots?: { main?: { content?: string } } }[] }[] } }
  )?.query?.pages?.[0];
  const wikitext = page?.revisions?.[0]?.slots?.main?.content;
  if (!wikitext) return null;
  const field = (name: string) =>
    new RegExp(`\\|\\s*${name}\\s*=([\\s\\S]*?)(?=\\n\\s*\\||\\n?}}\\s*$)`).exec(wikitext)?.[1];
  const raw = field("quote");
  const by = field("author");
  const text = raw && plain(raw);
  // "Mike Scott (Scottish musician)": the page title's disambiguator is not part of the name
  const author = by && plain(by)?.replace(/\s+\([^()]*\)$/, "");
  if (!text || !author || text.length > MAX_QUOTE) return null;
  return {
    text,
    author,
    credit: {
      name: "Wikiquote",
      url: `https://en.wikiquote.org/wiki/${encodeURI(wikiquotePage(date).replaceAll(" ", "_"))}`,
    },
    license: { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
  };
}

// null before the date's page exists or when its quote runs long: ZenQuotes fills in
const fetchWikiquote = (date: string) =>
  safe(
    "wikiquote",
    async () => {
      const api = new URL("https://en.wikiquote.org/w/api.php");
      api.search = new URLSearchParams({
        action: "query",
        format: "json",
        formatversion: "2",
        prop: "revisions",
        rvprop: "content",
        rvslots: "main",
        titles: wikiquotePage(date),
      }).toString();
      return parseWikiquote(await getJson(api.toString()), date);
    },
    { emptyOk: true },
  );

const fetchZenQuote = (date: string) =>
  safe("zenquotes", async () => parseQuote(await getJson("https://zenquotes.io/api/today"), date));

/**
 * Wikiquote's quote of the day, else ZenQuotes'. Wikiquote writes each date's page between
 * about 23:55 and 00:20 UTC, and ZenQuotes turns over at 00:00 UTC: until 00:30 UTC on `date`
 * neither is asked, so the day stays incomplete and a retry fills the quote, from Wikiquote
 * when its page is there. Fixtures are always today's, so e2e and previews show it at any hour.
 */
export async function fetchQuote(date: string, now: Date): Promise<Quote | null> {
  if (now.getTime() < Date.parse(`${date}T00:30:00Z`) && !fromFixtures()) return null;
  return (await fetchWikiquote(date)) ?? (await fetchZenQuote(date));
}
