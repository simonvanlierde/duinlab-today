// Server side only, like planets.ts: the passes are searched once, when the day is built, and a
// request only drops the ones already over.
import {
  ecfToLookAngles,
  eciToEcf,
  geodeticToEcf,
  gstime,
  jday,
  propagate,
  type SatRec,
  shadowFraction,
  sunPos,
  twoline2satrec,
} from "satellite.js";
import { site } from "./config";
import { isoLocal, localDay } from "./day";
import { clock } from "./format";
import { compass } from "./planets";
import { sunAltitude } from "./sun";
import type { IssPass } from "./types";

const { latitude: LAT, longitude: LON } = site.location;
const rad = Math.PI / 180;
const HERE = { latitude: LAT * rad, longitude: LON * rad, height: 0 };
const HERE_ECF = geodeticToEcf(HERE);
/**
 * From the station's height (about 420 km) the horizon lies 20 degrees from the point under it,
 * and that point moves under 4.5 degrees a minute: the search jumps ahead while it is further.
 */
const NEAR = 22;
const DEG_PER_STEP = 4.5;
/** Low passes hide behind rooftops and haze. */
export const MIN_PEAK = 10;
const STEP_MS = 60_000;
/** A TLE this much older than the night drifts by minutes. */
export const MAX_TLE_AGE_MS = 3 * 86400_000;

/** One moment of a pass: where the station stands, and whether it can be seen. */
interface Look {
  elevation: number;
  azimuth: number;
  /** Sun's altitude for the observer, degrees. */
  sun: number;
  /** Part of the sun's disc the Earth hides from the station: 0 sunlit, 1 in full shadow. */
  shadow: number;
  rangeKm: number;
  /** Sun-station-observer angle, radians. */
  phase: number;
}

/**
 * Seen with the naked eye: above the horizon, the sky dark enough (sun 6 degrees down, civil
 * dusk) and the station itself in sunlight (at most half the sun hidden).
 */
export const visible = (l: Pick<Look, "elevation" | "sun" | "shadow">) =>
  l.elevation > 0 && l.sun < -6 && l.shadow <= 0.5;

/** The satellite record from a three-line or two-line TLE, or null when it has no element lines. */
export function parseTle(text: string): SatRec | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const one = lines.find((l) => l.startsWith("1 "));
  const two = lines.find((l) => l.startsWith("2 "));
  if (!one || !two) return null;
  const sat = twoline2satrec(one, two);
  return sat.error ? null : sat;
}

/** The TLE's epoch, in epoch ms. */
export const tleEpoch = (sat: SatRec) => (sat.jdsatepoch - 2440587.5) * 86400_000;

/** The station's position at `t` (km, Earth-fixed), with what `look` needs to finish. */
function place(sat: SatRec, t: number) {
  const at = new Date(t);
  const pv = propagate(sat, at);
  if (!pv) return null;
  const gmst = gstime(at);
  return { at, gmst, eci: pv.position, ecf: eciToEcf(pv.position, gmst) };
}

/** Degrees between the observer and the point under the station, seen from Earth's centre. */
function away(ecf: { x: number; y: number; z: number }): number {
  const dot = ecf.x * HERE_ECF.x + ecf.y * HERE_ECF.y + ecf.z * HERE_ECF.z;
  return Math.acos(dot / (Math.hypot(ecf.x, ecf.y, ecf.z) * Math.hypot(HERE_ECF.x, HERE_ECF.y, HERE_ECF.z))) / rad;
}

function look(sat: SatRec, t: number, p = place(sat, t)): Look | null {
  if (!p) return null;
  const angles = ecfToLookAngles(HERE, p.ecf);
  const { rsun } = sunPos(jday(p.at));
  const sunEcf = eciToEcf(rsun, p.gmst);
  // station to observer, and station to sun (the sun is far enough to take its direction from Earth)
  const toObs = [HERE_ECF.x - p.ecf.x, HERE_ECF.y - p.ecf.y, HERE_ECF.z - p.ecf.z];
  const dot = toObs[0] * sunEcf.x + toObs[1] * sunEcf.y + toObs[2] * sunEcf.z;
  const phase = Math.acos(dot / (Math.hypot(...toObs) * Math.hypot(sunEcf.x, sunEcf.y, sunEcf.z)));
  return {
    elevation: angles.elevation / rad,
    azimuth: angles.azimuth / rad,
    sun: sunAltitude(t, LAT, LON),
    shadow: shadowFraction(rsun, p.eci),
    rangeKm: angles.rangeSat,
    phase,
  };
}

