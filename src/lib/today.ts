import { env, waitUntil } from "cloudflare:workers";
import { astronomy, configured, type Day } from "./build";
import { cached } from "./cache";
import { configKey, site } from "./config";
import { localDay, shift } from "./day";
import { games } from "./games";
import { withAgenda } from "./sources/events";
import { fetchRecipes } from "./sources/recipes";
import { fetchSea } from "./sources/sea";
import { fetchWeather, withKnmiRain } from "./sources/weather";
import type { Today } from "./types";
import { logWarn } from "./util";

// stale: how long past its ttl an entry is still served while a request refreshes it. Weather
// gets 2 h, after which the temperature would be wrong; recipes only change daily.
const WEATHER_LIFE = { ttl: 15 * 60, stale: 2 * 60 * 60 };
// sea temperature moves slowly: an hour, and served stale for six more
const SEA_LIFE = { ttl: 60 * 60, stale: 6 * 60 * 60 };
const RECIPES_LIFE = { ttl: 3 * 60 * 60, stale: 6 * 60 * 60 };
/** A failed fetch is retried after a minute, not on every request, and never served stale. */
const FAILED = { ttl: 60, stale: 0 };
/** Each configuration has one durable coordinator per local day. */
const coordinator = (date: string) => env.DAY_COORDINATOR.getByName(`${configKey}/${date}`);

/** Fills in what today's stored day lacks, or builds it; the hourly cron calls this. */
export const refreshDay = (now: Date): Promise<Day> => coordinator(localDay(now)).refresh(now.toISOString());

/** Yesterday's stored day, or null after its two-day retention. */
export async function getYesterday(now: Date = new Date()): Promise<Day | null> {
  const date = shift(localDay(now), -1);
  const day = await coordinator(date).read(date);
  return day && configured(day);
}

/** A scheduled job's KV entry, from an edge copy up to `cacheTtl` seconds old; null when KV fails. */
async function readKv<T>(key: string, cacheTtl: number): Promise<T | null> {
  try {
    return await env.DAYS.get<T>(key, { type: "json", cacheTtl });
  } catch {
    return null;
  }
}

/** The Workers cache every request shares. */
const edgeCache = () => (caches as unknown as { default: Cache }).default;

/**
 * Today, or a 503 the page can return as is. The first read of a day can fail on KV or the
 * coordinator; the next request retries.
 */
export async function todayOrUnavailable(now: Date, timing?: Timing): Promise<Today | Response> {
  try {
    return await getToday(now, timing);
  } catch (err) {
    logWarn("front page failed", { error: err });
    return new Response("Today's page is unavailable for a moment. Try again in half a minute.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "30", "cache-control": "no-store" },
    });
  }
}

/** The day's weather, cached for every page: the other pages grey their sky by its cloud cover too. */
export function readWeather(now: Date) {
  return cached(
    edgeCache(),
    // v2: forecasts carry rainStepMin
    `weather/v2/${localDay(now)}`,
    () => fetchWeather(now),
    (w) => (w ? WEATHER_LIFE : FAILED),
    waitUntil,
  );
}

/** Milliseconds per Server-Timing metric. */
export type Timing = Record<string, number>;

/**
 * A Server-Timing header value: metric names and durations only. The Workers clock advances only
 * on I/O, so CPU-bound work reads as about 0 in production; its CPU time is in the Workers logs.
 */
export const serverTiming = (timing: Timing) =>
  Object.entries(timing)
    .map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`)
    .join(", ");

/** `timing` gets `do` (the coordinator call) and `cache` (the slowest live-feed read), in ms. */
export async function getToday(now: Date = new Date(), timing?: Timing): Promise<Today> {
  const cache = edgeCache();
  const start = performance.now();
  const done =
    (name: string) =>
    <T>(value: T): T => {
      if (timing) timing[name] = Math.max(timing[name] ?? 0, performance.now() - start);
      return value;
    };
  const [day, agenda, knmiRain, weather, sea, recipes] = await Promise.all([
    coordinator(localDay(now)).day(now.toISOString()).then(done("do")),
    // the agenda job runs weekly, the KNMI nowcast job every few minutes
    (site.content.events ? readKv<Parameters<typeof withAgenda>[1]>("agenda/v1", 3600) : Promise.resolve(null)).then(
      done("cache"),
    ),
    (site.content.radar === "knmi" ? readKv("rain/v1", 300) : Promise.resolve(null)).then(done("cache")),
    readWeather(now).then(done("cache")),
    (site.content.sea
      ? cached(
          cache,
          "sea",
          () => fetchSea(),
          (x) => (x ? SEA_LIFE : FAILED),
          waitUntil,
        )
      : Promise.resolve(null)
    ).then(done("cache")),
    cached(
      cache,
      "recipes",
      () => fetchRecipes(),
      (r) => (r.length > 0 ? RECIPES_LIFE : FAILED),
      waitUntil,
    ).then(done("cache")),
  ]);
  // games are static: added here so a change to the list shows without waiting for midnight
  return {
    ...day,
    // NOTE: a day stored before the astronomy moved into the build lacks it, so it is worked out
    // per request for that day; removable once such days are past their 2-day retention.
    ...(day.planets ? {} : astronomy(day.date)),
    events: site.content.events ? withAgenda(day.events, agenda, day.date) : null,
    games,
    weather: withKnmiRain(weather, knmiRain, now),
    sea,
    recipes,
  };
}
