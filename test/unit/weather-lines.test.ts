import { describe, expect, it, vi } from "vitest";
import { localDay } from "../../src/lib/day";
import { rainLine, uvLine, warningLine } from "../../src/lib/format";
import { auroraTonight, geomagneticLatitude, type KpBin, kpNeeded, parseKp } from "../../src/lib/sources/aurora";
import { activeWarnings, parseNwsAlerts } from "../../src/lib/sources/warnings";
import { fetchWeather, parseWeather, withKnmiRain } from "../../src/lib/sources/weather";
import type { PlanetNight, Warning } from "../../src/lib/types";
import meteo from "./fixtures/open-meteo.json";

describe("UV line", () => {
  it.each([
    [null, null],
    [5.4, null],
    [5.5, "UV 6 at midday: sunscreen weather"],
    [6, "UV 6 at midday: sunscreen weather"],
    [9.2, "UV 9 at midday: sunscreen weather"],
  ])("UV max %s gives %s", (uv, line) => {
    expect(uvLine(uv, "2026-06-21T20:00:00Z", new Date("2026-06-21T12:00:00Z"))).toBe(line);
  });

  it.each([
    ["2026-06-21T19:59:59Z", "UV 7 at midday: sunscreen weather"],
    ["2026-06-21T20:00:00Z", null],
    ["2026-06-21T23:00:00Z", null],
  ])("at %s, with sunset at 20:00Z, gives %s", (now, line) => {
    expect(uvLine(7, "2026-06-21T20:00:00Z", new Date(now))).toBe(line);
  });

  it("reads the day's UV max, and keeps the weather when it is missing", () => {
    expect(parseWeather(meteo, new Date()).today.uvMax).toBe(6.6);
    const without = structuredClone(meteo);
    without.daily.uv_index_max = [];
    expect(parseWeather(without, new Date()).today.uvMax).toBeNull();
  });
});

describe("quarter-hour rain", () => {
  /** Open-Meteo's answer at `now`: 9 stamps from the running quarter, wet at the stamps in `wet`. */
  const answer = (now: string, offset: number, wet: string[]) => {
    const first = Math.floor(Date.parse(now) / 900_000) * 900_000 + offset * 1000;
    const time = Array.from({ length: 9 }, (_, i) => new Date(first + i * 900_000).toISOString().slice(0, 16));
    const precipitation = time.map((t) => (wet.includes(t.slice(11)) ? 0.5 : 0));
    return { ...meteo, utc_offset_seconds: offset, minutely_15: { time, precipitation } };
  };
  const line = (now: string, offset: number, wet: string[]) => {
    const w = withKnmiRain(parseWeather(answer(now, offset, wet), new Date(now)), null, new Date(now));
    return w && rainLine(w.rainNext2h, new Date(now), w.rainStepMin);
  };

  it("starts each step before its stamp and drops the one that has ended", () => {
    const now = "2026-11-06T09:05:00Z";
    const steps = parseWeather(answer(now, 3600, ["10:15"]), new Date(now)).rainNext2h;
    expect(steps).toHaveLength(8);
    expect(steps[0]).toEqual({ time: "10:00", mm: 2 });
    expect(steps.at(-1)).toEqual({ time: "11:45", mm: 0 });
  });

  it.each([
    ["the quarter that just ended", ["10:00"], "No rain expected through 12:00"],
    ["the running quarter", ["10:15"], "Rain now, dry from 10:15"],
    ["a coming quarter", ["11:00"], "Rain expected around 10:45"],
  ])("reads rain in %s", (_, wet, expected) => {
    expect(line("2026-11-06T09:05:00Z", 3600, wet)).toBe(expected);
  });

  it("gives the wall clock on the day the clocks go forward", () => {
    // the answer keeps the winter offset, so its 03:15 is 04:15 on the wall
    expect(line("2026-03-29T02:05:00Z", 3600, ["03:15"])).toBe("Rain now, dry from 04:15");
  });
});

