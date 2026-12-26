import { site } from "./config";
// Plain text for the page: times, dates and the weather and sun lines.
import { localDay, shift } from "./day";
import { sunPasses, sunTimes } from "./sun";
import type { Aurora, Moon, Sun, Today, Warning, Weather } from "./types";

const TZ = site.location.timezone;

/** "HH:MM" on the configured local clock, from an ISO instant or a Date. */
export function clock(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** "Friday 6 November 2026" from a YYYY-MM-DD day. */
export function longDate(day: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date(`${day}T12:00:00Z`))
    .replace(",", "");
}

const BEAUFORT = [
  "calm",
  "light air",
  "light breeze",
  "gentle breeze",
  "moderate breeze",
  "fresh breeze",
  "strong breeze",
  "near gale",
  "gale",
  "strong gale",
  "storm",
  "violent storm",
  "hurricane",
];

const COMPASS: Record<string, string> = {
  N: "north",
  NE: "north-east",
  E: "east",
  SE: "south-east",
  S: "south",
  SW: "south-west",
  W: "west",
  NW: "north-west",
};

export function windLine(w: Weather["now"]): string {
  const from = COMPASS[w.windFrom] ?? w.windFrom;
  const name = BEAUFORT[Math.min(12, Math.max(0, w.windBeaufort))];
  return `Wind from the ${from}, force ${w.windBeaufort} (${name}), ${Math.round(site.units.wind === "mph" ? w.windKmh / 1.609344 : w.windKmh)} ${site.units.wind === "mph" ? "mph" : "km/h"}`;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Minutes without rain that count as dry: a shorter break is not worth going out for. */
const DRY_MIN = 15;

/**
 * The nowcast in one line: "Rain now, dry from 08:40", "Rain now, dry 08:05 to 08:20" when it
 * rains again after that, "Rain expected around 10:15" or "No rain expected through 12:05". `steps` have no gaps: remainingRain drops a list with one.
 */
export function rainLine(steps: Weather["rainNext2h"], now: Date, interval = 5): string {
  const last = steps.at(-1);
  if (!last) return "";
  const first = steps[0];
  const age = first ? (minutes(clock(now)) - minutes(first.time) + 1440) % 1440 : interval;
  if ((first?.mm ?? 0) > 0 && age < interval) {
    const run = DRY_MIN / interval;
    const dry = steps.find((_, i) => i + run <= steps.length && steps.slice(i, i + run).every((s) => s.mm <= 0));
    if (!dry) return "Rain now";
    const again = steps.slice(steps.indexOf(dry)).find((s) => s.mm > 0);
    return again ? `Rain now, dry ${dry.time} to ${again.time}` : `Rain now, dry from ${dry.time}`;
  }
  const wet = steps.find((s) => s.mm > 0);
  if (wet) return `Rain expected around ${wet.time}`;
  const end = (minutes(last.time) + interval) % 1440;
  return `No rain expected through ${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** Percent from which rain counts as likely. */
const RAIN_LIKELY = 60;

/**
 * "Rain likely from about 16:00": the first likely hour today after the nowcast. Null when no
 * hour is likely, and when the nowcast has rain in it, unless rainLine calls it dry from some time
 * on: any other line about rain is warning enough. An hour the nowcast covers for more than half is left to the nowcast.
 */
export function laterRainLine(
  {
    rainNext2h: steps,
    rainStepMin,
    rainChanceHourly,
  }: Pick<Weather, "rainNext2h" | "rainStepMin" | "rainChanceHourly">,
  now: Date,
): string | null {
  if (steps.some((s) => s.mm > 0) && !rainLine(steps, now, rainStepMin).includes("dry from")) return null;
  // minutes from now to the first step, negative once it runs, also across midnight
  const wait = steps[0] ? ((minutes(steps[0].time) - minutes(clock(now)) + 2160) % 1440) - 720 : 0;
  const end = Math.floor(now.getTime() / 60_000) * 60_000 + (wait + steps.length * rainStepMin) * 60_000;
  const hour = rainChanceHourly.find((h) => h.percent >= RAIN_LIKELY && Date.parse(h.start) + 30 * 60_000 >= end);
  return hour ? `Rain likely from about ${clock(new Date(Math.max(Date.parse(hour.start), end)))}` : null;
}

/** "9 h 18 min of daylight, 3 min less than yesterday": the day's length and its change. */
export function daylight(today: Sun, yesterday: Sun): string {
  const len = (s: Sun) => Date.parse(s.sunset) - Date.parse(s.sunrise);
  const mins = Math.round(len(today) / 60000);
  const delta = Math.round((len(today) - len(yesterday)) / 60000);
  const change = delta === 0 ? "" : `, ${Math.abs(delta)} min ${delta < 0 ? "less" : "more"} than yesterday`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min of daylight${change}`;
}

/** The almanac's lines and the end-of-paper sunrise, for the day `day`. */
export function sunLines(day: Pick<Today, "date" | "sun">) {
  return {
    sunrise: clock(day.sun.sunrise),
    sunset: clock(day.sun.sunset),
    golden: clock(sunPasses(day.date, 6, false)),
    daylight: daylight(day.sun, sunTimes(shift(day.date, -1))),
    nextSunrise: clock(sunTimes(shift(day.date, 1)).sunrise),
  };
}

/**
 * The almanac's moonrise and moonset lines, each with its local time, or none at all when the
 * day's moon calculation failed: "No moonrise today" would then be a guess.
 */
export function moonLines(moon: Moon | null): { text: string; at: string | null }[] {
  if (!moon) return [];
  return [
    moon.rise ? { text: "Moonrise", at: clock(moon.rise) } : { text: "No moonrise today", at: null },
    moon.set ? { text: "Moonset", at: clock(moon.set) } : { text: "No moonset today", at: null },
  ];
}

/** "Today", "Tomorrow" or the short weekday ("Thu") of `day`, seen from `today` (both YYYY-MM-DD). */
export function weekday(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === shift(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
  }).format(new Date(`${day}T12:00:00Z`));
}

