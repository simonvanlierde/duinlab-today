import { describe, expect, it } from "vitest";
import { clock, laterRainLine, rainLine, sunLines, weekday } from "../../src/lib/format";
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
    ["dry for 15 minutes, then rain again", "100011", 5, "Rain now, dry 08:05 to 08:20"],
    ["dry twice, with rain between and to the end", "10001000011", 5, "Rain now, dry 08:05 to 08:20"],
    ["dry twice, with rain between", "100010000", 5, "Rain now, dry 08:05 to 08:20"],
    ["no dry step", "1111", 5, "Rain now"],
    ["one dry quarter hour", "1101", 15, "Rain now, dry 08:30 to 08:45"],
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

describe("rain later today", () => {
  const DRY = "0".repeat(24);
  const line = (now: string, rain: string, chances: Record<string, number>, interval: 5 | 15 = 5) =>
    laterRainLine(
      {
        rainNext2h: nowcast(rain, new Date(now), interval),
        rainStepMin: interval,
        rainChanceHourly: Object.entries(chances).map(([start, percent]) => ({ start, percent })),
      },
      new Date(now),
    );
  // the clock in The Hague is one hour ahead of these UTC instants in November
  const NOW = "2026-11-06T09:00:00Z";
  const H = (hour: number) => `2026-11-06T${String(hour).padStart(2, "0")}:00:00.000Z`;

  it.each([
    ["exactly 60%", DRY, { [H(15)]: 60 }, "Rain likely from about 16:00"],
    ["59%", DRY, { [H(15)]: 59 }, null],
    [
      "the first of several likely hours",
      DRY,
      { [H(12)]: 30, [H(15)]: 70, [H(18)]: 90 },
      "Rain likely from about 16:00",
    ],
    ["no hours at all", DRY, {}, null],
    ["a likely hour the nowcast covers", DRY, { [H(10)]: 90 }, null],
    ["the hour right after the nowcast", DRY, { [H(11)]: 90 }, "Rain likely from about 12:00"],
    ["no nowcast", "", { [H(9)]: 90 }, "Rain likely from about 10:00"],
    ["rain now, then dry to the nowcast's end", "11000", { [H(15)]: 90 }, "Rain likely from about 16:00"],
    ["rain now, with rain again in the nowcast", "100011", { [H(15)]: 90 }, null],
    ["rain now, with too short a dry end", "11100", { [H(15)]: 90 }, null],
    ["rain in the nowcast, then dry", "00010000", { [H(15)]: 90 }, null],
  ])("%s", (_, rain, chances, expected) => {
    expect(line(NOW, rain, chances)).toBe(expected);
  });

  // the nowcast ends inside the likely hour, 12:00 to 13:00
  it.each([
    ["09:05", 5, "Rain likely from about 12:05"],
    ["09:30", 5, "Rain likely from about 12:30"],
    ["09:35", 5, null],
    ["09:15", 15, "Rain likely from about 12:15"],
    ["09:45", 15, null],
  ] as const)("splits an hour with a nowcast from %sZ in steps of %i minutes", (at, interval, expected) => {
    expect(line(`2026-11-06T${at}:00Z`, "0".repeat(120 / interval), { [H(11)]: 80 }, interval)).toBe(expected);
  });

  it("counts from the running step's start, not from the minute of the visit", () => {
    const steps = nowcast(DRY, new Date("2026-11-06T09:30:00Z"), 5);
    const weather = { rainNext2h: steps, rainStepMin: 5 as const, rainChanceHourly: [{ start: H(11), percent: 80 }] };
    // half of 12:00 to 13:00 is left at 12:30: a minute or a second more would drop it
    for (const at of ["09:30:30", "09:34:30"])
      expect(laterRainLine(weather, new Date(`2026-11-06T${at}Z`))).toBe("Rain likely from about 12:30");
  });

  // the day's last hour, 23:00 to 24:00
  it.each([
    ["20:30", "Rain likely from about 23:30"],
    ["20:35", null],
    ["22:30", null],
  ])("stops half an hour before midnight, seen from %sZ", (at, expected) => {
    expect(line(`2026-11-06T${at}:00Z`, DRY, { [H(22)]: 90 })).toBe(expected);
  });

  it.each([
    ["spring", "2026-03-29T00:00:00Z", "2026-03-29T02:00:00.000Z", "Rain likely from about 04:00"],
    ["autumn", "2026-10-25T01:00:00Z", "2026-10-25T03:00:00.000Z", "Rain likely from about 04:00"],
  ])("keeps the right hour over the %s clock change", (_, now, start, expected) => {
    expect(line(now, DRY, { [start]: 80 })).toBe(expected);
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
