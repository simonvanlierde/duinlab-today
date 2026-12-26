// The day's data, as rendered by the page and served at /today.json. When a source fails its
// section is dropped: `didYouKnow` and `pictures` are [], and onThisDay, featured, word, quote,
// quiz, tides, events, iss, weather and sea are null. `moon` is null only when its calculation fails. Instants are ISO strings (`generatedAt` and `fetchedAt` in UTC, `sun`
// with the configured time-zone offset); `rainNext2h` times are bare HH:MM on that local clock.

import type { PictureKind } from "./picture-sources";
/** Where an item came from, shown as its credit line. */
export interface Credit {
  name: string;
  url: string;
}

export interface Picture {
  kind: PictureKind;
  title: string;
  /** Artist or photographer, when the source names one. */
  by: string | null;
  /** The work's own date as the source gives it ("1889"), not today's date. */
  date: string | null;
  imageUrl: string;
  /** Source original for closer viewing, when the source has a larger one. */
  fullImageUrl?: string;
  /** Plain-text source context, when supplied. */
  explanation?: string;
  /** More context, when the source has a separate page for it. */
  descriptionUrl?: string;
  /** A separate link to the picture's licence, when supplied. */
  licenseUrl?: string;
  /** Pixel size when the source gives it, so the page can reserve the right aspect ratio. */
  width: number | null;
  height: number | null;
  alt: string;
  /** The source's own page for the item. */
  pageUrl: string;
  credit: Credit;
}

/** One "Did you know" item. `text` starts after Wikipedia's "... that". */
export interface Fact {
  text: string;
  url: string;
  credit: Credit;
}

export interface OnThisDay {
  year: number;
  text: string;
  url: string;
  credit: Credit;
}

/** Wikipedia's featured article of the day. */
export interface Featured {
  title: string;
  /** The lead, cut to at most two sentences and about 280 characters. */
  extract: string;
  url: string;
  credit: Credit;
}

export interface Word {
  word: string;
  /** First sense only, plain text. */
  gloss: string;
  partOfSpeech: string | null;
  url: string;
  credit: Credit;
}

export interface Quote {
  /** Lines of a poem or song are separated by "\n". */
  text: string;
  author: string;
  credit: Credit;
  /** The quote's licence, when the source names one (Wikiquote: CC BY-SA 4.0). */
  license?: Credit;
}

export interface QuizQuestion {
  question: string;
  /** Shuffled once per day, the same for every visitor. */
  answers: string[];
  /** Index into `answers`. */
  correct: number;
  category: string;
  difficulty: "easy" | "medium" | "hard";
}

export interface Quiz {
  questions: QuizQuestion[];
  credit: Credit;
}

export interface Weather {
  now: {
    temperatureC: number;
    /** WMO weather code, as Open-Meteo gives it. */
    code: number;
    /** Plain words for `code` ("light rain"). */
    description: string;
    /** Percent, 0-100. Tints the sky: overcast is a greyer dawn. */
    cloudCover: number;
    windKmh: number;
    windBeaufort: number;
    /** Compass point the wind comes from ("SW"). */
    windFrom: string;
  };
  /** `uvMax` is the day's highest UV index, about midday; null when the feed leaves it out. */
  today: { maxC: number; minC: number; rainChanceMax: number; uvMax: number | null };
  /**
   * Remaining forecast intervals, `rainStepMin` minutes each. Cached forecasts may cover less
   * than two hours or be empty. `time` is the interval start as local "HH:MM", `mm` is mm/h.
   */
  rainNext2h: { time: string; mm: number }[];
  /** The source of `rainNext2h`. */
  rainCredit: Credit;
  /** Minutes per `rainNext2h` interval: 5 for KNMI and Buienradar, 15 for Open-Meteo. */
  rainStepMin: 5 | 15;
  /**
   * Open-Meteo's chance of rain (more than 0.1 mm) per hour, from the hour of the fetch to local
   * midnight. `start` is an ISO instant in UTC, `percent` 0-100. Empty when the feed leaves it out.
   */
  rainChanceHourly: { start: string; percent: number }[];
  /** "Air quality poor (AQI 64)" or "Grass pollen high today"; null when both are fine or the air feed failed. */
  air: string | null;
  /** ISO instant the forecast was fetched; weather is cached for 15 minutes. */
  fetchedAt: string;
  credit: Credit;
}

/** Instants as ISO strings with offset, for the configured location. */
export interface Sun {
  /** Civil dawn: the sun 6 degrees below the horizon. */
  dawn: string;
  sunrise: string;
  sunset: string;
  /** Civil dusk. */
  dusk: string;
}

export interface Moon {
  /** 0 new, 0.5 full, back to 1. */
  phase: number;
  /** "waxing crescent", "full moon", ... */
  name: string;
  /** Moonrise and moonset on the local day, ISO with offset; null on a day without one. */
  rise: string | null;
  set: string | null;
}

