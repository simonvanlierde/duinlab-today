import { describe, expect, it } from "vitest";
import { allPlayed, isoLocal, localDay, localMidnight, shift, streak } from "../../src/lib/day";

describe("localDay", () => {
  it("turns over at Amsterdam midnight, not UTC midnight", () => {
    expect(localDay(new Date("2026-11-06T22:59:00Z"))).toBe("2026-11-06");
    expect(localDay(new Date("2026-11-06T23:00:00Z"))).toBe("2026-11-07");
    // summer time: midnight is 22:00 UTC
    expect(localDay(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });
});

describe("localMidnight", () => {
  it.each([
    ["Europe/Amsterdam", "2026-03-29", "2026-03-29T00:00:00+01:00"],
    // the spring-forward day is over: the next midnight is on summer time
    ["Europe/Amsterdam", "2026-03-30", "2026-03-30T00:00:00+02:00"],
    ["Europe/Amsterdam", "2026-10-25", "2026-10-25T00:00:00+02:00"],
    // the clocks jump from 00:00 to 01:00, so the day starts at 01:00
    ["Atlantic/Azores", "2026-03-29", "2026-03-29T01:00:00+00:00"],
    ["America/Santiago", "2026-09-06", "2026-09-06T01:00:00-03:00"],
  ])("finds the start of the day in %s on %s", (timezone, day, start) => {
    expect(localMidnight(day, timezone)).toBe(Date.parse(start));
    expect(localDay(new Date(Date.parse(start) - 1), timezone)).toBe(shift(day, -1));
  });
});

describe("shift", () => {
  it("crosses month, year and clock-change boundaries", () => {
    expect(shift("2026-11-01", -1)).toBe("2026-10-31");
    expect(shift("2026-12-31", 1)).toBe("2027-01-01");
    expect(shift("2026-03-29", 1)).toBe("2026-03-30");
    expect(shift("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("isoLocal", () => {
  it("writes the local offset of the date", () => {
    expect(isoLocal(new Date("2026-11-06T06:46:12Z"))).toBe("2026-11-06T07:46:12+01:00");
    expect(isoLocal(new Date("2026-07-01T03:20:00Z"))).toBe("2026-07-01T05:20:00+02:00");
  });
});

describe("streak", () => {
  const on =
    (...days: string[]) =>
    (d: string) =>
      days.includes(d);
  it("counts back from today, or from yesterday while today is still open", () => {
    expect(streak(on("2026-11-05", "2026-11-06"), "2026-11-06")).toBe(2);
    expect(streak(on("2026-11-04", "2026-11-05"), "2026-11-06")).toBe(2);
    expect(streak(on("2026-11-04", "2026-11-06"), "2026-11-06")).toBe(1);
    expect(streak(on("2026-11-04"), "2026-11-06")).toBe(0);
    expect(streak(on(), "2026-11-06")).toBe(0);
  });
});

describe("allPlayed", () => {
  it("needs every game played on that day, and at least one game", () => {
    const day = "2026-11-06";
    expect(allPlayed(["a", "b"], { a: [day], b: ["2026-11-05", day] }, day)).toBe(true);
    expect(allPlayed(["a", "b"], { a: [day], b: ["2026-11-05"] }, day)).toBe(false);
    expect(allPlayed(["a", "b"], { a: [day] }, day)).toBe(false);
    expect(allPlayed([], {}, day)).toBe(false);
  });
});

it("uses the configured city clock across US and European clock changes", () => {
  expect(localDay(new Date("2026-11-07T05:59:00Z"), "America/Chicago")).toBe("2026-11-06");
  expect(localDay(new Date("2026-11-07T06:00:00Z"), "America/Chicago")).toBe("2026-11-07");
  expect(isoLocal(new Date("2026-03-08T08:00:00Z"), "America/Chicago")).toBe("2026-03-08T03:00:00-05:00");
  expect(isoLocal(new Date("2026-03-08T08:00:00Z"), "Europe/Amsterdam")).toBe("2026-03-08T09:00:00+01:00");
  expect(isoLocal(new Date("2026-11-01T07:00:00Z"), "America/Chicago")).toBe("2026-11-01T01:00:00-06:00");
});
