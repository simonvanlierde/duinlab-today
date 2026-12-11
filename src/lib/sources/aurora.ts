import { site } from "../config";
import type { Aurora, Credit, PlanetNight } from "../types";
import { getJson, safe } from "../util";

/** NOAA SWPC's planetary Kp: three days observed, then three days forecast, in 3-hour bins (UTC). */
export const KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json";
const SWPC: Credit = { name: "NOAA SWPC", url: "https://www.swpc.noaa.gov/products/3-day-forecast" };
const BIN_MS = 3 * 3_600_000;
const rad = Math.PI / 180;

/** Geomagnetic latitude in degrees from a centred dipole; its north pole sat near 80.7° N, 72.7° W in the 2020s (IGRF). */
export function geomagneticLatitude(lat: number, lon: number): number {
  const [pLat, pLon] = [80.7 * rad, -72.7 * rad];
  const s = Math.sin(lat * rad) * Math.sin(pLat) + Math.cos(lat * rad) * Math.cos(pLat) * Math.cos(lon * rad - pLon);
  return Math.asin(s) / rad;
}

/**
 * The Kp at which aurora may be seen at this geomagnetic latitude, or null where even Kp 9
 * rarely reaches. From NOAA's Space Weather Scales: aurora "seen as low as" 60° geomagnetic
 * latitude at G1 (Kp 5), 55° at G2 (Kp 6), 50° at G3 (Kp 7), 45° at G4 (Kp 8) and 40° at G5 (Kp 9).
 * Higher latitudes see it at quieter Kp too, but Kp 5 keeps the line for nights worth a look.
 */
export function kpNeeded(geomagLat: number): number | null {
  const lat = Math.abs(geomagLat);
  const kp = [60, 55, 50, 45, 40].findIndex((edge) => lat >= edge);
  return kp === -1 ? null : kp + 5;
}

/** The configured place's Kp threshold; null means the aurora line never shows and SWPC is never asked. */
export const KP_NEEDED = kpNeeded(geomagneticLatitude(site.location.latitude, site.location.longitude));

/** One 3-hour bin: its start in epoch ms and its Kp. */
export type KpBin = [start: number, kp: number];

/** SWPC's rows (`time_tag` is UTC without a zone) as bins; rows without a number are skipped. */
export function parseKp(rows: unknown): KpBin[] {
  if (!Array.isArray(rows)) throw new Error("Kp feed is not a list");
  return rows.flatMap((row) => {
    const { time_tag: tag, kp } = (row ?? {}) as { time_tag?: unknown; kp?: unknown };
    const start = typeof tag === "string" ? Date.parse(`${tag}Z`) : Number.NaN;
    return Number.isFinite(start) && typeof kp === "number" && Number.isFinite(kp) ? [[start, kp] as KpBin] : [];
  });
}

export const fetchKp = () =>
  safe("swpc kp", async () => {
    const bins = parseKp(await getJson(KP_URL));
    return bins.length > 0 ? bins : null;
  });

/**
 * The aurora line's data when the night that has not ended yet reaches `needed`, else null.
 * Kp comes in thirds (6.67 is "7-"); NOAA counts 7- as Kp 7, so the bin's Kp is rounded.
 */
export function auroraTonight(
  bins: KpBin[] | null,
  nights: PlanetNight[],
  now: Date,
  needed: number | null = KP_NEEDED,
): Aurora | null {
  const night = nights.find((n) => Date.parse(n.dawn) > now.getTime());
  if (!bins || !night || needed === null) return null;
  const [dusk, dawn] = [Date.parse(night.dusk), Date.parse(night.dawn)];
  // bins already over don't count: at 04:00 an evening storm is past
  const from = Math.max(dusk, now.getTime());
  const kp = Math.max(...bins.filter(([start]) => start < dawn && start + BIN_MS > from).map(([, k]) => Math.round(k)));
  return kp >= needed ? { kp, credit: SWPC } : null;
}
