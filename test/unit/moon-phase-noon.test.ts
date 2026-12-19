import { expect, it, vi } from "vitest";

// UTC+14: 12:00 UTC is already 02:00 the next morning there
vi.mock("../../src/lib/config", async (original) => {
  const actual = await original<typeof import("../../src/lib/config")>();
  return {
    ...actual,
    site: {
      ...actual.site,
      location: { ...actual.site.location, latitude: 1.87, longitude: -157.43, timezone: "Pacific/Kiritimati" },
    },
  };
});

import { astronomy } from "../../src/lib/build";
import { moonAt } from "../../src/lib/sun";

it("takes the stored moon phase at local noon", () => {
  // local noon on 2026-12-24 in Kiritimati is 22:00 UTC the day before
  const noon = moonAt(new Date("2026-12-23T22:00:00Z"));
  expect(noon).not.toEqual(moonAt(new Date("2026-12-24T12:00:00Z")));
  expect(astronomy("2026-12-24").moon).toMatchObject(noon);
});
