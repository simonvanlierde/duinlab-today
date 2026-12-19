import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildDay, configured, type Day, incomplete } from "../../src/lib/build";
import { localDay } from "../../src/lib/day";
import { fixtureResponse } from "../../src/lib/preview-fixtures";
import { fetchAic } from "../../src/lib/sources/pictures/aic";
import { fetchApod } from "../../src/lib/sources/pictures/apod";
import { fetchCleveland } from "../../src/lib/sources/pictures/cleveland";
import { fetchMet } from "../../src/lib/sources/pictures/met";
import { fetchRijks } from "../../src/lib/sources/pictures/rijks";
import { fetchSmk } from "../../src/lib/sources/pictures/smk";
import { fetchWellcome } from "../../src/lib/sources/pictures/wellcome";

// noon UTC: just after local midnight the did-you-know hooks are held back on purpose
const NOW = new Date(`${localDay(new Date())}T12:00:00Z`);
const DATE = localDay(NOW);
const CLEVELAND = "openaccess-api.clevelandart.org";

/** Fixtures for every host, with Cleveland's windows answered by `windows`; counts Cleveland's requests. */
function answer(windows: () => Response) {
  const asked = { cleveland: 0 };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const u = new URL(url);
    if (u.host !== CLEVELAND) return fixtureResponse(url);
    asked.cleveland++;
    return u.searchParams.has("skip") ? windows() : fixtureResponse(url);
  });
  return asked;
}
const noneUsable = () => Response.json({ data: [] });
const down = () => new Response("", { status: 503 });
const empties = (warn: { mock: { calls: unknown[][] } }) =>
  warn.mock.calls.map(([line]) => line).filter((line) => (line as { msg: string }).msg === "source empty");

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("settles a source that answered with nothing usable: logged once, never asked again that day", async () => {
  const asked = answer(noneUsable);
  const first = await buildDay(DATE, NOW, "fixture");
  expect(first.noPicture).toEqual(["cleveland"]);
  expect(asked.cleveland).toBe(4); // the count, then three windows
  expect(incomplete(first, true)).toBe(false);
  asked.cleveland = 0;
  const second = await buildDay(DATE, NOW, "fixture", first);
  expect(asked.cleveland).toBe(0);
  expect(second.noPicture).toEqual(["cleveland"]);
  expect(empties(warn)).toEqual([{ msg: "source empty", source: "cleveland" }]);
});

it("keeps retrying a source that failed", async () => {
  const asked = answer(down);
  const first = await buildDay(DATE, NOW, "fixture");
  expect(first.noPicture).toBeUndefined();
  expect(incomplete(first, true)).toBe(true);
  asked.cleveland = 0;
  await buildDay(DATE, NOW, "fixture", first);
  expect(asked.cleveland).toBe(2); // the count, then the first window, which fails again
});

it("treats a day stored before noPicture existed as before: its missing source is asked again", async () => {
  answer(noneUsable);
  const { noPicture: _, ...stored } = await buildDay(DATE, NOW, "fixture");
  expect(incomplete(stored as Day, true)).toBe(true);
  const asked = answer(() => fixtureResponse(`https://${CLEVELAND}/api/artworks/?skip=0`));
  const rebuilt = await buildDay(DATE, NOW, "fixture", stored as Day);
  expect(asked.cleveland).toBeGreaterThan(0);
  expect(rebuilt.pictures.map((p) => p.kind)).toContain("cleveland");
});

/** NASA's feed with today's entry, a video with no still; `published` false leaves only yesterday's. */
const apodFeed = (published = true) =>
  `<rss><channel><item><title>A film</title><pubDate>${new Date(
    `${published ? DATE : "2000-01-01"}T05:05:00Z`,
  ).toUTCString()}</pubDate><link>https://science.nasa.gov/apod/</link></item></channel></rss>`;
/** The API answers `body`; NASA's feed answers `feed`, or fails when it is null. */
const apodAnswer = (body: object, feed: string | null = apodFeed()) =>
  vi.stubGlobal("fetch", async (url: string) => {
    const host = new URL(url).host;
    if (host === "api.nasa.gov") return Response.json(body);
    if (host === "science.nasa.gov" && feed !== null) return new Response(feed);
    return new Response("", { status: 404 });
  });

it("settles APOD when today's entry is a video without a thumbnail, not before NASA publishes it", async () => {
  const video = { title: "A film", media_type: "video", url: "https://www.youtube.com/embed/x", date: DATE };
  apodAnswer(video);
  expect(await fetchApod(DATE, "k")).toBe("none");
  apodAnswer({ ...video, media_type: "other", url: undefined });
  expect(await fetchApod(DATE, "k")).toBe("none");
  // the feed failed: a retry may find a still in it
  apodAnswer(video, null);
  expect(await fetchApod(DATE, "k")).toBeNull();
  // the feed has no entry for today yet: it may bring a still when it does
  apodAnswer(video, apodFeed(false));
  expect(await fetchApod(DATE, "k")).toBeNull();
  // a video whose thumbnail is the site logo is a fault, not a day without a still
  apodAnswer({ ...video, thumbnail_url: "https://apod.nasa.gov/nasa-logo.svg" });
  expect(await fetchApod(DATE, "k")).toBeNull();
  // yesterday's entry: today's is not out yet
  apodAnswer({ ...video, date: "2000-01-01" });
  expect(await fetchApod(DATE, "k")).toBeNull();
  // the site logo in place of the picture is a fault the feed may cover later
  apodAnswer({ ...video, media_type: "image", url: "https://apod.nasa.gov/nasa-logo.svg" });
  expect(await fetchApod(DATE, "k")).toBeNull();
});

