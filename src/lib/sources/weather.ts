import { site } from "../config";
import { localDay, localMidnight, shift } from "../day";
import type { Credit, Weather } from "../types";
import { getJson, getText, safe } from "../util";

const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const rainClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: site.location.timezone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Anchor bare clocks to the feed instant before discarding elapsed intervals. */
function remainingRain(steps: Weather["rainNext2h"], anchor: Date, now: Date, interval: number): Weather["rainNext2h"] {
  if (!Number.isFinite(anchor.getTime()) || steps.length === 0 || steps.some((s) => !CLOCK.test(s.time))) return [];
  const first = steps[0];
  if (!first) return [];
  const delta = ((minutes(first.time) - minutes(rainClock.format(anchor)) + 2160) % 1440) - 720;
  if (delta < -interval || delta > 120) return [];
  const start = Math.floor(anchor.getTime() / 60_000) * 60_000 + delta * 60_000;
  const out: Weather["rainNext2h"] = [];
  for (const [i, step] of steps.entries()) {
    const at = start + i * interval * 60_000;
    // Repeated autumn clocks have no unique instant in this public HH:MM format.
    if (
      rainClock.format(at) !== step.time ||
      rainClock.format(at - 3_600_000) === step.time ||
      rainClock.format(at + 3_600_000) === step.time
    )
      return [];
    if (at + interval * 60_000 > now.getTime()) out.push(step);
  }
  return out;
}

const URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${site.location.latitude}&longitude=${site.location.longitude}` +
  "&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m" +
  "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max" +
  // 26 hours from the current one reach midnight on the longest day, when the clocks go back
  "&hourly=precipitation_probability&forecast_hours=26" +
  // 9 quarter hours, as each is stamped with its end and the first has ended: 8 are left, two hours
  `&minutely_15=precipitation&forecast_minutely_15=9&timezone=${encodeURIComponent(site.location.timezone)}&forecast_days=1`;

const AIR =
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${site.location.latitude}&longitude=${site.location.longitude}` +
  "&current=european_aqi,grass_pollen,birch_pollen,alder_pollen,ragweed_pollen,mugwort_pollen";

// Buienradar's radar nowcast: 5-minute steps for the next two hours.
const RADAR = `https://gpsgadget.buienradar.nl/data/raintext?lat=${site.location.latitude}&lon=${site.location.longitude}`;
const BUIENRADAR: Credit = {
  name: "Buienradar",
  url: "https://www.buienradar.nl/",
};
const KNMI: Credit = {
  name: "KNMI",
  url: "https://dataplatform.knmi.nl/dataset/radar-forecast-2-0",
};
const OPEN_METEO: Credit = {
  name: "Open-Meteo",
  url: "https://open-meteo.com/",
};

const WMO: Record<number, string> = {
  0: "clear sky",
  1: "mostly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "fog",
  48: "freezing fog",
  51: "light drizzle",
  53: "drizzle",
  55: "heavy drizzle",
  56: "freezing drizzle",
  57: "heavy freezing drizzle",
  61: "light rain",
  63: "rain",
  65: "heavy rain",
  66: "freezing rain",
  67: "heavy freezing rain",
  71: "light snow",
  73: "snow",
  75: "heavy snow",
  77: "snow grains",
  80: "light showers",
  81: "showers",
  82: "heavy showers",
  85: "light snow showers",
  86: "heavy snow showers",
  95: "thunderstorm",
  96: "thunderstorm with hail",
  99: "thunderstorm with heavy hail",
};

// Lower bound in km/h of Beaufort 1..12.
const BEAUFORT_FLOOR = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export const beaufort = (kmh: number) => BEAUFORT_FLOOR.filter((f) => kmh >= f).length;
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8] as string;

interface Raw {
  current: {
    temperature_2m: number;
    weather_code: number;
    cloud_cover: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
  };
  daily: {
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    uv_index_max?: (number | null)[];
  };
  /** Open-Meteo stamps each sum with the end of its 15 minutes. */
  minutely_15: { time: string[]; precipitation: number[] };
  /** Open-Meteo stamps each probability with the end of its hour. */
  hourly?: { time: string[]; precipitation_probability: (number | null)[] };
  /** The one offset every time in the answer uses, also across a clock change. */
  utc_offset_seconds: number;
}