describe("chance of rain per hour", () => {
  it("starts each hour before its stamp, from the running hour, and stops at local midnight", () => {
    // the fixture's stamps run from 21:00 to 01:00 in The Hague, each at the end of its hour
    expect(parseWeather(meteo, new Date("2026-11-06T20:20:00Z")).rainChanceHourly).toEqual([
      { start: "2026-11-06T20:00:00.000Z", percent: 3 },
      { start: "2026-11-06T21:00:00.000Z", percent: 10 },
      { start: "2026-11-06T22:00:00.000Z", percent: 65 },
    ]);
  });

  // Open-Meteo gives all times of an answer one offset, so on these days its clock and the wall clock differ
  it.each([
    ["spring", "2026-03-28T23:05:00Z", 3600, 23],
    ["autumn", "2026-10-24T22:05:00Z", 7200, 25],
  ])("covers the whole day when the clocks change in %s", (_, now, offset, hours) => {
    const first = Math.floor(Date.parse(now) / 3_600_000) * 3_600_000 + offset * 1000;
    const time = Array.from({ length: 26 }, (_, i) => new Date(first + i * 3_600_000).toISOString().slice(0, 16));
    const day = parseWeather(
      { ...meteo, utc_offset_seconds: offset, hourly: { time, precipitation_probability: time.map(() => 50) } },
      new Date(now),
    ).rainChanceHourly;
    expect(day).toHaveLength(hours);
    expect(localDay(new Date(day.at(-1)?.start ?? 0))).toBe(localDay(new Date(now)));
  });

  it.each([
    ["no hourly part", { hourly: undefined }, 0],
    ["an unreadable offset", { utc_offset_seconds: Number.NaN }, 0],
    ["an hour without a number", { hourly: { ...meteo.hourly, precipitation_probability: [0, null, 10] } }, 1],
  ])("keeps the weather with %s", (_, change, hours) => {
    const weather = parseWeather({ ...meteo, ...change }, new Date("2026-11-06T20:20:00Z"));
    expect(weather.now.temperatureC).toBe(4.6);
    expect(weather.rainChanceHourly).toHaveLength(hours);
  });

  it("asks for the chances in the forecast request itself", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return Response.json(meteo);
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await fetchWeather(new Date("2026-11-06T20:20:00Z"));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    const forecast = asked.filter((url) => url.startsWith("https://api.open-meteo.com/"));
    expect(forecast).toHaveLength(1);
    const asks = new URL(forecast[0] as string).searchParams;
    expect(asks.get("hourly")).toBe("precipitation_probability");
    // the first of the nine has ended, which leaves two hours
    expect(asks.get("forecast_minutely_15")).toBe("9");
  });
});

describe("aurora line", () => {
  it.each([
    ["The Hague", 52.08, 4.31, 7],
    ["Utrecht", 52.09, 5.12, 7],
    ["Evanston", 42.05, -87.69, 7],
    ["Edinburgh", 55.95, -3.19, 6],
    ["Madrid", 40.42, -3.7, 9],
    ["Singapore", 1.35, 103.82, null],
    ["Hobart", -42.88, 147.33, 8],
  ])("%s needs Kp %s", (_place, lat, lon, kp) => {
    expect(kpNeeded(geomagneticLatitude(lat, lon))).toBe(kp);
  });

  it.each([
    [60, 5],
    [59.99, 6],
    [50, 7],
    [49.99, 8],
    [40, 9],
    [39.99, null],
    [-50, 7],
  ])("geomagnetic latitude %s needs Kp %s", (lat, kp) => {
    expect(kpNeeded(lat)).toBe(kp);
  });

  const night: PlanetNight = { dusk: "2026-12-11T17:30:00Z", dawn: "2026-12-12T07:30:00Z", planets: [] };
  const last: PlanetNight = { dusk: "2026-12-10T17:30:00Z", dawn: "2026-12-11T07:30:00Z", planets: [] };
  const bins = (kp: number, at = "2026-12-11T21:00:00Z"): KpBin[] => [
    [Date.parse("2026-12-11T12:00:00Z"), 8],
    [Date.parse(at), kp],
    [Date.parse("2026-12-12T09:00:00Z"), 9],
  ];
  const noon = new Date("2026-12-11T12:00:00Z");

  it.each([
    [6.33, null],
    [6.67, 7],
    [7.33, 7],
    [8, 8],
  ])("tonight's Kp %s at a Kp 7 place gives %s", (kp, shown) => {
    expect(auroraTonight(bins(kp), [last, night], noon, 7)?.kp ?? null).toBe(shown);
  });

  it("leaves out tonight's bins that are already over", () => {
    const storm: KpBin[] = [
      [Date.parse("2026-12-11T21:00:00Z"), 7],
      [Date.parse("2026-12-12T00:00:00Z"), 3],
      [Date.parse("2026-12-12T03:00:00Z"), 3],
    ];
    expect(auroraTonight(storm, [last, night], new Date("2026-12-11T23:59:00Z"), 7)?.kp).toBe(7);
    expect(auroraTonight(storm, [last, night], new Date("2026-12-12T00:00:00Z"), 7)).toBeNull();
    expect(auroraTonight(storm, [last, night], new Date("2026-12-12T04:00:00Z"), 7)).toBeNull();
  });

  it("counts a bin that starts before dusk and runs into the night", () => {
    expect(auroraTonight(bins(7, "2026-12-11T15:00:00Z"), [last, night], noon, 7)?.kp).toBe(7);
  });

  it("reads last night's bins before its dawn, and nothing where the threshold is out of reach", () => {
    const early = new Date("2026-12-11T05:00:00Z");
    const lastNight: KpBin[] = [[Date.parse("2026-12-11T03:00:00Z"), 7]];
    expect(auroraTonight(lastNight, [last, night], early, 7)?.kp).toBe(7);
    expect(auroraTonight(lastNight, [last, night], noon, 7)).toBeNull();
    expect(auroraTonight(bins(9), [last, night], noon, null)).toBeNull();
    expect(auroraTonight(null, [last, night], noon, 7)).toBeNull();
  });

  it("parses SWPC rows as UTC and skips rows without a Kp", () => {
    expect(
      parseKp([
        { time_tag: "2026-12-11T21:00:00", kp: 6.67, observed: "predicted", noaa_scale: "G3" },
        { time_tag: "2026-12-12T00:00:00", kp: null, observed: "predicted", noaa_scale: null },
        { time_tag: "not a time", kp: 3 },
      ]),
    ).toEqual([[Date.parse("2026-12-11T21:00:00Z"), 6.67]]);
    expect(() => parseKp({ error: "down" })).toThrow();
  });
});