/** The line under the date: a Dutch holiday or custom, or a sky event, today or in the next 10 days. */
export interface OccasionLine {
  /** "Sint-Maarten in 5 days", "Full moon today" */
  text: string;
  /** True for a sky event, false for a holiday or custom. */
  sky: boolean;
}

/** One night's dark hours, civil dusk to dawn (ISO with offset), and the bright planets in them. */
export interface PlanetNight {
  dusk: string;
  dawn: string;
  /** Each planet that stands above 5 degrees during the night; [] when none does. */
  planets: {
    name: string;
    /** First and last 10-minute step from dusk with the planet above 5 degrees. */
    from: string;
    until: string;
    /** Compass point ("south-east") at `from`. */
    fromDirection: string;
    /** The step where it stands highest, and the compass point there. */
    highest: string;
    highestDirection: string;
  }[];
}

/** Tonight's forecast Kp, when it reaches the level at which the configured place may see aurora. */
export interface Aurora {
  /** The highest forecast Kp during the night, rounded ("7-" is 7). */
  kp: number;
  credit: Credit;
}

/** An active weather warning for the configured place. */
export interface Warning {
  severity: "Extreme" | "Severe" | "Moderate";
  /** The issuer's name for it ("Winter Storm Warning"). */
  event: string;
  /** ISO instants with offset: when it starts and ends; null when the issuer leaves one out. */
  from: string | null;
  until: string | null;
  credit: Credit;
}

/** A pass of the International Space Station that can be seen with the naked eye. */
export interface IssPass {
  /** First and last moment it is visible (ISO with offset): above the horizon, sunlit, the sky dark. */
  from: string;
  until: string;
  /** Compass point ("west") where it appears. */
  fromDirection: string;
  /** Highest elevation while visible, whole degrees; at least 10. */
  maxElevation: number;
  /** Estimated visual magnitude there; lower is brighter. */
  magnitude: number;
}

export interface Game {
  /** Stable key for localStorage. */
  id: string;
  name: string;
  url: string;
  /** One short line on what you do in it. */
  blurb: string;
}

/** A cooking site's newest recipe, linked to the source. */
export interface Recipe {
  title: string;
  url: string;
  /** The source's short name ("The Guardian", "Good Food"). */
  source: string;
}

/** High and low water at Scheveningen for one Amsterdam day. `at` is HH:MM on the Amsterdam clock. */
export interface Tides {
  events: { kind: "high" | "low"; at: string; heightCm: number | null }[];
  credit: Credit;
  /** Human page for the Scheveningen tides. */
  url: string;
}

/** Sea temperature and wave height off Scheveningen (Open-Meteo marine model, about 10 km cells). */
export interface Sea {
  temperatureC: number | null;
  waveHeightM: number | null;
  credit: Credit;
}

export interface Happening {
  name: string;
  /** YYYY-MM-DD, the configured timezone */
  day: string;
  /** HH:MM, the configured timezone; null when the event has no clock time */
  time: string | null;
  venue: string;
  url: string;
}

export interface Events {
  items: Happening[];
  url: string;
  credit: Credit;
  /** Venues whose page failed, asked again on the day's next retry; only on the stored day, not in /today.json. */
  failed?: string[];
}

export interface Today {
  /** The day in the configured timezone, YYYY-MM-DD. */
  date: string;
  /** ISO instant of the day's last build or rebuild; a day is rebuilt while a section is missing. */
  generatedAt: string;
  /** ISO instant of the last build or rebuild that changed the content; absent on a day stored before it was added. */
  changedAt?: string;
  sun: Sun;
  /** Null when its calculation failed. */
  moon: Moon | null;
  /** Null when no occasion falls in the next 10 days. */
  occasion: OccasionLine | null;
  /** The night ending on this morning, then the night starting this evening; [] when their calculation failed. */
  planets: PlanetNight[];
  /** ISS passes from local midnight to the next dawn, from a TLE of `epoch`; `passes` is [] when none is visible. Null when the orbit fetch failed or its TLE was over 3 days old. */
  iss: { epoch: string; passes: IssPass[] } | null;
  /** One per configured source, in the order of PICTURE_ORDER; [] when every source failed. */
  pictures: Picture[];
  /** Picture sources that answered with nothing usable today, so the day stops asking them; absent when there are none. */
  noPicture?: PictureKind[];
  didYouKnow: Fact[];
  onThisDay: OnThisDay | null;
  featured: Featured | null;
  word: Word | null;
  quote: Quote | null;
  quiz: Quiz | null;
  tides: Tides | null;
  events: Events | null;
  weather: Weather | null;
  /** Cached for an hour; null when the marine feed failed. */
  sea: Sea | null;
  /** Up to nine, three per site (a recipe, not a paper's story); [] when every feed failed. Cached for 3 hours. */
  recipes: Recipe[];
  games: Game[];
  /** Null on most nights: shown only when tonight's forecast Kp reaches the place's threshold. Cached for 3 hours. */
  aurora: Aurora | null;
  /** Active warnings, most severe first; [] when none, or where no source is configured. Cached for 10 minutes. */
  warnings: Warning[];
}
