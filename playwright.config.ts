import { loadSiteConfig } from "./scripts/site-config.mjs";

// the build, the fixture server and the tests all read it; the city profiles set their own
process.env.SITE_CONFIG ??= "e2e/site.toml";
// The instant the e2e build, the fixture server and the browser clock all stand at (e2e/base.ts),
// so no test depends on the real date: 21:00 in The Hague, a first quarter moon high in the
// south and Saturn up. Override it to try another day.
process.env.FIXTURE_NOW ??= "2026-12-17T20:00:00Z";
const configured = loadSiteConfig();
Object.assign(globalThis, {
  __SITE_CONFIG__: configured.site,
  __SITE_CONFIG_KEY__: configured.configKey,
});

import { defineConfig } from "@playwright/test";

const port = 4331;
const fixtures = "http://127.0.0.1:4332";

export default defineConfig({
  testDir: "e2e",
  testIgnore: "**/apod.spec.ts",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    {
      name: "phone",
      use: { browserName: "chromium", viewport: { width: 390, height: 844 } },
    },
    {
      name: "desktop",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      // canned upstream answers (e2e/fixture-server.mjs): no test depends on a live source
      command: "node e2e/fixture-server.mjs",
      url: `${fixtures}/`,
      reuseExistingServer: false,
    },
    {
      // its own KV and cache state, emptied each run: a day stored by `wrangler dev` never leaks in
      command: `rm -rf .wrangler/e2e && FIXTURE_ORIGIN=${fixtures} pnpm build && node e2e/seed-yesterday.mjs && pnpm exec wrangler dev --port ${port} --persist-to .wrangler/e2e`,
      url: `http://localhost:${port}`,
      // a reused server could be serving an older build
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