describe("weather warning line", () => {
  const feature = (properties: Record<string, unknown>) => ({ type: "Feature", properties });
  const base = {
    event: "Winter Storm Warning",
    severity: "Severe",
    messageType: "Alert",
    onset: "2026-12-11T06:00:00-06:00",
    ends: "2026-12-12T18:00:00-06:00",
    expires: "2026-12-11T15:00:00-06:00",
  };

  it.each([
    ["Extreme", true],
    ["Severe", true],
    ["Moderate", true],
    ["Minor", false],
    ["Unknown", false],
  ])("keeps a %s alert: %s", (severity, kept) => {
    expect(parseNwsAlerts({ features: [feature({ ...base, severity })] })).toHaveLength(kept ? 1 : 0);
  });

  it("drops cancellations, sorts by severity then start, and keeps one per event", () => {
    const warnings = parseNwsAlerts({
      features: [
        feature({ ...base, event: "Wind Advisory", severity: "Moderate" }),
        feature({ ...base, messageType: "Cancel" }),
        feature({ ...base, event: "Flood Warning", onset: "2026-12-11T09:00:00-06:00" }),
        feature({ ...base, onset: "2026-12-11T12:00:00-06:00" }),
        feature(base),
      ],
    });
    expect(warnings.map((w) => [w.event, w.from])).toEqual([
      ["Winter Storm Warning", base.onset],
      ["Flood Warning", "2026-12-11T09:00:00-06:00"],
      ["Wind Advisory", base.onset],
    ]);
    expect(() => parseNwsAlerts({ title: "error" })).toThrow();
  });

  it("takes the end from ends only, never the message expiry, and keeps an open-ended warning", () => {
    const [w] = parseNwsAlerts({ features: [feature({ ...base, ends: null })] }) as [Warning];
    expect(w.until).toBeNull();
    // past the message's expires (21:00Z): the hazard goes on until a fetch no longer lists it
    expect(activeWarnings([w], new Date("2026-12-11T22:00:00Z"))).toHaveLength(1);
    expect(warningLine(w, new Date("2026-12-11T14:00:00Z"))).toBe("Severe: Winter Storm Warning");
  });

  it("drops a cached warning once it has ended", () => {
    const [w] = parseNwsAlerts({ features: [feature(base)] }) as [Warning];
    // it ends at 2026-12-13T00:00Z
    expect(activeWarnings([w], new Date("2026-12-12T23:59:00Z"))).toHaveLength(1);
    expect(activeWarnings([w], new Date("2026-12-13T00:00:00Z"))).toHaveLength(0);
    expect(activeWarnings(null, new Date())).toEqual([]);
  });

  it.each([
    // the unit tests run on The Hague's clock
    ["2026-12-11T14:00:00Z", "Severe: Winter Storm Warning until Sun 01:00"],
    ["2026-12-11T10:00:00Z", "Severe: Winter Storm Warning from 13:00 until Sun 01:00"],
    ["2026-12-12T12:00:00Z", "Severe: Winter Storm Warning until tomorrow 01:00"],
  ])("at %s reads %s", (now, line) => {
    const [w] = parseNwsAlerts({ features: [feature(base)] }) as [Warning];
    expect(warningLine(w, new Date(now))).toBe(line);
  });
});