/** Rounded temperature for display; the public JSON keeps Celsius. */
export const temperature = (celsius: number, digits = 0) =>
  Number((site.units.temperature === "fahrenheit" ? (celsius * 9) / 5 + 32 : celsius).toFixed(digits));
export const temperatureUnit = site.units.temperature === "fahrenheit" ? "°F" : "°C";

/** WHO's UV index scale calls 6 and above "high": the first level that asks for sun protection. */
const UV_HIGH = 6;

/** "UV 7 at midday: sunscreen weather", or null below UV_HIGH, without a reading, or after `sunset`. */
export function uvLine(uvMax: number | null, sunset: string, now: Date): string | null {
  if (uvMax === null || now.getTime() >= Date.parse(sunset)) return null;
  const uv = Math.round(uvMax);
  return uv >= UV_HIGH ? `UV ${uv} at midday: sunscreen weather` : null;
}

/** "Aurora possible tonight: Kp 7 forecast, look north after dark". */
export const auroraLine = (aurora: Aurora) =>
  `Aurora possible tonight: Kp ${aurora.kp} forecast, look ${site.location.latitude < 0 ? "south" : "north"} after dark`;

/** "Severe: Winter Storm Warning until Fri 18:00", with "from" when it has not started yet. */
export function warningLine(w: Warning, now: Date): string {
  const today = localDay(now);
  const when = (at: string) => {
    const day = localDay(new Date(at));
    return day === today ? clock(at) : `${weekday(day, today).replace("Tomorrow", "tomorrow")} ${clock(at)}`;
  };
  const from = w.from && Date.parse(w.from) > now.getTime() ? ` from ${when(w.from)}` : "";
  return `${w.severity}: ${w.event}${from}${w.until ? ` until ${when(w.until)}` : ""}`;
}
