import { describe, expect, it } from "vitest";
import { auroraLine, uvLine, warningLine } from "../../src/lib/format";
import { auroraTonight, geomagneticLatitude, type KpBin, kpNeeded, parseKp } from "../../src/lib/sources/aurora";
import { activeWarnings, parseNwsAlerts } from "../../src/lib/sources/warnings";
import { parseWeather } from "../../src/lib/sources/weather";
import type { PlanetNight, Warning } from "../../src/lib/types";
import meteo from "./fixtures/open-meteo.json";

it("sends northern readers north for the aurora", () => {
  expect(auroraLine).toBe("Aurora possible tonight if the sky is clear: look north after dark");
});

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