const HOUR_MS = 3_600_000;

/** The chance of rain per hour, from the running one to the end of the local day; an hour without a number is left out. */
function rainChances({ hourly, utc_offset_seconds: offset }: Raw, fetchedAt: Date): Weather["rainChanceHourly"] {
  if (!hourly?.time) return [];
  const midnight = localMidnight(shift(localDay(fetchedAt), 1));
  return hourly.time.flatMap((time, i) => {
    const start = Date.parse(`${time}Z`) - offset * 1000 - HOUR_MS;
    const percent = hourly.precipitation_probability?.[i];
    const today = start + HOUR_MS > fetchedAt.getTime() && start < midnight;
    return today && typeof percent === "number" ? [{ start: new Date(start).toISOString(), percent }] : [];
  });
}

export function parseWeather(r: Raw, fetchedAt: Date): Weather {
  const c = r.current;
  if (r.minutely_15.time.some((t) => !/^\d{4}-\d{2}-\d{2}T/.test(t) || !CLOCK.test(t.slice(11, 16)))) {
    throw new Error("Weather feed has invalid rain times");
  }
  if (
    ![
      c.temperature_2m,
      c.weather_code,
      c.cloud_cover,
      c.wind_speed_10m,
      c.wind_direction_10m,
      r.daily.temperature_2m_max[0],
      r.daily.temperature_2m_min[0],
      r.daily.precipitation_probability_max[0],
      ...r.minutely_15.time.map((_, i) => r.minutely_15.precipitation[i]),
    ].every(Number.isFinite)
  )
    throw new Error("Weather feed has missing or invalid numbers");
  return {
    now: {
      temperatureC: c.temperature_2m,
      code: c.weather_code,
      description: WMO[c.weather_code] ?? "unsettled",
      cloudCover: c.cloud_cover,
      windKmh: c.wind_speed_10m,
      windBeaufort: beaufort(c.wind_speed_10m),
      windFrom: compass(c.wind_direction_10m),
    },
    today: {
      maxC: r.daily.temperature_2m_max[0] as number,
      minC: r.daily.temperature_2m_min[0] as number,
      rainChanceMax: r.daily.precipitation_probability_max[0] as number,
      // a missing UV index only drops the UV line, not the weather
      uvMax: Number.isFinite(r.daily.uv_index_max?.[0]) ? (r.daily.uv_index_max?.[0] as number) : null,
    },
    rainNext2h: r.minutely_15.time.flatMap((t, i) => {
      const end = Date.parse(`${t.slice(0, 16)}Z`) - r.utc_offset_seconds * 1000;
      // mm per quarter hour, as mm per hour like Buienradar's
      const mm = (r.minutely_15.precipitation[i] as number) * 4;
      return end > fetchedAt.getTime() ? [{ time: rainClock.format(end - 15 * 60_000), mm }] : [];
    }),
    rainCredit: OPEN_METEO,
    rainStepMin: 15,
    rainChanceHourly: rainChances(r, fetchedAt),
    air: null,
    fetchedAt: fetchedAt.toISOString(),
    credit: OPEN_METEO,
  };
}

/** Lines of `VVV|HH:MM`; VVV is 0-255 and mm/h = 10^((VVV-109)/32). Other lines are skipped. */
export function parseRaintext(text: string): Weather["rainNext2h"] {
  return text.split("\n").flatMap((line) => {
    const m = /^(\d{1,3})\|(\d{2}:\d{2})\s*$/.exec(line);
    if (!m || !CLOCK.test(m[2] as string) || Number(m[1]) > 255) return [];
    // rounding to 0.01 mm/h turns the scale's floor (VVV 0 is 0.0004) into a dry 0
    const mm = Math.round(10 ** ((Number(m[1]) - 109) / 32) * 100) / 100;
    return [{ time: m[2] as string, mm }];
  });
}

/** European AQI from which the air counts as poor (EAQI "poor" starts at 60). */
const AQI_POOR = 60;
// Where "high" starts, in pollen/m3: MeteoSwiss's load classes ("Threshold values for pollen
// load classes of allergenic pollen types", 2024), set for daily means; olive does not grow here.
const POLLEN = [
  ["grass", "grass_pollen", 50],
  ["birch", "birch_pollen", 70],
  ["alder", "alder_pollen", 70],
  ["mugwort", "mugwort_pollen", 15],
  ["ragweed", "ragweed_pollen", 11],
] as const;

