import { cached } from "../cache";
import { localMidnight, shift } from "../day";
import { passesFromTle } from "../iss";
import { sunTimes } from "../sun";
import { getText, logWarn, safe } from "../util";

const TLE_URL = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE";
/**
 * CelesTrak updates its elements every 2 hours, refuses a repeat download inside that window and
 * blocks an IP after repeated errors. The answer is kept that long, a failure too, so a day that
 * stays incomplete never asks again sooner.
 */
const TLE_LIFE = { ttl: 2 * 60 * 60, stale: 0 };

const tle = () =>
  getText(TLE_URL, "text/plain").catch((error) => {
    logWarn("source failed", { source: "celestrak", error });
    return null;
  });

// absent outside the Worker runtime, as in most unit tests
const edgeCache = () => (globalThis as { caches?: { default?: Cache } }).caches?.default;

/** The station's visible passes from local midnight on `date` to dawn the next morning. */
export const fetchIss = (date: string) =>
  safe("celestrak", async () => {
    const cache = edgeCache();
    // stale is 0, so `cached` never refreshes in the background and needs no waitUntil
    const text = cache
      ? await cached(
          cache,
          "celestrak-tle",
          tle,
          () => TLE_LIFE,
          () => {},
        )
      : await tle();
    return text === null ? null : passesFromTle(text, localMidnight(date), Date.parse(sunTimes(shift(date, 1)).dawn));
  });
