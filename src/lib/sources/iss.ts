import { localMidnight, shift } from "../day";
import { passesFromTle } from "../iss";
import { sunTimes } from "../sun";
import { getText, safe } from "../util";

/** CelesTrak updates its elements every 2 hours and blocks clients that ask more often; the day asks once. */
const TLE_URL = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE";

/** The station's visible passes from local midnight on `date` to dawn the next morning. */
export const fetchIss = (date: string) =>
  safe("celestrak", async () =>
    passesFromTle(await getText(TLE_URL, "text/plain"), localMidnight(date), Date.parse(sunTimes(shift(date, 1)).dawn)),
  );
