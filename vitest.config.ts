import { defineConfig } from "vitest/config";
import { loadSiteConfig } from "./scripts/site-config.mjs";

const { site, configKey } = loadSiteConfig();

export default defineConfig({
  define: {
    __SITE_CONFIG__: JSON.stringify(site),
    __SITE_CONFIG_KEY__: JSON.stringify(configKey),
    __PREVIEW__: "false",
    __FIXTURE_ORIGIN__: '""',
    __FIXTURE_NOW__: "0",
  },
  test: {
    include: ["test/unit/**/*.test.ts"],
    // the astronomy searches take seconds on a loaded machine; 5 s timed out there
    testTimeout: 20_000,
    // every source file, so one no test loads counts as uncovered instead of missing
    coverage: {
      include: ["src/**/*.ts", "scripts/**"],
      // tests run it from its toString(), which coverage cannot map back to the file
      exclude: ["src/components/boot.ts"],
      // just under what the suite measures: a change that drops coverage fails `pnpm run coverage`
      thresholds: { lines: 80, branches: 78 },
    },
  },
});
