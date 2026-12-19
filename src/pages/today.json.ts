import type { APIRoute } from "astro";
import { allFailed } from "../lib/build";
import { now } from "../lib/day";
import { getToday, serverTiming, type Timing } from "../lib/today";
import { logWarn } from "../lib/util";

const CORS = { "access-control-allow-origin": "*" };

export const GET: APIRoute = async () => {
  try {
    const timing: Timing = {};
    const today = await getToday(now(), timing);
    // Warnings are the shortest-lived part (10 minutes, weather 15): reused for half that, a new
    // warning reaches the document within 15 minutes of the source.
    const age = allFailed(today) ? 60 : 300;
    return Response.json(today, {
      headers: {
        "cache-control": `public, max-age=${age}, s-maxage=${age}`,
        "server-timing": serverTiming(timing),
        ...CORS,
      },
    });
  } catch (err) {
    logWarn("today.json failed", { error: err });
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": "no-store", ...CORS } });
  }
};
