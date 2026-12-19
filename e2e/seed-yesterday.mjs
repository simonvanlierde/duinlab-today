// Stores a day for yesterday in the e2e KV, so /yesterday has something to show.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { loadSiteConfig } from "../scripts/site-config.mjs";

const { site, configKey } = loadSiteConfig();
// the e2e build's fixed clock (playwright.config.ts)
const now = process.env.FIXTURE_NOW ? new Date(process.env.FIXTURE_NOW) : new Date();
const localDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: site.location.timezone }).format(now);
const shift = (date, n) => {
  const at = new Date(`${date}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + n);
  return at.toISOString().slice(0, 10);
};

const date = shift(localDay(), -1);
const credit = { name: "Wikipedia", url: "https://en.wikipedia.org/" };
const day = {
  date,
  generatedAt: now.toISOString(),
  sun: {
    dawn: `${date}T07:58:00+01:00`,
    sunrise: `${date}T08:38:00+01:00`,
    sunset: `${date}T16:28:00+01:00`,
    dusk: `${date}T17:08:00+01:00`,
  },
  moon: { phase: 0.6, name: "waning gibbous" },
  planets: [],
  pictures: [
    {
      kind: "met",
      imageUrl: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-42549-001.jpg",
      pageUrl: "https://www.metmuseum.org/art/collection/search/436535",
      title: "Wheat Field with Cypresses",
      alt: "Wheat Field with Cypresses, by Vincent van Gogh",
      by: "Vincent van Gogh",
      date: null,
      width: null,
      height: null,
      credit: {
        name: "The Metropolitan Museum of Art",
        url: "https://www.metmuseum.org/",
      },
    },
  ],
  didYouKnow: [
    {
      text: "moss grows on the north side",
      url: "https://en.wikipedia.org/wiki/Moss",
      credit,
    },
    {
      text: "the dunes at Meijendel hold part of the region's drinking water",
      url: "https://en.wikipedia.org/wiki/Meijendel",
      credit,
    },
  ],
  onThisDay: {
    year: 1901,
    text: "The first Nobel Prizes were awarded in Stockholm.",
    url: "https://en.wikipedia.org/wiki/Nobel_Prize",
    credit,
  },
  featured: {
    title: "Ada Lovelace",
    extract:
      "Ada Lovelace was an English mathematician and writer, chiefly known for her work on the Analytical Engine.",
    url: "https://en.wikipedia.org/wiki/Ada_Lovelace",
    credit,
  },
  word: {
    word: "dune",
    gloss: "A ridge or hill of sand piled up by the wind.",
    partOfSpeech: "noun",
    url: "https://en.wiktionary.org/wiki/dune",
    credit: { name: "Wiktionary", url: "https://en.wiktionary.org/" },
  },
  quote: { text: "Yesterday's quote.", author: "Ada Lovelace", credit },
  quiz: {
    questions: [
      {
        question: "Which planet is red?",
        answers: ["Venus", "Mars", "Jupiter"],
        correct: 1,
        category: "Science & Nature",
        difficulty: "easy",
      },
      {
        question: "Which gas do plants take in from the air?",
        answers: ["Oxygen", "Carbon dioxide", "Nitrogen", "Helium"],
        correct: 1,
        category: "Science & Nature",
        difficulty: "easy",
      },
      {
        question: "How many legs does a spider have?",
        answers: ["Six", "Eight", "Ten", "Twelve"],
        correct: 1,
        category: "Animals",
        difficulty: "easy",
      },
    ],
    credit: { name: "Open Trivia DB", url: "https://opentdb.com/" },
  },
  tides: null,
  events: null,
  weather: null,
  sea: null,
  recipes: [],
  games: [],
};
const file = ".wrangler/yesterday.json";
writeFileSync(file, JSON.stringify(day));
execFileSync(
  "pnpm",
  [
    "exec",
    "wrangler",
    "kv",
    "key",
    "put",
    `day/v3/${configKey}/${date}`,
    "--path",
    file,
    "--binding",
    "DAYS",
    "--local",
    "--persist-to",
    ".wrangler/e2e",
  ],
  { stdio: "inherit" },
);
