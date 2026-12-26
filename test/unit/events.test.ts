import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchEvents,
  PAARD,
  parseEvents as parse,
  previewEvents,
  REGENTES,
  titleCase,
  withAgenda,
} from "../../src/lib/sources/events";
import type { Events } from "../../src/lib/types";
import paard from "./fixtures/paard.html?raw";
import regentes from "./fixtures/regentes.html?raw";

const parseEvents = (html: string, date: string) => parse(html, date, PAARD);

const page = (...blocks: string[]) => blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join("");
const ev = (name: string, startDate: string, extra = "") =>
  `{"@type":"Event","name":"${name}","url":"https://www.paard.nl/event/x/","startDate":"${startDate}"${extra}}`;

describe("parseEvents", () => {
  it.each(["Beyoncé", "Beyonc&eacute;", "Beyonc&#233;", "Beyonc&#xE9;"])(
    "decodes an event name before title casing: %s",
    (name) => {
      expect(parseEvents(page(ev(name, "2026-11-11T20:00")), "2026-11-10")?.items[0]?.name).toBe("Beyoncé");
    },
  );

  it.each([{ items: {} }, { items: [null] }, { items: [{ start: "2026-11-11" }] }])(
    "ignores malformed agenda data %j",
    (agenda) => {
      const existing = parseEvents(paard, "2026-11-10");
      expect(withAgenda(existing, agenda as never, "2026-11-10")?.items).toEqual(existing?.items);
    },
  );
  it("takes the next week of shows, sorted", () => {
    const r = parseEvents(paard, "2026-11-10");
    expect(r?.items.length).toBeGreaterThan(5);
    const days = r?.items.map((i) => i.day) ?? [];
    expect(days).toEqual([...days].sort());
    expect(days.every((d) => d >= "2026-11-10" && d <= "2026-11-16")).toBe(true);
    expect(r?.items[0]).toMatchObject({
      day: "2026-11-10",
      time: "19:20",
      name: "Takuya Kuroda",
    });
    expect(r?.url).toBe("https://www.paard.nl/event/");
  });

  it("skips cancelled shows, decodes entities, drops events outside the window", () => {
    const r = parseEvents(paard, "2026-11-10");
    expect(r?.items.some((i) => i.name.includes("geannuleerd"))).toBe(false);
    const wide = parseEvents(paard, "2026-11-12");
    expect(wide?.items.every((i) => !i.name.includes("&#"))).toBe(true);
    expect(parseEvents(page(ev("Late", "2026-11-17T20:00")), "2026-11-10")?.items).toEqual([]);
    expect(parseEvents(page(ev("Past", "2026-11-09T20:00")), "2026-11-10")?.items).toEqual([]);
  });

  it("handles @graph, arrays and single objects, and https urls only", () => {
    const html = page(
      `{"@graph":[${ev("A", "2026-11-11T20:00")}]}`,
      `[${ev("B", "2026-11-12T20:00")}]`,
      ev("C", "2026-11-13T20:00").replace("https:", "http:"),
      ev("D &#038; E", "2026-11-14T19:00"),
    );
    expect(parseEvents(html, "2026-11-10")?.items.map((i) => i.name)).toEqual(["A", "B", "D & E"]);
  });

  it("converts an explicit offset to Amsterdam time", () => {
    const r = parseEvents(page(ev("Z", "2026-11-11T23:30:00Z")), "2026-11-10");
    expect(r?.items[0]).toMatchObject({ day: "2026-11-12", time: "00:30" });
  });

  it("skips a malformed block without losing the rest", () => {
    const r = parseEvents(page("{not json", ev("Ok", "2026-11-11T20:00")), "2026-11-10");
    expect(r?.items.map((i) => i.name)).toEqual(["Ok"]);
  });

  it("returns null when the page lists no shows, and no items for a week without any", () => {
    expect(parseEvents("<html></html>", "2026-11-10")).toBeNull();
    expect(parseEvents(page('{"@type":"WebPage"}'), "2026-11-10")).toBeNull();
    expect(parseEvents(paard, "2027-07-01")?.items).toEqual([]);
  });
});

