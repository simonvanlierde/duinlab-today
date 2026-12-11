import { Horizon, Observer } from "astronomy-engine";
import { describe, expect, it } from "vitest";
import { bodiesAt } from "../../src/components/sky";
import { localDay } from "../../src/lib/day";
import {
  moonNow as moonAtCoordinates,
  planetsAt as planetsAtCoordinates,
  starNow as starAtCoordinates,
} from "../../src/lib/moon";
import { planetNights, planetPositions, planetsBetween, planetsTonight } from "../../src/lib/planets";
import { sunAltitude as altitudeAtCoordinates, sunTimes } from "../../src/lib/sun";

const sunAltitude = (now: number) => altitudeAtCoordinates(now, 52.08, 4.31);
const moonNow = (now: number) => moonAtCoordinates(now, 52.08, 4.31);
const starNow = (now: number) => starAtCoordinates(now, 52.08, 4.31);
const planetsAt = (planets: [string, number, number][], now: number) => planetsAtCoordinates(planets, now, 52.08, 4.31);

describe("planets", () => {
  it("the sky script's altitude agrees with astronomy-engine within a degree", () => {
    const at = new Date("2026-11-10T20:00:00Z");
    const planets = planetPositions(at);
    const mine = planetsAt(planets, at.getTime());
    for (const [i, [, ra, dec]] of planets.entries()) {
      const ref = Horizon(at, new Observer(52.08, 4.31, 0), ra / 15, dec);
      expect(Math.abs((mine[i]?.alt ?? 99) - ref.altitude)).toBeLessThan(1);
    }
  });

  it("says where and when for the night of 10 November 2026", () => {
    // Saturn rose before dusk and sets after 03:00, Jupiter rises after midnight, Mars and the morning stars come later
    const windows = planetsBetween(new Date(sunTimes("2026-11-10").dusk), new Date(sunTimes("2026-11-11").dawn));
    expect(windows.find((p) => p.name === "Saturn")?.line).toMatch(/Saturn in the south until 0[23]:\d\d/);
    expect(windows.find((p) => p.name === "Jupiter")?.line).toMatch(/Jupiter in the east from 00:\d\d/);
    expect(windows.find((p) => p.name === "Mars")?.line).toMatch(/Mars in the east from 0\d:\d\d/);
  });

  it("says all night for a planet that is up through the window", () => {
    const hour = (h: number) => new Date(Date.UTC(2026, 10, 10, h));
    expect(planetsBetween(hour(20), hour(21)).find((p) => p.name === "Saturn")?.line).toMatch(
      /Saturn in the south all night/,
    );
  });

  it("tonight starts at now once it is dark, and before dawn means the night in progress", () => {
    const nights = planetNights("2026-11-10");
    const late = planetsTonight(nights, new Date("2026-11-10T22:30:00Z"));
    // 23:30 Amsterdam: nothing can start "from" an hour that has passed
    for (const window of late) expect(window.line).not.toMatch(/from 1[89]:|from 2[01]:/);
    const early = planetsTonight(nights, new Date("2026-11-10T01:00:00Z"));
    expect(early.length).toBeGreaterThan(0);
  });

  it.each([
    "2026-11-10T01:00:00Z",
    "2026-11-10T16:00:00Z",
    "2026-11-10T20:30:00Z",
    "2026-11-10T23:30:00Z",
    "2026-11-11T03:00:00Z",
  ])("trimming the stored night to %s names the same planets and directions as working it out then", (iso) => {
    const now = new Date(iso);
    const date = localDay(now);
    const nights = planetNights(date);
    const night = now.getTime() < Date.parse(nights[0]?.dawn ?? "") ? nights[0] : nights[1];
    const fresh = planetsBetween(
      new Date(Math.max(now.getTime(), Date.parse(night?.dusk ?? ""))),
      new Date(night?.dawn ?? ""),
    );
    // The steps start at dusk instead of now, so clock times may differ by one 10-minute step, and
    // a planet that clears 5 degrees for a step or two at the night's edge may come or go.
    const brief = new Set(
      night?.planets.filter((p) => Date.parse(p.until) - Date.parse(p.from) < 30 * 60 * 1000).map((p) => p.name),
    );
    const words = (lines: { name: string; line: string }[]) =>
      lines.filter((p) => !brief.has(p.name)).map((p) => p.line.replace(/\d\d:\d\d/g, "hh:mm"));
    expect(words(planetsTonight(nights, now))).toEqual(words(fresh));
  });

  it("says from only for a planet that is not up yet, within a step of its stored rise", () => {
    const night = planetNights("2026-11-10")[1];
    const from = Date.parse(night?.planets.find((p) => p.name === "Jupiter")?.from ?? "");
    const seen = new Set<boolean>();
    for (let minutes = 1; minutes < 10; minutes++) {
      const now = new Date(from - minutes * 60_000);
      const positions = planetPositions(now);
      const [, ra, dec] = positions.find(([name]) => name === "Jupiter") ?? ["", 0, 0];
      const up = Horizon(now, new Observer(52.08, 4.31, 0), ra / 15, dec, "normal").altitude >= 5;
      seen.add(up);
      const line = planetsTonight(planetNights("2026-11-10"), now, positions).find((p) => p.name === "Jupiter")?.line;
      expect(line?.includes(" from "), `${minutes} min before`).toBe(!up);
    }
    expect([...seen].sort()).toEqual([false, true]);
  });

  it("returns no observing windows for an empty interval", () => {
    const at = new Date("2026-11-10T20:00:00Z");
    expect(planetsBetween(at, new Date(at.getTime() - 1))).toEqual([]);
  });

  it("shows planets only in the dark and above 3 degrees, placed like the stars", () => {
    const sun = sunTimes("2026-11-10");
    const planets = planetPositions(new Date("2026-11-10T20:00:00Z"));
    const at = (iso: string) => {
      const now = Date.parse(iso);
      return bodiesAt(sun, now, sunAltitude(now), moonNow, starNow, (t) => planetsAt(planets, t));
    };
    expect(at("2026-11-10T11:00:00Z").planets.some((p) => p.show)).toBe(false);
    const night = at("2026-11-10T20:00:00Z");
    const shown = night.planets.filter((p) => p.show);
    expect(shown.length).toBeGreaterThan(0);
    for (const p of shown) {
      expect(p.alt).toBeGreaterThan(3);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
    }
    expect(bodiesAt(sun, 0, -20, moonNow, starNow).planets).toEqual([]);
  });
});
