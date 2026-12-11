// Server side only: astronomy-engine stays out of the browser, which gets right ascension and
// declination for the day and works out altitude itself (`planetsAt` in moon.ts).
import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import { site } from "./config";
import { isoLocal, shift } from "./day";
import { clock } from "./format";
import { sunTimes } from "./sun";
import type { PlanetNight } from "./types";

const HERE = new Observer(site.location.latitude, site.location.longitude, 0);
const PLANETS = [
  ["Mercury", Body.Mercury],
  ["Venus", Body.Venus],
  ["Mars", Body.Mars],
  ["Jupiter", Body.Jupiter],
  ["Saturn", Body.Saturn],
] as const;
const DIRECTIONS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const compass = (az: number) => DIRECTIONS[Math.round(az / 45) % 8] ?? "north";
/** Low enough to count as up, high enough to clear rooftops. */
const MIN_ALT = 5;
const STEP_MS = 10 * 60 * 1000;

interface PlanetLine {
  name: string;
  line: string;
}

/** Name, right ascension (degrees, of date) and declination (degrees) of each bright planet at `at`. */
export function planetPositions(at: Date): [string, number, number][] {
  return PLANETS.map(([name, body]) => {
    const q = Equator(body, at, HERE, true, true);
    return [name, Number((q.ra * 15).toFixed(3)), Number(q.dec.toFixed(3))];
  });
}

/**
 * When each bright planet stands above 5 degrees between `from` and `to`, in 10-minute steps from
 * `from`. A planet moves under two degrees a day, so one position for the whole night is enough.
 */
export function planetNight(from: Date, to: Date): PlanetNight {
  const mid = new Date((from.getTime() + to.getTime()) / 2);
  const planets: PlanetNight["planets"] = [];
  for (const [name, ra, dec] of planetPositions(mid)) {
    let first: { at: number; az: number } | undefined;
    let top = { alt: 0, az: 0, at: 0 };
    let last = 0;
    for (let t = from.getTime(); t <= to.getTime(); t += STEP_MS) {
      const h = Horizon(new Date(t), HERE, ra / 15, dec, "normal");
      if (h.altitude < MIN_ALT) continue;
      first ??= { at: t, az: h.azimuth };
      if (h.altitude > top.alt) top = { alt: h.altitude, az: h.azimuth, at: t };
      last = t;
    }
    if (!first) continue;
    planets.push({
      name,
      from: isoLocal(new Date(first.at)),
      until: isoLocal(new Date(last)),
      fromDirection: compass(first.az),
      highest: isoLocal(new Date(top.at)),
      highestDirection: compass(top.az),
    });
  }
  return { dusk: isoLocal(from), dawn: isoLocal(to), planets };
}

/**
 * Each planet's observing sentence (e.g. "Jupiter in the east from 19:40") for what is left of
 * `night` at `now`. The direction is where the planet rises, or else where it stands highest from
 * now on. Only a planet rising within 10 minutes of now, or past its highest point, needs its
 * altitude now, from `positions` (`planetPositions`), so this never searches.
 */
export function planetLines(night: PlanetNight, now: Date, positions?: [string, number, number][]): PlanetLine[] {
  const start = Math.max(now.getTime(), Date.parse(night.dusk));
  const end = Date.parse(night.dawn);
  return night.planets.flatMap((p) => {
    const first = Date.parse(p.from);
    const last = Date.parse(p.until);
    if (last < start) return [];
    const here = () => {
      const [, ra, dec] = (positions ?? planetPositions(now)).find(([name]) => name === p.name) ?? [p.name, 0, 0];
      return Horizon(new Date(start), HERE, ra / 15, dec, "normal");
    };
    // The step before `from` was below 5 degrees. Within that step of `from` the planet may have
    // risen already, so its altitude now decides.
    const rises = first > start && (first - start >= STEP_MS || here().altitude < MIN_ALT);
    const sets = end - last >= STEP_MS;
    const when =
      rises && sets
        ? ` from ${clock(new Date(first))} until ${clock(new Date(last))}`
        : rises
          ? ` from ${clock(new Date(first))}`
          : sets
            ? ` until ${clock(new Date(last))}`
            : " all night";
    let dir = rises ? p.fromDirection : p.highestDirection;
    if (!rises && Date.parse(p.highest) < start) dir = compass(here().azimuth);
    return [{ name: p.name, line: `${p.name} in the ${dir}${when}` }];
  });
}

/** Observing sentences for the dark hours between `from` and `to`, or [] when no planet clears 5 degrees. */
export const planetsBetween = (from: Date, to: Date) => planetLines(planetNight(from, to), from);

/**
 * The dark hours (civil dusk to dawn, `sunTimes`) of the night ending on the morning of `date`
 * and of the night starting that evening.
 */
export function planetNights(date: string): PlanetNight[] {
  return [shift(date, -1), date].map((d) =>
    planetNight(new Date(sunTimes(d).dusk), new Date(sunTimes(shift(d, 1)).dawn)),
  );
}

/**
 * The bright planets over what is left of tonight (`planetNights`): the coming night in the
 * daytime or evening, the one in progress before dawn.
 */
export function planetsTonight(nights: PlanetNight[], now: Date, positions?: [string, number, number][]): PlanetLine[] {
  const [before, after] = nights;
  const night = before && now.getTime() < Date.parse(before.dawn) ? before : after;
  return night ? planetLines(night, now, positions) : [];
}
