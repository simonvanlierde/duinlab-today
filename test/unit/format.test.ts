import { describe, expect, it } from "vitest";
import { clock, rainLine, sunLines, weekday } from "../../src/lib/format";
import { sunTimes } from "../../src/lib/sun";

it("describes only the remaining rain horizon and distinguishes future rain", () => {
  const now = new Date("2026-11-06T10:30:00Z");
  expect(rainLine([{ time: "11:35", mm: 1 }], now)).toBe("Rain expected around 11:35");
  expect(rainLine([{ time: "11:30", mm: 1 }], now)).toBe("Rain now");
  expect(
    rainLine(
      [
        { time: "11:30", mm: 0 },
        { time: "11:35", mm: 0 },
      ],
      now,
    ),
  ).toBe("No rain expected through 11:40");
});

it.each([
  ["10:00", 5, "10:05"],
  ["10:00", 15, "10:15"],
  ["23:55", 5, "00:00"],
])("ends the dry horizon after its last %s interval (%s minutes)", (time, interval, end) => {
  expect(rainLine([{ time, mm: 0 }], new Date("2026-11-06T09:04:00Z"), interval)).toBe(
    `No rain expected through ${end}`,
  );
});

// each digit is one step's rain, from the step running at `now`
const nowcast = (rain: string, now: Date, interval: number) =>
  [...rain].map((mm, i) => ({ time: clock(new Date(now.getTime() + i * interval * 60_000)), mm: Number(mm) }));

describe("dry from", () => {
  it.each([
    ["three dry steps in a row", "11000", 5, "Rain now, dry from 08:10"],
    ["a dry run that ends at the last step", "1111000", 5, "Rain now, dry from 08:20"],
    ["only two dry steps before the horizon", "11100", 5, "Rain now"],
    ["one dry step, then rain again", "1011000", 5, "Rain now, dry from 08:20"],
    ["two dry steps, then rain to the end", "1001111", 5, "Rain now"],
    ["dry for 15 minutes, then rain again", "100011", 5, "Rain now, dry from 08:05"],
    ["no dry step", "1111", 5, "Rain now"],
    ["one dry quarter hour", "1101", 15, "Rain now, dry from 08:30"],
    ["a dry quarter hour at the last step", "1110", 15, "Rain now, dry from 08:45"],
    ["no dry quarter hour", "11", 15, "Rain now"],
    ["dry now, rain later", "0001", 5, "Rain expected around 08:15"],
  ])("%s", (_, rain, interval, line) => {
    const now = new Date("2026-11-06T07:00:00Z");
    expect(rainLine(nowcast(rain, now, interval), now, interval)).toBe(line);
  });

  it.each([
    ["past midnight", "2026-11-06T22:50:00Z", "111000", "Rain now, dry from 00:05"],
    ["over the spring clock change", "2026-03-29T00:50:00Z", "11000", "Rain now, dry from 03:00"],
    ["after the autumn clock change", "2026-10-25T02:00:00Z", "11000", "Rain now, dry from 03:10"],
  ])("gives the local clock %s", (_, at, rain, line) => {
    const now = new Date(at);
    expect(rainLine(nowcast(rain, now, 5), now)).toBe(line);
  });
});

describe("sunLines", () => {
  it("gives the almanac's lines for 6 November 2026", () => {
    const date = "2026-11-06";
    expect(
      sunLines({
        date,
        sun: sunTimes(date),
      }),
    ).toEqual({
      sunrise: "07:47",
      sunset: "17:05",
      golden: "16:13",
      daylight: "9 h 19 min of daylight, 4 min less than yesterday",
      nextSunrise: "07:48",
    });
  });
});

describe("weekday", () => {
  it("names today and tomorrow, then the short weekday", () => {
    expect(weekday("2026-11-09", "2026-11-09")).toBe("Today");
    expect(weekday("2026-11-10", "2026-11-09")).toBe("Tomorrow");
    expect(weekday("2026-11-12", "2026-11-09")).toBe("Thu");
  });
});