type AirRaw = { current: Record<string, number | null> };

/** One short line when the air is poor or a pollen count is high, else null. */
export function airLine(r: AirRaw): string | null {
  const c = r.current;
  const aqi = c.european_aqi;
  const high = POLLEN.filter(([, key, limit]) => (c[key] ?? 0) >= limit).map(([name]) => name);
  const parts = [
    high.length > 0 && `${high.join(" and ").replace(/^./, (x) => x.toUpperCase())} pollen high today`,
    typeof aqi === "number" && aqi >= AQI_POOR && `Air quality poor (AQI ${Math.round(aqi)})`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Open-Meteo for the weather; the rain line from Buienradar's radar when it answers. */
export async function fetchWeather(now: Date): Promise<Weather | null> {
  const [weather, radar, air] = await Promise.all([
    safe("open-meteo", async () => parseWeather(await getJson<Raw>(URL), now)),
    site.content.radar !== "none"
      ? safe("buienradar", async () => {
          const steps = parseRaintext(await getText(RADAR, "text/plain"));
          if (steps.length === 0) throw new Error("no rain steps");
          return steps;
        })
      : Promise.resolve(null),
    // null when pollen and air are fine, the usual answer
    safe("open-meteo air", async () => airLine(await getJson<AirRaw>(AIR)), { emptyOk: true }),
  ]);
  if (!weather) return null;
  return radar ? { ...weather, rainNext2h: radar, rainCredit: BUIENRADAR, rainStepMin: 5, air } : { ...weather, air };
}

const sameSpot = (a: unknown, b: number) => typeof a === "number" && Math.abs(a - b) < 0.005;
const KNMI_MAX_AGE_MS = 45 * 60_000;
const KNMI_FUTURE_SKEW_MS = 5 * 60_000;

/**
 * Validate `rain/v1` from KV. Rejects stale feeds or any missing (`null`) cell so
 * missing radar data never turns into dry weather; returns null to fall back.
 */
export function parseKnmiRain(raw: unknown, now: Date): Weather["rainNext2h"] | null {
  if (!raw || typeof raw !== "object") return null;
  const { issuedAt, steps, lat, lon } = raw as { issuedAt?: unknown; steps?: unknown; lat?: unknown; lon?: unknown };
  // The job publishes one location; a feed for another city must not show here.
  if (!sameSpot(lat, site.location.latitude) || !sameSpot(lon, site.location.longitude)) return null;
  if (typeof issuedAt !== "string" || !Array.isArray(steps) || steps.length === 0) {
    return null;
  }
  const issued = Date.parse(issuedAt);
  if (!Number.isFinite(issued)) return null;
  const age = now.getTime() - issued;
  if (age < -KNMI_FUTURE_SKEW_MS || age > KNMI_MAX_AGE_MS) return null;

  const out: Weather["rainNext2h"] = [];
  for (const s of steps) {
    if (!s || typeof s !== "object") return null;
    const { time, mm } = s as { time?: unknown; mm?: unknown };
    if (typeof time !== "string" || !CLOCK.test(time)) return null;
    if (typeof mm !== "number" || !Number.isFinite(mm) || mm < 0) return null;
    out.push({ time, mm });
  }
  const remaining = remainingRain(out, new Date(issued), now, 5);
  return remaining.length > 0 ? remaining : null;
}

/** Prefer fresh KNMI KV nowcast over Buienradar/Open-Meteo when available. */
export function withKnmiRain(weather: Weather | null, rawRain: unknown, now: Date): Weather | null {
  if (!weather) return null;
  const steps = site.content.radar === "knmi" ? parseKnmiRain(rawRain, now) : null;
  return steps
    ? { ...weather, rainNext2h: steps, rainCredit: KNMI, rainStepMin: 5 }
    : {
        ...weather,
        rainNext2h: remainingRain(weather.rainNext2h, new Date(weather.fetchedAt), now, weather.rainStepMin),
      };
}
