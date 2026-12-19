import { afterEach, expect, it, vi } from "vitest";
import { buildDay, incomplete } from "../../src/lib/build";
import { localDay } from "../../src/lib/day";
import { fixtureResponse } from "../../src/lib/preview-fixtures";
import { fetchRecipes } from "../../src/lib/sources/recipes";
import { fetchSea } from "../../src/lib/sources/sea";
import { fetchWeather } from "../../src/lib/sources/weather";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Every fetch answered as a preview Worker answers it; returns the hosts that got a 404. */
function previewFetch(answer = fixtureResponse) {
  const missing = new Set<string>();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const res = answer(url);
    if (res.status === 404) missing.add(new URL(url).host);
    return res;
  });
  return missing;
}

it("answers a host without a fixture with a 404, like a source that is down", async () => {
  const res = fixtureResponse("https://unknown.example/x");
  expect(res.status).toBe(404);
});

it("answers the museum images with the fixture PNG", async () => {
  const res = fixtureResponse("https://images.metmuseum.org/CRDImages/ep/original/DP-19279-001.jpg");
  expect(res.headers.get("content-type")).toBe("image/png");
  expect([...new Uint8Array(await res.arrayBuffer()).slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
});

// A source added without a fixture would leave its section empty in every preview. The fixtures
// re-date themselves to the day they answer, so the year's edges and both clock changes are tried.
// Noon UTC: just after local midnight the did-you-know hooks are held back on purpose.
it.each(["2027-01-01", "2027-03-28", "2027-10-31", "2028-02-29", "2027-12-31"])(
  "builds a complete day from fixtures alone on %s",
  async (date) => {
    vi.setSystemTime(`${date}T12:00:00Z`);
    // a fresh module: the fixtures keep the Date.now they find when they load
    vi.resetModules();
    const missing = previewFetch((await import("../../src/lib/preview-fixtures")).fixtureResponse);
    const now = new Date();
    const day = await buildDay(localDay(now), now, "fixture");
    expect(incomplete(day, true)).toBe(false);
    expect(await fetchWeather(now)).not.toBeNull();
    expect(await fetchSea()).not.toBeNull();
    expect((await fetchRecipes()).length).toBeGreaterThan(0);
    expect([...missing]).toEqual([]);
  },
);
