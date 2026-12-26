import { type SiteConfig, site } from "./config";
import { localMidnight } from "./day";
import { moonTimes } from "./moon-times";
import { occasionLine } from "./occasions";
import { planetNights } from "./planets";
import { fetchEvents } from "./sources/events";
import { fetchIss } from "./sources/iss";
import { fetchPictures, mergePictures, PICTURE_ORDER } from "./sources/picture";
import { fetchQuote } from "./sources/quote";
import { fetchTides } from "./sources/tides";
import { fetchQuiz } from "./sources/trivia";
import { fetchWikipedia } from "./sources/wikipedia";
import { fetchWord } from "./sources/wiktionary";
import { moonAt, sunTimes } from "./sun";
import type { Events, Today } from "./types";
import { logWarn } from "./util";

/** The day's sources, fetched in parallel, each failing on its own. Weather, sea, recipes, games, aurora and warnings are added on read. */
export type Day = Omit<Today, "weather" | "sea" | "recipes" | "games" | "aurora" | "warnings">;

type Section = "didYouKnow" | "onThisDay" | "featured" | "word" | "quote" | "quiz" | "tides" | "events" | "iss";

/**
 * The sections a source supplies, each with the content setting that shows it (null: always
 * shown). `sun` is computed and always present; the moon, occasion and planets come from
 * `astronomy`.
 */
const SECTIONS: Record<Section, keyof SiteConfig["content"] | null> = {
  didYouKnow: "didYouKnow",
  onThisDay: "onThisDay",
  featured: "featured",
  word: null,
  quote: null,
  quiz: null,
  tides: "tides",
  events: "events",
  iss: null,
};
const KEYS = Object.keys(SECTIONS) as Section[];
const shown = (key: Section) => {
  const flag = SECTIONS[key];
  return flag === null || site.content[flag] === true;
};
const shownKeys = () => KEYS.filter(shown);
// did-you-know is a list: an empty one is missing
const present = (value: unknown) => (Array.isArray(value) ? value.length > 0 : !!value);
/** Present, and with every venue in for events: nothing is left to ask again. */
const filled = (value: unknown) => present(value) && !(value as Partial<Events>).failed;
const hidden = (key: Section) => (key === "didYouKnow" ? [] : null);

/**
 * A rebuild passes the stored day as `prev`: every section and picture it already has is kept,
 * so the quiz never changes under someone halfway through it, and only the missing ones are
 * fetched, since asking a source again wastes its rate limit. `askIss` false leaves the ISS
 * passes out of this build: the coordinator spaces ARISS requests itself when there is no edge cache.
 */
export async function buildDay(
  date: string,
  now: Date,
  apiKey: string | undefined,
  prev: Day | null = null,
  { askIss = true } = {},
): Promise<Day> {
  const stored = prev?.date === date ? prev : null;
  const missing = (key: Section) => shown(key) && !filled(stored?.[key]) && (key !== "iss" || askIss);
  const fetchIf = <T>(key: Section, fetch: () => Promise<T>) => (missing(key) ? fetch() : Promise.resolve(null));
  const have = stored?.pictures ?? [];
  const noPicture = [...(stored?.noPicture ?? [])];
  // one feed holds all four, so it is asked only while one the page shows is missing
  const wikiNeeded =
    missing("didYouKnow") ||
    missing("onThisDay") ||
    missing("featured") ||
    (PICTURE_ORDER.includes("wikipedia") && !have.some((p) => p.kind === "wikipedia"));
  const [wiki, pictures, word, quote, quiz, tides, events, iss] = await Promise.all([
    wikiNeeded ? fetchWikipedia(date, now) : Promise.resolve(null),
    fetchPictures(date, apiKey, [...have.map((p) => p.kind), ...noPicture], undefined, noPicture),
    fetchIf("word", () => fetchWord(date)),
    fetchIf("quote", () => fetchQuote(date, now)),
    fetchIf("quiz", () => fetchQuiz(date)),
    fetchIf("tides", () => fetchTides(date)),
    fetchIf("events", () => fetchEvents(date, stored?.events)),
    fetchIf("iss", () => fetchIss(date)),
  ]);
  const kept = Object.fromEntries(KEYS.filter((key) => filled(stored?.[key])).map((key) => [key, stored?.[key]]));
  return configured({
    date,
    generatedAt: now.toISOString(),
    sun: sunTimes(date),
    // a rebuild keeps the stored astronomy: the searches cost up to seconds of CPU in a fresh isolate
    ...(stored?.planets ? { moon: stored.moon, occasion: stored.occasion, planets: stored.planets } : astronomy(date)),
    pictures: mergePictures(have, pictures, wiki?.image ? [wiki.image] : []),
    // absent on most days, so /today.json carries it only when it explains a missing picture
    ...(noPicture.length > 0 && { noPicture }),
    didYouKnow: wiki?.didYouKnow ?? [],
    onThisDay: wiki?.onThisDay ?? null,
    featured: wiki?.featured ?? null,
    word,
    quote,
    quiz,
    tides,
    events,
    iss,
    ...kept,
  });
}

/** `run()`, or `fallback` with a warning when it throws: a failed search costs its own section, not the day. */
function part<T>(name: string, date: string, run: () => T, fallback: T): T {
  try {
    return run();
  } catch (error) {
    logWarn("astronomy failed", { source: name, date, error });
    return fallback;
  }
}

/**
 * The day's moon, occasion line and planet nights. Their astronomy-engine searches take
 * milliseconds warm and up to seconds cold, too much CPU per request, so they run once per day.
 * A part that fails is not retried: the calculation depends only on the date and place, so it
 * would fail the same way again. The moon phase is taken at local midnight plus 12 hours, an
 * hour off noon on the two days the clocks change.
 */
export function astronomy(date: string): Pick<Day, "moon" | "occasion" | "planets"> {
  return {
    moon: part(
      "moon",
      date,
      () => ({ ...moonAt(new Date(localMidnight(date) + 12 * 60 * 60 * 1000)), ...moonTimes(date) }),
      null,
    ),
    occasion: part("occasion", date, () => occasionLine(date), null),
    planets: part("planets", date, () => planetNights(date), []),
  };
}

/**
 * Keep only the pictures and sections this configuration displays, pictures in its order: a
 * complete day stored under an earlier configuration is never rebuilt, so it is fitted here.
 */
export function configured({ noPicture, ...d }: Day): Day {
  const off = KEYS.filter((key) => !shown(key)).map((key) => [key, hidden(key)]);
  const none = noPicture?.filter((kind) => PICTURE_ORDER.includes(kind)) ?? [];
  return {
    ...d,
    pictures: mergePictures(d.pictures),
    ...(none.length > 0 && { noPicture: none }),
    ...Object.fromEntries(off),
  };
}

export const allFailed = (d: Day) => d.pictures.length === 0 && shownKeys().every((key) => !present(d[key]));

/** Not final yet: a section or an enabled picture source is missing, and that source has not answered "nothing today". */
export function incomplete(d: Day, hasApodKey: boolean): boolean {
  return (
    shownKeys().some((key) => !filled(d[key])) ||
    PICTURE_ORDER.some(
      (kind) =>
        (kind !== "apod" || hasApodKey) && !d.noPicture?.includes(kind) && !d.pictures.some((p) => p.kind === kind),
    )
  );
}
