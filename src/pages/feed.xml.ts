import type { APIRoute } from "astro";
import { atomFeed } from "../lib/feed";
import { getDays } from "../lib/today";
import { logWarn } from "../lib/util";

export const GET: APIRoute = async () => {
  try {
    return new Response(atomFeed(await getDays()), {
      headers: {
        "content-type": "application/atom+xml; charset=utf-8",
        // like /today.json; the entries change at most a few times a day
        "cache-control": "public, max-age=300, s-maxage=300",
      },
    });
  } catch (err) {
    logWarn("feed.xml failed", { error: err });
    return new Response("unavailable", { status: 503, headers: { "cache-control": "no-store", "retry-after": "30" } });
  }
};
