import { cached, edgeCache } from "../cache";
import { localMidnight, shift } from "../day";
import { MAX_TLE_AGE_MS, parseTle, passesFromTle, tleEpoch } from "../iss";
import { sunTimes } from "../sun";
import { getText, logWarn, safe } from "../util";

// ARISS republishes the station's current elements. CelesTrak never answers requests from
// Cloudflare's network (they time out), so the Worker can't use it.
const TLE_URL = "https://live.ariss.org/iss.txt";
/**
 * The elements change a few times a day at most. The answer is kept 2 hours, a failure too, so a
 * day that stays incomplete asks at most 12 times a day instead of every 10 minutes. Without an
 * edge cache the day's coordinator keeps the same spacing.
 */
export const TLE_RETRY_MS = 2 * 60 * 60 * 1000;
const TLE_LIFE = { ttl: TLE_RETRY_MS / 1000, stale: 0 };

/**
 * The elements, or null after logging why: unreachable, without element lines, or more than 3
 * days from `date`. The failure is logged here, once per request to ARISS, not on each cached read.
 */
async function tle(date: string): Promise<string | null> {
  try {
    const text = await getText(TLE_URL, "text/plain");
    const sat = parseTle(text);
    if (!sat) throw new Error("no element lines");
    const epoch = tleEpoch(sat);
    if (Math.abs(localMidnight(date) - epoch) > MAX_TLE_AGE_MS) {
      throw new Error(`elements from ${new Date(epoch).toISOString()}, over 3 days old`);
    }
    return text;
  } catch (error) {
    logWarn("source failed", { source: "ariss", error });
    return null;
  }
}

/** The station's visible passes from local midnight on `date` to dawn the next morning. */
export const fetchIss = (date: string) =>
  safe(
    "ariss",
    async () => {
      // stale is 0, so `cached` never refreshes in the background and needs no waitUntil
      const text = await cached(
        edgeCache(),
        "iss-tle",
        () => tle(date),
        () => TLE_LIFE,
        () => {},
      );
      return text === null ? null : passesFromTle(text, localMidnight(date), Date.parse(sunTimes(shift(date, 1)).dawn));
    },
    // null is a failure tle() already logged when it asked ARISS
    { emptyOk: true },
  );