describe("two venues", () => {
  const DATE = "2027-01-09";
  const paardPage = page(ev("Show", "2027-01-11T20:00"));
  /** Answers each venue's host, null for one that is down; returns the hosts asked. */
  const answer = (bodies: Record<string, string | null>) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const { host } = new URL(url);
      asked.push(host);
      const body = bodies[host];
      return body ? new Response(body) : new Response("", { status: 503 });
    });
    return asked;
  };
  const P = "www.paard.nl";
  const R = "theaterderegentes.nl";
  const names = (e: Events | null) => e?.items.map((i) => `${i.venue}: ${i.name}`);
  const SHOWS = [
    "De Regentes: Van Water naar Theater",
    "De Regentes: Ukkieconcert 1+",
    "De Regentes: Bluesclub: King of the World",
  ];

  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("reads De Regentes' week, without the school programme that started in October", () => {
    const r = parse(regentes, DATE, REGENTES);
    expect(names(r)).toEqual(SHOWS);
    expect(r?.items[0]).toEqual({
      name: "Van Water naar Theater",
      day: "2027-01-10",
      time: "11:00",
      venue: "De Regentes",
      url: "https://theaterderegentes.nl/event/van-water-naar-theater/",
    });
  });

  it("joins the venues with one request each, and credits both", async () => {
    const asked = answer({ [P]: paardPage, [R]: regentes });
    const events = await fetchEvents(DATE);
    expect(asked).toEqual([P, R]);
    expect(events).not.toHaveProperty("failed");
    const shown = withAgenda(events, null, DATE);
    expect(names(shown)).toEqual([SHOWS[0], "Paard: Show", SHOWS[1], SHOWS[2]]);
    expect(shown?.credit.name).toBe("De Regentes, Paard");
  });

  it.each([
    ["Paard", { [P]: null, [R]: regentes }, SHOWS, P],
    ["De Regentes", { [P]: paardPage, [R]: null }, ["Paard: Show"], R],
    ["De Regentes, with a page of another shape,", { [P]: paardPage, [R]: "<html></html>" }, ["Paard: Show"], R],
  ])("keeps the other venue when %s fails, and asks only the failed one again", async (_, bodies, kept, down) => {
    answer(bodies);
    const first = await fetchEvents(DATE);
    expect(names(first)).toEqual(kept);
    expect(first?.failed).toHaveLength(1);
    // the failed list stays out of /today.json
    expect(withAgenda(first, null, DATE)).not.toHaveProperty("failed");

    const stillDown = answer({});
    expect(await fetchEvents(DATE, first)).toEqual(first);
    expect(stillDown).toEqual([down]);

    const asked = answer({ [P]: paardPage, [R]: regentes });
    const second = await fetchEvents(DATE, first);
    expect(asked).toEqual([down]);
    expect(names(second)?.sort()).toEqual([...SHOWS, "Paard: Show"].sort());
    expect(second).not.toHaveProperty("failed");
  });

  it.each([
    ["both at once", [{ [P]: paardPage, [R]: regentes }]],
    ["De Regentes first", [{ [P]: null, [R]: regentes }, { [P]: paardPage }]],
    ["Paard first", [{ [P]: paardPage, [R]: null }, { [R]: regentes }]],
  ])("links Paard, first in the list, when the venues answered %s", async (_, tries) => {
    let events: Events | null = null;
    for (const bodies of tries) {
      answer(bodies);
      events = await fetchEvents(DATE, events);
    }
    expect(events?.items).toHaveLength(4);
    expect(events).toMatchObject({ url: PAARD.agenda, credit: { name: "Paard", url: PAARD.agenda } });
  });

  it.each([
    ["Paard, De Regentes", { [P]: paardPage, [R]: regentes }],
    ["De Regentes", { [P]: null, [R]: regentes }],
  ])("credits %s in a week without shows, not a venue that failed", async (credit, bodies) => {
    answer(bodies);
    const quiet = "2027-06-01";
    expect(withAgenda(await fetchEvents(quiet), null, quiet)).toMatchObject({ items: [], credit: { name: credit } });
  });

  it("is null when both fail", async () => {
    answer({});
    expect(await fetchEvents(DATE)).toBeNull();
  });
});

describe("titleCase", () => {
  it("title-cases names in capitals and leaves mixed case alone", () => {
    expect(titleCase("MACY GRAY")).toBe("Macy Gray");
    expect(titleCase("QUEEN’S PLEASURE")).toBe("Queen’s Pleasure");
    expect(titleCase("HAAGSCH COLLEGE: MINDER TELEFOON")).toBe("Haagsch College: Minder Telefoon");
    expect(titleCase("SEA-FOAM (LIVE)")).toBe("Sea-Foam (Live)");
    expect(titleCase("Paardcafé: Club Pony!")).toBe("Paardcafé: Club Pony!");
  });
});