/**
 * Fixtures, with every object request of a one-by-one picker answered unusable, the first one
 * failing when `failFirst`; the Met's search lists two objects per window. Counts object requests.
 */
function objectsUnusable(isObject: (u: URL) => boolean, failFirst: boolean) {
  const asked = { objects: 0 };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const u = new URL(url);
    if (u.host === "collectionapi.metmuseum.org" && u.pathname.includes("/search"))
      return Response.json({ total: 1000, objectIDs: [1, 2] });
    if (!isObject(u)) return fixtureResponse(url);
    asked.objects++;
    return failFirst && asked.objects === 1 ? new Response("", { status: 403 }) : Response.json({});
  });
  return asked;
}
const isMetObject = (u: URL) => u.pathname.includes("/objects/");
const isRijksObject = (u: URL) => u.host === "id.rijksmuseum.nl";

it.each([
  ["met", fetchMet, isMetObject],
  ["rijks", fetchRijks, isRijksObject],
] as const)(
  "does not settle %s when one object request failed among unusable answers",
  async (_, fetchOne, isObject) => {
    objectsUnusable(isObject, false);
    expect(await fetchOne(DATE)).toBe("none");
    objectsUnusable(isObject, true);
    expect(await fetchOne(DATE)).toBeNull();
  },
);

it("asks the Met again on the next build after a window with a failed object request", async () => {
  objectsUnusable(isMetObject, true);
  const first = await buildDay(DATE, NOW, "fixture");
  expect(first.noPicture).toBeUndefined();
  expect(incomplete(first, true)).toBe(true);
  const asked = objectsUnusable(isMetObject, false);
  const second = await buildDay(DATE, NOW, "fixture", first);
  expect(asked.objects).toBeGreaterThan(0);
  expect(second.noPicture).toEqual(["met"]);
});

// each picker's window request, and its real empty answer
it.each([
  ["aic", fetchAic, (u: URL) => u.host === "api.artic.edu", { data: [] }],
  ["cleveland", fetchCleveland, (u: URL) => u.host === CLEVELAND && u.searchParams.has("skip"), { data: [] }],
  ["smk", fetchSmk, (u: URL) => u.host === "api.smk.dk" && u.searchParams.has("offset"), { items: [] }],
  [
    "wellcome",
    fetchWellcome,
    (u: URL) => u.host === "api.wellcomecollection.org" && u.searchParams.get("page") !== "1",
    { results: [] },
  ],
  ["rijks", fetchRijks, (u: URL) => u.host === "data.rijksmuseum.nl", { orderedItems: [] }],
] as const)("does not settle %s on a window answered with another shape", async (_, fetchOne, isWindow, empty) => {
  const windows = (body: object) =>
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      return isWindow(new URL(url)) ? Response.json(body) : fixtureResponse(url);
    });
  windows(empty);
  expect(await fetchOne(DATE)).toBe("none");
  windows({ error: "busy" });
  expect(await fetchOne(DATE)).toBeNull();
});

it("keeps only configured picture sources in noPicture, and drops it when none is left", async () => {
  answer(noneUsable);
  const day = await buildDay(DATE, NOW, "fixture");
  // The Hague leaves out SMK
  expect(configured({ ...day, noPicture: ["smk", "met"] }).noPicture).toEqual(["met"]);
  expect(configured({ ...day, noPicture: ["smk"] })).not.toHaveProperty("noPicture");
});

it.each([
  [404, "none"],
  [403, null],
] as const)("counts a Met object that answers %i as unusable only for a 404", async (status, result) => {
  objectsUnusable(isMetObject, false);
  const unusable = globalThis.fetch;
  let objects = 0;
  vi.stubGlobal("fetch", async (url: string) =>
    isMetObject(new URL(url)) && objects++ === 0 ? new Response("", { status }) : unusable(url),
  );
  expect(await fetchMet(DATE)).toBe(result);
});

it("counts a Rijksmuseum item without an https id as answered and unusable", async () => {
  objectsUnusable(isRijksObject, false);
  const unusable = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string) =>
    new URL(url).host === "data.rijksmuseum.nl"
      ? Response.json({
          orderedItems: [{ id: "http://id.rijksmuseum.nl/1" }, {}, { id: "https://id.rijksmuseum.nl/2" }],
        })
      : unusable(url),
  );
  expect(await fetchRijks(DATE)).toBe("none");
});
