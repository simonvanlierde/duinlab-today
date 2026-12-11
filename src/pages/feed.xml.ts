import type { APIRoute } from "astro";
import { allFailed } from "../lib/build";
import { atomFeed } from "../lib/feed";
import { getDays } from "../lib/today";
import { logWarn } from "../lib/util";

export const GET: APIRoute = async () => {
  try {
    const days = await getDays();
    // like /today.json: a day with every source failed is retried soon
    const age = allFailed(days[0]) ? 60 : 300;
    return new Response(atomFeed(days), {
      headers: {
        "content-type": "application/atom+xml; charset=utf-8",
        "cache-control": `public, max-age=${age}, s-maxage=${age}`,
      },
    });
  } catch (err) {
    logWarn("feed.xml failed", { error: err });
    return new Response("unavailable", { status: 503, headers: { "cache-control": "no-store", "retry-after": "30" } });
  }
};
