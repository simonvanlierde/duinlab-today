import { afterEach, describe, expect, it, vi } from "vitest";

const broken = vi.hoisted(() => ({ part: "" }));
const breakable =
  <A extends unknown[], R>(part: string, real: (...args: A) => R) =>
  (...args: A): R => {
    if (broken.part === part) throw new Error(`${part} search failed`);
    return real(...args);
  };
vi.mock("../../src/lib/moon-times", async (original) => {
  const m = await original<typeof import("../../src/lib/moon-times")>();
  return { ...m, moonTimes: breakable("moon", m.moonTimes) };
});
vi.mock("../../src/lib/occasions", async (original) => {
  const m = await original<typeof import("../../src/lib/occasions")>();
  return { ...m, occasionLine: breakable("occasion", m.occasionLine) };
});
vi.mock("../../src/lib/planets", async (original) => {
  const m = await original<typeof import("../../src/lib/planets")>();
  return { ...m, planetNights: breakable("planets", m.planetNights) };
});

const { buildDay } = await import("../../src/lib/build");

// 2026-12-24: an occasion (Christmas) is in range, so every part has something to lose
const DATE = "2026-12-24";

afterEach(() => {
  broken.part = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the day's astronomy", () => {
  it.each([
    ["moon", null],
    ["occasion", null],
    ["planets", []],
  ])("loses only the %s when its calculation throws", async (part, fallback) => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const whole = await buildDay(DATE, new Date(`${DATE}T08:00:00Z`), undefined);
    expect(whole[part as "moon"]).not.toEqual(fallback);
    broken.part = part;
    const day = await buildDay(DATE, new Date(`${DATE}T08:00:00Z`), undefined);
    expect(day[part as "moon"]).toEqual(fallback);
    for (const other of ["moon", "occasion", "planets"].filter((p) => p !== part)) {
      expect(day[other as "moon"]).toEqual(whole[other as "moon"]);
    }
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ msg: "astronomy failed", source: part, date: DATE }));
  });
});
