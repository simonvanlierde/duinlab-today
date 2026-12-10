import type { Page } from "@playwright/test";
import { site } from "../src/lib/config";
import { localDay } from "../src/lib/day";
import { moonNow as moonPosition, planetsAt, starNow as starPosition } from "../src/lib/moon";
import { planetPositions } from "../src/lib/planets";
import { sunAltitude } from "../src/lib/sun";
import { FIXTURE_NOW } from "./base";

const { latitude, longitude } = site.location;
const HALF_HOUR = 1800000;

export const moonNow = (at: number) => moonPosition(at, latitude, longitude);
export const starNow = (at: number) => starPosition(at, latitude, longitude);
export const sunNow = (at: number) => sunAltitude(at, latitude, longitude);
// the page's planets come from the server's fixed clock; the browser clock only turns the sky under them
const planets = planetPositions(new Date(FIXTURE_NOW));
export const planetsNow = (at: number) => planetsAt(planets, at, latitude, longitude);
/** The server's day: every e2e request renders at FIXTURE_NOW. */
export const FIXTURE_DAY = localDay(new Date(FIXTURE_NOW));

/** A time near the middle of `date` in the configured city, whatever its UTC offset. */
export function middayOf(date: string): number {
  const start = Date.parse(`${date}T00:00:00Z`) - 14 * 3600000;
  const at = Array.from({ length: 52 }, (_, i) => start + i * 3600000).filter((at) => localDay(new Date(at)) === date);
  return at[Math.floor(at.length / 2)];
}

/**
 * Pins the browser clock to the first `step` of the server's day where `pick` holds, at least an
 * hour before local midnight so a test that runs on does not reload into the next day, and
 * returns it. The server renders at FIXTURE_NOW; the boot script repaints the sky, sun, moon,
 * star and planets for the pinned time. Reduced motion keeps the orbs from gliding there from the
 * server's positions, which would stack a planet on the moon and move click targets.
 */
export async function pinSky(page: Page, pick: (at: number) => boolean, step = HALF_HOUR): Promise<number> {
  const date = FIXTURE_DAY;
  const start = Date.parse(`${date}T00:00:00Z`) - 14 * 3600000;
  const local = (at: number) => localDay(new Date(at)) === date;
  const at = Array.from({ length: (52 * 3600000) / step }, (_, i) => start + i * step)
    .filter((at) => local(at) && local(at + 2 * HALF_HOUR))
    .find(pick);
  if (at === undefined) throw new Error(`No sky time on ${date} fits this test`);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: at });
  return at;
}

/** A planet well up on the other side of the meridian from the moon (or star), so no orb can hide it. */
export function planetApart(at: number) {
  const moon = moonNow(at);
  const orb = moon.alt > -0.5 ? moon : starNow(at);
  return planetsNow(at).some(
    (p) => p.alt > 8 && Math.abs(p.h) > 20 && Math.abs(orb.h) > 20 && Math.sign(p.h) !== Math.sign(orb.h),
  );
}

/** The moon in its first or last half hour above the horizon: low at the edge of the sky. */
export function moonAtEdge(at: number) {
  return moonNow(at).alt > 2 && (moonNow(at - HALF_HOUR).alt <= 2 || moonNow(at + HALF_HOUR).alt <= 2);
}
