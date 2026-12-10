import { afterEach, expect, it, vi } from "vitest";
import wikipedia from "./fixtures/wikipedia.json";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("cloudflare:workers");
  vi.resetModules();
});

// Fixtures are dated today at any hour, so e2e and previews never wait for the feed to turn over.
it.each([
  ["a preview build", true, undefined],
  ["the e2e fixture server", false, "http://localhost:4330"],
])("keeps did-you-know hooks before 00:30 UTC when %s answers", async (_, preview, origin) => {
  vi.stubGlobal("__PREVIEW__", preview);
  vi.doMock("cloudflare:workers", () => ({ env: { FIXTURE_ORIGIN: origin } }));
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(wikipedia)));
  const { fetchWikipedia } = await import("../../src/lib/sources/wikipedia");
  expect((await fetchWikipedia("2026-11-06", new Date("2026-11-05T23:05:00Z"))).didYouKnow).toHaveLength(2);
});
