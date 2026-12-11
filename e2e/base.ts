import { test as playwright } from "@playwright/test";

export { expect } from "@playwright/test";

/** The instant the e2e build renders every request at (playwright.config.ts), in epoch ms. */
export const FIXTURE_NOW = Date.parse(process.env.FIXTURE_NOW ?? "");
if (Number.isNaN(FIXTURE_NOW)) throw new Error("FIXTURE_NOW is unset: run the specs through playwright.config.ts");

/**
 * Every spec's `test`. No request leaves localhost: an unrouted image host once hung the pages
 * without JavaScript. Images get the fixture PNG, pages on other sites (the games) a stub, and
 * the rest is aborted; a test's own route runs before this one. The browser clock starts at
 * FIXTURE_NOW, on the server's day, so a page never reloads into another one.
 */
export const test = playwright.extend<{ guard: undefined }>({
  guard: [
    async ({ context }, use) => {
      await context.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => {
        const type = route.request().resourceType();
        if (type === "image") return route.fulfill({ path: "e2e/fixtures/picture.png", contentType: "image/png" });
        if (type === "document") return route.fulfill({ body: "ok" });
        return route.abort();
      });
      await context.clock.install({ time: FIXTURE_NOW });
      await use(undefined);
    },
    { auto: true },
  ],
});
