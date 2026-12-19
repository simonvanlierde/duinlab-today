import type { Picture } from "../../types";
import { deadline, decodeEntities, getText, httpsUrl, safe, stripTags, UA, upstreamFetch } from "../../util";
import { NONE, type PictureAnswer } from "./kit";

interface Apod {
  title?: string;
  url?: string;
  hdurl?: string;
  thumbnail_url?: string;
  media_type?: string;
  copyright?: string;
  explanation?: string;
  date?: string;
}

/** Null unless it is `date`'s picture: APOD turns over at US Eastern midnight, ~06:00 here. */
export function parseApod(a: Apod, date: string): Picture | null {
  if (a.date !== date) return null;
  const imageUrl = httpsUrl(a.media_type === "video" ? a.thumbnail_url : a.media_type === "image" ? a.url : undefined);
  // The API has answered with NASA's site logo in place of the day's picture.
  if (!a.title || !imageUrl || /nasa-logo/.test(imageUrl)) return null;
  return {
    kind: "apod",
    title: a.title,
    by: a.copyright?.replace(/\s+/g, " ").trim() || null,
    date: null,
    imageUrl,
    fullImageUrl: a.media_type === "image" ? (httpsUrl(a.hdurl) ?? undefined) : undefined,
    explanation: a.explanation ? stripTags(a.explanation) || undefined : undefined,
    width: null,
    height: null,
    alt: a.title,
    pageUrl: "https://science.nasa.gov/apod/archive/",
    credit: { name: "NASA APOD", url: "https://science.nasa.gov/apod/" },
  };
}

/** One tag's text in a feed item, without a CDATA wrapper. */
const tagText = (item: string, tag: string) =>
  new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)
    .exec(item)?.[1]
    ?.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .trim() ?? "";

/** The feed's items published on `date`. */
function datedItems(xml: string, date: string): string[] {
  return xml
    .split("<item>")
    .slice(1)
    .filter((item) => {
      const published = new Date(tagText(item, "pubDate"));
      return Number.isFinite(published.getTime()) && published.toISOString().slice(0, 10) === date;
    });
}

/** NASA's basic feed keeps the dated picture and credit when its API returns the site logo. */
export function parseApodFeed(xml: string, date: string): Picture | null {
  for (const item of datedItems(xml, date)) {
    const field = (tag: string) => tagText(item, tag);
    const imageUrl = httpsUrl(decodeEntities(field("apod:hdurl")));
    const pageUrl = httpsUrl(decodeEntities(field("link")));
    if (!imageUrl || !/\.(?:jpe?g|png|gif|webp|avif)(?:\?|$)/i.test(imageUrl) || !pageUrl) continue;
    const p = parseApod(
      {
        date,
        title: stripTags(field("title")),
        media_type: "image",
        url: imageUrl,
        hdurl: imageUrl,
        copyright: stripTags(field("apod:credit")),
        // each trailer ("Tomorrow's picture:", "Gallery:", "Watch:") is a bold label after a line break
        explanation: field("apod:explanation").split(/<br\s*\/?>\s*(?:<br\s*\/?>\s*)?<strong>/i)[0],
      },
      date,
    );
    if (!p) continue;
    // the text opens with a bold "Explanation:"
    const explanation = p.explanation?.replace(/^Explanation:\s*/i, "");
    return { ...p, pageUrl, alt: stripTags(field("apod:alt")) || p.alt, explanation: explanation || undefined };
  }
  return null;
}

export async function fetchApod(date: string, apiKey: string | undefined): Promise<PictureAnswer> {
  if (!apiKey) return null;
  // Start both within the source deadline; a slow API must not leave the feed only a second.
  // NONE when the feed has the date's entry without a still; null when it failed or has no
  // entry for the date yet, as the still may come with that entry
  const feed = safe(
    "apod-feed",
    async () => {
      const xml = await getText("https://science.nasa.gov/feed/apod-basic/", "application/rss+xml");
      return parseApodFeed(xml, date) ?? (datedItems(xml, date).length > 0 ? NONE : null);
    },
    { emptyOk: true },
  );
  // the feed's picture, if any: the API's picture stands without it
  const feedPicture = async () => {
    const f = await feed;
    return f === NONE ? null : f;
  };
  const picture = await safe("apod", async () => {
    // the key goes in a header: Worker traces record a fetch's full URL
    const res = await upstreamFetch(`https://api.nasa.gov/planetary/apod?thumbs=true&date=${date}`, {
      headers: { "user-agent": UA, accept: "application/json", "x-api-key": apiKey },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`api.nasa.gov/planetary/apod: HTTP ${res.status}`);
    const a = (await res.json()) as Apod;
    // today's entry is a video without a thumbnail, or neither image nor video: nothing to show
    const imageless = a.date === date && a.media_type !== "image" && !httpsUrl(a.thumbnail_url);
    return parseApod(a, date) ?? (imageless ? NONE : null);
  });
  // settled only when the feed answered too: a failed feed may still hold a still on a retry
  if (picture === NONE) return feed;
  if (!picture) return feedPicture();
  // The feed is optional once the API has a picture. Give it 250 ms to supply the dated link.
  const entry = await deadline(feedPicture(), 250);
  return entry ? { ...picture, pageUrl: entry.pageUrl } : picture;
}
