import { afterEach, expect, it, vi } from "vitest";
import { allFailed, buildDay, incomplete } from "../../src/lib/build";
import { fetchEvents } from "../../src/lib/sources/events";
import { fetchWeather } from "../../src/lib/sources/weather";
import { fetchWord } from "../../src/lib/sources/wiktionary";

const DATE = "2026-11-10";
const page = (startDate: string) =>
  `<script type="application/ld+json">{"@type":"Event","name":"Show","url":"https://www.paard.nl/event/x/","startDate":"${startDate}"}</script>`;
/** Answers each host with `body`; every other host is down. */
const answer = (bodies: Record<string, string>) =>
  vi.stubGlobal("fetch", async (url: string) => {
    const body = bodies[new URL(url).host];
    return body === undefined ? new Response("", { status: 503 }) : new Response(body);
  });
const empties = (warn: { mock: { calls: unknown[][] } }) =>
  warn.mock.calls.map(([line]) => line).filter((line) => (line as { msg: string }).msg === "source empty");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// a normal answer that happens to be empty must not log on every fetch of the day
it.each([
  [
    "clean air",
    () => fetchWeather(new Date(`${DATE}T08:00:00Z`)),
    { "air-quality-api.open-meteo.com": JSON.stringify({ current: { european_aqi: 20, grass_pollen: 0 } }) },
  ],
  [
    "a week with no shows",
    () => fetchEvents(DATE),
    { "www.paard.nl": page("2026-12-20T20:00"), "theaterderegentes.nl": page("2026-12-20T20:00") },
  ],
  [
    "a word feed without the date's entry yet",
    () => fetchWord(DATE),
    { "en.wiktionary.org": "<feed><entry><id>/wotd/20261109</id></entry></feed>" },
  ],
])("logs nothing as empty for %s", async (_, fetchOne, bodies) => {
  answer(bodies);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await fetchOne();
  expect(empties(warn)).toEqual([]);
});

it("logs a page whose shape changed as empty", async () => {
  answer({ "www.paard.nl": page("2026-11-11T20:00"), "theaterderegentes.nl": "<html>a new site</html>" });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect((await fetchEvents(DATE))?.items).toHaveLength(1);
  expect(empties(warn)).toEqual([{ msg: "source empty", source: "events De Regentes" }]);
});

// a day that lacks one venue is not final, so the next rebuild asks that venue again
it("refills the events of a day built while one venue was down", async () => {
  const now = new Date(`${DATE}T08:00:00Z`);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  answer({ "www.paard.nl": page("2026-11-11T20:00") });
  const first = await buildDay(DATE, now, undefined);
  expect(first.events?.failed).toEqual(["De Regentes"]);
  // one venue's shows are enough to keep the day, and it stays open for the other
  expect(allFailed(first)).toBe(false);
  expect(incomplete(first, false)).toBe(true);
  answer({ "theaterderegentes.nl": page("2026-11-12T20:00") });
  const second = await buildDay(DATE, now, undefined, first);
  expect(second.events?.items.map((i) => i.venue)).toEqual(["Paard", "De Regentes"]);
  answer({ "theaterderegentes.nl": page("2026-11-13T20:00") });
  // complete events are kept, not fetched again
  expect((await buildDay(DATE, now, undefined, second)).events).toEqual(second.events);
});
