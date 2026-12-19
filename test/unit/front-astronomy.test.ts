import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every astronomy-engine search the day's astronomy uses (moon-times.ts, sky-events.ts), counted.
const SEARCHES = [
  "SearchRiseSet",
  "SearchAltitude",
  "SearchMoonPhase",
  "Seasons",
  "SearchLunarEclipse",
  "NextLunarEclipse",
  "SearchLocalSolarEclipse",
  "NextLocalSolarEclipse",
] as const;
const searches = vi.hoisted(() => ({ count: 0 }));
vi.mock("astronomy-engine", async (importOriginal) => {
  const engine = await importOriginal<Record<string, unknown>>();
  const spied = SEARCHES.map((name) => {
    const real = engine[name] as (...args: unknown[]) => unknown;
    return [
      name,
      (...args: unknown[]) => {
        searches.count++;
        return real(...args);
      },
    ];
  });
  return { ...engine, ...Object.fromEntries(spied) };
});

const stored = vi.hoisted(() => ({ day: null as unknown }));
vi.mock("cloudflare:workers", () => ({
  env: { DAY_COORDINATOR: { getByName: () => ({ day: async () => stored.day }) }, DAYS: { get: async () => null } },
  waitUntil: () => {},
  DurableObject: class {},
}));
vi.mock("../../src/lib/cache", async (original) => ({
  ...(await original<typeof import("../../src/lib/cache")>()),
  cached: async (_c: unknown, key: string) => (key === "recipes" ? [] : null),
}));

const { buildDay } = await import("../../src/lib/build");
const { getToday } = await import("../../src/lib/today");
const { planetPositions, planetsTonight } = await import("../../src/lib/planets");
const { moonLines } = await import("../../src/lib/format");

const DATE = "2026-11-10";
/** A day as the coordinator returns it, with every source down. */
const offlineDay = async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
  return buildDay(DATE, new Date(`${DATE}T08:00:00Z`), undefined);
};

/** What index.astro works out per request: the day, the planets trimmed to now, the moon's lines. */
async function frontPage(now: Date) {
  const today = await getToday(now);
  const positions = planetPositions(now);
  return { today, tonight: planetsTonight(today.planets, now, positions), moon: moonLines(today.moon) };
}

beforeEach(() => {
  vi.stubGlobal("caches", { default: {} });
  searches.count = 0;
});

describe("the front page's astronomy", () => {
  it.each([
    ["before dawn", "2026-11-10T04:00:00Z"],
    ["in the day", "2026-11-10T12:00:00Z"],
    ["at dusk", "2026-11-10T16:30:00Z"],
    ["late, with planets past their highest", "2026-11-10T23:30:00Z"],
  ])("runs no search for a day built with it (%s)", async (_, at) => {
    stored.day = await offlineDay();
    searches.count = 0;
    const { today, tonight, moon } = await frontPage(new Date(at));
    expect(searches.count).toBe(0);
    expect(today.moon?.rise ?? today.moon?.set).toBeTruthy();
    expect(moon.map((l) => l.text)).toEqual([expect.stringMatching(/moonrise/i), expect.stringMatching(/moonset/i)]);
    expect(tonight.every((p) => p.line.startsWith(p.name))).toBe(true);
  });

  it("renders without the moon's lines when its calculation failed", async () => {
    stored.day = { ...(await offlineDay()), moon: null };
    const { moon } = await frontPage(new Date(`${DATE}T20:00:00Z`));
    expect(moon).toEqual([]);
  });

  it("is not worked out in the page itself", () => {
    const page = readFileSync("src/pages/index.astro", "utf8");
    expect(page).not.toMatch(/moonTimes|occasionLine|skyYear|planetNights|planetsBetween/);
  });
});
