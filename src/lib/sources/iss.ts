import { cached } from "../cache";
import { localMidnight, shift } from "../day";
import { passesFromTle } from "../iss";
import { sunTimes } from "../sun";
import { getText, logWarn, safe } from "../util";

// ARISS republishes the station's current elements. CelesTrak never answers requests from
// Cloudflare's network (they time out), so the Worker can't use it.
const TLE_URL = "https://live.ariss.org/iss.txt";
/**
 * The elements change a few times a day at most. The answer is kept 2 hours, a failure too, so a
 * day that stays incomplete asks at most 12 times a day instead of every 10 minutes.
 */
const TLE_LIFE = { ttl: 2 * 60 * 60, stale: 0 };

const tle = () =>
  getText(TLE_URL, "text/plain").catch((error) => {
    logWarn("source failed", { source: "ariss", error });
    return null;
  });

// absent outside the Worker runtime, as in most unit tests
const edgeCache = () => (globalThis as { caches?: { default?: Cache } }).caches?.default;

/** The station's visible passes from local midnight on `date` to dawn the next morning. */
export const fetchIss = (date: string) =>
  safe("ariss", async () => {
    const cache = edgeCache();
    // stale is 0, so `cached` never refreshes in the background and needs no waitUntil
    const text = cache
      ? await cached(
          cache,
          "iss-tle",
          tle,
          () => TLE_LIFE,
          () => {},
        )
      : await tle();
    return text === null ? null : passesFromTle(text, localMidnight(date), Date.parse(sunTimes(shift(date, 1)).dawn));
  });