/**
 * Estimated visual magnitude: the station's standard magnitude (-1.8 at 1000 km, half lit),
 * scaled by distance and the lit part of a diffuse sphere.
 */
export const magnitude = (rangeKm: number, phase: number) =>
  -1.8 + 5 * Math.log10(rangeKm / 1000) - 2.5 * Math.log10(Math.sin(phase) + (Math.PI - phase) * Math.cos(phase));

/** The last moment `seen` still holds, between `from` (it holds) and `to` (it doesn't), to about 2 seconds. */
function edge(from: number, to: number, seen: (t: number) => boolean): number {
  let [a, b] = [from, to];
  while (Math.abs(b - a) > 2000) {
    const mid = (a + b) / 2;
    if (seen(mid)) a = mid;
    else b = mid;
  }
  return a;
}

/**
 * Every visible pass between `from` and `to` (epoch ms) whose visible part climbs to MIN_PEAK.
 * Steps a minute at a time near the observer (a pass that reaches 10 degrees stays up for
 * several), skips the propagation while the sky is light, and refines the edges and the peak only
 * around a pass.
 */
export function issPasses(sat: SatRec, from: number, to: number): IssPass[] {
  const seen = (t: number) => {
    const l = look(sat, t);
    return !!l && visible(l);
  };
  const passes: IssPass[] = [];
  let first = 0;
  let last = 0;
  const close = () => {
    const start = edge(first, first - STEP_MS, seen);
    const end = edge(last, last + STEP_MS, seen);
    // elevation rises then falls over a pass, so a ternary search finds its top within the visible part
    const height = (t: number) => {
      const p = place(sat, t);
      return p ? ecfToLookAngles(HERE, p.ecf).elevation : -1;
    };
    let [a, b] = [start, end];
    while (b - a > 5000) {
      const m1 = a + (b - a) / 3;
      const m2 = b - (b - a) / 3;
      if (height(m1) < height(m2)) a = m1;
      else b = m2;
    }
    const peak = { l: look(sat, (a + b) / 2) };
    const begin = look(sat, start);
    if (peak.l && begin && peak.l.elevation >= MIN_PEAK) {
      passes.push({
        from: isoLocal(new Date(start)),
        until: isoLocal(new Date(end)),
        fromDirection: compass(begin.azimuth),
        maxElevation: Math.round(peak.l.elevation),
        magnitude: Number(magnitude(peak.l.rangeKm, peak.l.phase).toFixed(1)),
      });
    }
    first = 0;
  };
  for (let t = from; t <= to; ) {
    // the sun is far cheaper to place than the station: a light sky needs no propagation
    const p = sunAltitude(t, LAT, LON) < -6 ? place(sat, t) : null;
    const far = p ? away(p.ecf) - NEAR : 0;
    const l = p && far <= 0 ? look(sat, t, p) : null;
    if (l && visible(l)) {
      first ||= t;
      last = t;
    } else if (first) close();
    t += Math.max(1, Math.floor(far / DEG_PER_STEP)) * STEP_MS;
  }
  if (first) close();
  return passes;
}

/**
 * Passes from a TLE for the night `from`–`to`. Null when the TLE can't be read or is more than
 * 3 days from `from`, so the day retries the section instead of storing "no passes".
 */
export function passesFromTle(text: string, from: number, to: number): { epoch: string; passes: IssPass[] } | null {
  const sat = parseTle(text);
  if (!sat) return null;
  const epoch = tleEpoch(sat);
  if (Math.abs(from - epoch) > MAX_TLE_AGE_MS) return null;
  return { epoch: new Date(epoch).toISOString(), passes: issPasses(sat, from, to) };
}

/**
 * The passes not yet over at `now`, each as a line ("ISS 18:42–18:47, from the west, bright").
 * A pass after midnight says "tomorrow" in the evening, so 06:39 can't be read as this morning.
 */
export function issLines(passes: IssPass[], now: Date): string[] {
  const today = localDay(now);
  return passes
    .filter((p) => Date.parse(p.until) > now.getTime())
    .map((p) => {
      const glow = p.magnitude <= -2.5 ? "very bright" : p.magnitude <= -1 ? "bright" : "visible";
      const when = localDay(new Date(p.from)) > today ? " tomorrow" : "";
      return `ISS ${clock(p.from)}–${clock(p.until)}${when}, from the ${p.fromDirection}, ${glow}`;
    });
}