describe("withAgenda", () => {
  const paard = {
    items: [
      {
        name: "Show",
        day: "2026-11-12",
        time: "20:00",
        venue: "Paard",
        url: "https://www.paard.nl/event/show",
      },
    ],
    url: "https://www.paard.nl/event/",
    credit: { name: "Paard", url: "https://www.paard.nl/event/" },
  };
  const item = (start: string, time: string | null, venue = "Amare") => ({
    venue,
    name: `${venue} ${start}`,
    url: `https://www.amare.nl/en/agenda/${start}`,
    start,
    time,
    end: null,
  });

  it("adds this week's agenda items in time order and credits each venue", () => {
    const r = withAgenda(paard, { items: [item("2026-11-11", "19:00"), item("2026-11-30", "19:00")] }, "2026-11-10");
    expect(r?.items.map((i) => i.venue)).toEqual(["Amare", "Paard"]);
    expect(r?.credit.name).toBe("Amare, Paard");
  });

  it("keeps Paard alone when the agenda is missing, and the agenda alone when Paard failed", () => {
    expect(withAgenda(paard, null, "2026-11-10")).toEqual(paard);
    expect(withAgenda(null, { items: [item("2026-11-10", null)] }, "2026-11-10")?.items).toHaveLength(1);
    expect(withAgenda(null, { items: [item("2026-11-30", null)] }, "2026-11-10")).toBeNull();
  });

  it.each([
    ["Paard", true],
    ["PAARD", true],
    ["Poppodium Paard", true],
    ["De Regentes", true],
    ["Theater De Regentes", true],
    ["Theatre De Regentes ", true],
    ["De Nieuwe Regentes", true],
    ["Paardcafé", false],
    ["Paardenmarkt", false],
    ["Regentessekerk", false],
    ["Café De Regentes", false],
    ["Theatre Branoul", false],
    ["Amare", false],
  ])("lists a show at %s once: dropped from the agenda is %s", (venue, dropped) => {
    const agenda = { items: [item("2026-11-11", "19:00", venue)] };
    expect(withAgenda(paard, agenda, "2026-11-10")?.items).toHaveLength(dropped ? 1 : 2);
    // no venue answered, so the agenda is all there is
    expect(withAgenda(null, agenda, "2026-11-10")?.items).toHaveLength(1);
  });

  it("keeps the agenda's items for a venue whose own page failed", () => {
    const agenda = { items: [item("2026-11-11", "19:00", "De Regentes"), item("2026-11-11", "20:00", "Paard")] };
    const r = withAgenda({ ...paard, failed: ["De Regentes"] }, agenda, "2026-11-10");
    expect(r?.items.map((i) => i.venue)).toEqual(["De Regentes", "Paard"]);
    expect(r?.items[1]?.url).toBe("https://www.paard.nl/event/show");
  });

  it("previews two per site and keeps the remaining events", () => {
    const many = ["2026-11-10", "2026-11-11", "2026-11-12"].map((d, n) => ({
      ...item(d, "09:00", `Venue ${n}`),
      url: `https://denhaag.com/en/agenda/${d}`,
    }));
    const r = withAgenda(paard, { items: many }, "2026-11-10");
    expect(r?.items.map((i) => i.venue)).toEqual(["Venue 0", "Venue 1", "Venue 2", "Paard"]);
    expect(previewEvents(r?.items ?? []).map((i) => i.venue)).toEqual(["Venue 0", "Venue 1", "Paard"]);
    // the credit names the sites, not the dozens of venues DenHaag.com lists
    expect(r?.credit.name).toBe("DenHaag.com, Paard");
  });
});

describe("agenda exclusions", () => {
  it("removes excluded venues before choosing the preview", () => {
    const venues = [
      "Palace Noordeinde",
      "Paleis Noordeinde",
      "Namuso Gallery",
      "Laan van Meerdervoort 7B",
      "Pulchri Studio",
      "Amare",
    ];
    const items = venues.map((venue) => ({
      venue,
      name: "Exhibition",
      url: "https://denhaag.com/en/agenda/exhibition",
      start: "2026-11-10",
      time: null,
      end: null,
    }));
    expect(withAgenda(null, { items }, "2026-11-10")?.items.map((i) => i.venue)).toEqual(["Amare"]);
  });
  it("keeps more events available beyond the preview", () => {
    const items = Array.from({ length: 9 }, (_, n) => ({
      venue: "Amare",
      name: `Show ${n}`,
      url: `https://www.amare.nl/en/agenda/${n}`,
      start: "2026-11-10",
      time: null,
      end: null,
    }));
    expect(withAgenda(null, { items }, "2026-11-10")?.items).toHaveLength(9);
  });
});
