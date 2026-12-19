import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDay } from "../../src/lib/build";
import { localMidnight, shift } from "../../src/lib/day";
import { issLines, issPasses, MAX_TLE_AGE_MS, MIN_PEAK, parseTle, passesFromTle, visible } from "../../src/lib/iss";
import { sunAltitude, sunTimes } from "../../src/lib/sun";
import type { IssPass } from "../../src/lib/types";

// the e2e fixture: dated 2026-12-17 03:00 UTC
const TLE = readFileSync(new URL("./fixtures/iss.tle", import.meta.url), "utf8");
const EPOCH = Date.UTC(2026, 11, 17, 3);
const sat = parseTle(TLE);
if (!sat) throw new Error("fixture TLE does not parse");
const night = (date: string) => [localMidnight(date), Date.parse(sunTimes(shift(date, 1)).dawn)] as const;

describe("ISS visibility", () => {
  it.each([
    [{ elevation: 30, sun: -12, shadow: 0 }, true],
    [{ elevation: 0.1, sun: -12, shadow: 0 }, true],
    [{ elevation: 0, sun: -12, shadow: 0 }, false],
    [{ elevation: -5, sun: -12, shadow: 0 }, false],
    // darkness: the sun at least 6 degrees down
    [{ elevation: 30, sun: -6.1, shadow: 0 }, true],
    [{ elevation: 30, sun: -6, shadow: 0 }, false],
    [{ elevation: 30, sun: 10, shadow: 0 }, false],
    // sunlit: at most half the sun hidden from the station
    [{ elevation: 30, sun: -12, shadow: 0.5 }, true],
    [{ elevation: 30, sun: -12, shadow: 0.51 }, false],
    [{ elevation: 30, sun: -12, shadow: 1 }, false],
  ])("%o is visible: %s", (look, expected) => {
    expect(visible(look)).toBe(expected);
  });

  it("finds the fixture night's passes, the last one after the e2e clock", () => {
    const found = passesFromTle(TLE, ...night("2026-12-17"));
    expect(found?.epoch).toBe(new Date(EPOCH).toISOString());
    expect(found?.passes.map((p) => [p.from.slice(11, 16), p.until.slice(11, 16), p.fromDirection])).toEqual([
      ["05:52", "05:57", "south-east"],
      ["07:25", "07:34", "west"],
      ["06:39", "06:46", "south-west"],
    ]);
    expect(issLines(found?.passes ?? [], new Date("2026-12-17T20:00:00Z"))).toEqual([
      "ISS 06:39–06:46 tomorrow, from the south-west, very bright",
    ]);
    // after midnight the same pass is today's
    expect(issLines(found?.passes ?? [], new Date("2026-12-18T02:00:00Z"))).toEqual([
      "ISS 06:39–06:46, from the south-west, very bright",
    ]);
  });

  // every pass on several nights, not only the fixture's: the rules hold at both ends and the peak clears MIN_PEAK
  it.each(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"])(
    "passes on %s are visible",
    (date) => {
      for (const p of issPasses(sat, ...night(date))) {
        expect(p.maxElevation).toBeGreaterThanOrEqual(MIN_PEAK);
        for (const at of [Date.parse(p.from), Date.parse(p.until)]) {
          expect(sunAltitude(at, 52.08, 4.31)).toBeLessThan(-6);
        }
      }
    },
  );

  it("finds none on a fresh TLE when none is visible", () => {
    // daytime and the early evening of the fixture day: the station is up but never seen
    const day = localMidnight("2026-12-17");
    expect(issPasses(sat, day + 8 * 3600_000, day + 18 * 3600_000)).toEqual([]);
  });

  it.each([
    [MAX_TLE_AGE_MS - 60_000, false],
    [MAX_TLE_AGE_MS + 60_000, true],
    [-(MAX_TLE_AGE_MS + 60_000), true],
  ])("a night %i ms from the TLE epoch is stale, so not filled: %s", (offset, stale) => {
    const from = EPOCH + offset;
    expect(passesFromTle(TLE, from, from + 86400_000) === null).toBe(stale);
  });

  it("gives null for a body without element lines", () => {
    expect(passesFromTle("<html>blocked</html>", ...night("2026-12-17"))).toBeNull();
  });

  it.each([
    [-3, "very bright"],
    [-2.5, "very bright"],
    [-2.4, "bright"],
    [-1, "bright"],
    [-0.9, "visible"],
  ])("magnitude %d reads %s", (magnitude, word) => {
    const pass: IssPass = {
      from: "2026-12-17T18:42:10+01:00",
      until: "2026-12-17T18:47:40+01:00",
      fromDirection: "west",
      maxElevation: 40,
      magnitude,
    };
    expect(issLines([pass], new Date("2026-12-17T17:00:00Z"))).toEqual([`ISS 18:42–18:47, from the west, ${word}`]);
    // over at 18:47:40 local
    expect(issLines([pass], new Date("2026-12-17T17:47:41Z"))).toEqual([]);
  });
});

describe("TLE requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  // a day that stays incomplete rebuilds every 10 minutes; the TLE host is asked once in 2 hours
  it.each([
    ["fails", () => new Response("", { status: 403 }), /HTTP 403/],
    ["answers", () => new Response(TLE), null],
    ["answers with old elements", () => new Response(TLE), /over 3 days old/, "2026-12-27"],
    ["answers a page without elements", () => new Response("<html>blocked</html>"), /no element lines/],
  ])(
    "asks once in 2 hours when it %s, however often the day is rebuilt",
    async (_, answer, reason, date = "2026-12-17") => {
      const store = new Map<string, Response>();
      vi.stubGlobal("caches", {
        default: {
          match: async (r: Request) => store.get(r.url)?.clone(),
          put: async (r: Request, res: Response) => void store.set(r.url, res),
        },
      });
      let asked = 0;
      vi.stubGlobal("fetch", async (url: string) => {
        if (new URL(url).hostname !== "live.ariss.org") return new Response("", { status: 503 });
        asked++;
        return answer();
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const now = new Date(`${date}T08:00:00Z`);
      const first = await buildDay(date, now, undefined);
      await buildDay(date, new Date(now.getTime() + 10 * 60_000), undefined, { ...first, iss: null });
      expect(asked).toBe(1);
      // a failure is logged once, when ARISS is asked, not again when the cache answers with it
      const lines = warn.mock.calls.map(([line]) => line).filter((line) => line.source === "ariss");
      expect(lines).toHaveLength(reason ? 1 : 0);
      if (reason) expect(lines[0].error).toMatch(reason);
      expect(lines.every((line) => line.msg === "source failed")).toBe(true);
      warn.mockRestore();
    },
  );
});
