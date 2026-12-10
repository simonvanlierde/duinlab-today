import { afterEach, expect, it, vi } from "vitest";
import wikipedia from "./fixtures/wikipedia.json";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

// Fixtures are dated today at any hour, so e2e and previews never wait for the feed to turn over.
it.each([
  ["a preview build", true, ""],
  ["the e2e fixture server", false, "http://localhost:4330"],
])(
  "keeps did-you-know hooks before 00:30 UTC when %s answers",
  async (_, preview, origin) => {
    vi.stubGlobal("__PREVIEW__", preview);
    vi.stubGlobal("__FIXTURE_ORIGIN__", origin);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(wikipedia)));
    const { fetchWikipedia } = await import("../../src/lib/sources/wikipedia");
    expect((await fetchWikipedia("2026-11-06", new Date("2026-11-05T23:05:00Z"))).didYouKnow).toHaveLength(2);
    // a fresh import of the source modules takes seconds on a loaded machine
  },
  20_000,
);
