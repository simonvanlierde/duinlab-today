import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Day } from "../../src/lib/build";
import { configKey, site } from "../../src/lib/config";
import { PICTURE_ORDER } from "../../src/lib/sources/picture";

const store = new Map<string, string>();
const durable = new Map<string, Day>();
const readStore = async (key: string) => {
  const value = store.get(key);
  return value ? JSON.parse(value) : null;
};
const kv = {
  get: vi.fn(readStore),
  put: vi.fn(async (key: string, value: string) => {
    store.set(key, value);
  }),
};
const storage = {
  get: vi.fn(async (key: string) => durable.get(key)),
  put: vi.fn(async (key: string, value: Day) => {
    durable.set(key, value);
  }),
  setAlarm: vi.fn(async (_at: number) => {}),
  delete: vi.fn(async (key: string) => durable.delete(key)),
  deleteAll: vi.fn(async () => durable.clear()),
  transaction: vi.fn(
    async (
      fn: (store: {
        put(key: string, value: Day): Promise<void>;
        setAlarm(at: number): Promise<void>;
      }) => Promise<void>,
    ) => fn(storage),
  ),
};
const namespace = { getByName: vi.fn() };
const waitUntil = vi.fn();
/** The coordinator's own waitUntil, for its background refill. */
const refill = vi.fn();
vi.mock("cloudflare:workers", () => ({
  env: { DAYS: kv, DAY_COORDINATOR: namespace, NASA_API_KEY: "" },
  waitUntil: (promise: Promise<unknown>) => waitUntil(promise),
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const noFeeds = async (_c: unknown, key: string, ..._rest: unknown[]): Promise<unknown> =>
  key === "recipes" ? [] : null;
const cached = vi.fn(noFeeds);
const cache = vi.hoisted(() => ({ real: undefined as unknown as typeof import("../../src/lib/cache").cached }));
vi.mock("../../src/lib/cache", async (original) => {
  const m = await original<typeof import("../../src/lib/cache")>();
  cache.real = m.cached;
  return { ...m, cached: (...args: Parameters<typeof m.cached>) => cached(...args) };
});
const buildDay = vi.fn();
const build = vi.hoisted(() => ({ real: undefined as unknown as typeof import("../../src/lib/build").buildDay }));
vi.mock("../../src/lib/build", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/build")>();
  build.real = original.buildDay;
  return { ...original, buildDay: (...args: unknown[]) => buildDay(...args) };
});
/** The real build with every source down: what it keeps can only come from the stored day. */
const buildOffline = () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
  buildDay.mockImplementation(build.real);
};

const { DayCoordinator } = await import("../../src/lib/day-coordinator");
const { env } = await import("cloudflare:workers");
const { refreshDay, getToday, getYesterday, todayOrUnavailable } = await import("../../src/lib/today");

const NOW = new Date("2026-11-10T08:00:00Z");
const KEY = `day/v3/${configKey}/2026-11-10`;
const day = (quiz: string) =>
  ({
    date: "2026-11-10",
    generatedAt: NOW.toISOString(),
    sun: {
      dawn: "2026-11-10T07:08:00+01:00",
      sunrise: "2026-11-10T07:46:00+01:00",
      sunset: "2026-11-10T16:55:00+01:00",
      dusk: "2026-11-10T17:33:00+01:00",
    },
    moon: { phase: 0.5, name: "Full moon" },
    planets: [],
    didYouKnow: [],
    pictures: [],
    quiz: { questions: [], id: quiz, credit: { name: "Open Trivia DB", url: "https://opentdb.com" } },
  }) as unknown as Day;
const coordinator = () => {
  let pending = Promise.resolve();
  return new DayCoordinator(
    {
      storage,
      waitUntil: (promise: Promise<unknown>) => refill(promise),
      blockConcurrencyWhile<T>(fn: () => Promise<T>) {
        const result = pending.then(fn);
        pending = result.then(
          () => {},
          () => {},
        );
        return result;
      },
    } as unknown as DurableObjectState,
    env,
  );
};
let owner = coordinator();

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.stubGlobal("caches", { default: {} });
  store.clear();
  durable.clear();
  buildDay.mockReset();
  // a test that makes KV or a feed fail leaves it working for the next
  kv.get.mockImplementation(readStore);
  cached.mockImplementation(noFeeds);
  owner = coordinator();
  namespace.getByName.mockImplementation(() => owner);
});

describe("canonical day publication", () => {
  it.each([
    ["2026-11-10T22:59:00Z", "2026-11-10T23:01:00Z", "2026-11-10", "2026-11-11"],
    ["2026-07-10T21:59:00Z", "2026-07-10T22:01:00Z", "2026-07-10", "2026-07-11"],
  ])("separates daily weather across Amsterdam midnight (%s)", async (before, after, first, second) => {
    durable.set("day", day("published"));
    await getToday(new Date(before));
    await getToday(new Date(after));
    expect(cached.mock.calls.map((call) => call[1])).toContain(`weather/v4/${first}`);
    expect(cached.mock.calls.map((call) => call[1])).toContain(`weather/v4/${second}`);
  });
  it("keeps the stored day when its KV mirror is absent", async () => {
    durable.set("day", day("canonical"));
    buildOffline();
    expect((await refreshDay(NOW)).quiz).toEqual(day("canonical").quiz);
    expect(namespace.getByName).toHaveBeenCalledWith(`${configKey}/2026-11-10`);
  });

  it.each([
    [
      "a javascript: link",
      { ...day("planted"), pictures: [{ imageUrl: "https://example.org/a.jpg", pageUrl: "javascript:alert(1)" }] },
    ],
    ["another date", { ...day("planted"), date: "2026-11-09" }],
    ["no sections", { date: "2026-11-10", quiz: { id: "planted" } }],
    ["no sun", { ...day("planted"), sun: undefined }],
    ["a sun without its sunrise", { ...day("planted"), sun: { ...day("planted").sun, sunrise: undefined } }],
    ["a quiz without questions", { ...day("planted"), quiz: {} }],
    ["a quiz without a credit link", { ...day("planted"), quiz: { questions: [], id: "planted" } }],
    ["no planets", { ...day("planted"), planets: undefined }],
    ["events without a list", { ...day("planted"), events: { items: {} } }],
    ["events whose failed venues are not a list", { ...day("planted"), events: { items: [], failed: {} } }],
  ])("rebuilds instead of adopting a KV mirror day with %s", async (_, planted) => {
    store.set(KEY, JSON.stringify(planted));
    buildDay.mockResolvedValue(day("replacement"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await refreshDay(NOW)).quiz).toEqual(day("replacement").quiz);
    expect(warn).toHaveBeenCalledWith({ msg: "kv mirror rejected", date: "2026-11-10" });
    warn.mockRestore();
    expect(durable.get("day")).toMatchObject({ date: "2026-11-10", quiz: day("replacement").quiz });
    expect(storage.put).not.toHaveBeenCalledWith("day", planted);
  });

  it("imports the published KV quiz before filling missing sections", async () => {
    store.set(KEY, JSON.stringify(day("published")));
    buildOffline();
    const result = await refreshDay(NOW);
    expect(result.quiz).toEqual(day("published").quiz);
    expect(durable.get("day")?.quiz).toEqual(result.quiz);
  });

  it("adopts a KV mirror day with a noPicture list, and rejects one whose noPicture is not a list", async () => {
    store.set(KEY, JSON.stringify({ ...day("settled"), noPicture: ["met"] }));
    expect((await owner.read("2026-11-10"))?.noPicture).toEqual(["met"]);
    durable.clear();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const noPicture of [5, [5]]) {
      store.set(KEY, JSON.stringify({ ...day("planted"), noPicture }));
      expect(await owner.read("2026-11-10")).toBeNull();
    }
    warn.mockRestore();
  });

  it("does not write a day read back from KV to KV again", async () => {
    store.set(KEY, JSON.stringify(day("published")));
    expect((await owner.read("2026-11-10"))?.quiz).toEqual(day("published").quiz);
    expect(durable.get("day")?.quiz).toEqual(day("published").quiz);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("stores a retry that found nothing new without writing KV again or moving changedAt", async () => {
    // stored before changedAt existed: its build time stands in
    durable.set("day", day("same"));
    const later = new Date(NOW.getTime() + 15 * 60_000);
    buildDay.mockResolvedValue({ ...day("same"), generatedAt: later.toISOString() });
    await owner.refresh(later.toISOString());
    expect(durable.get("day")).toMatchObject({ generatedAt: later.toISOString(), changedAt: NOW.toISOString() });
    expect(kv.put).not.toHaveBeenCalled();
    // a retry that filled something is mirrored, and moves changedAt
    const last = new Date(NOW.getTime() + 30 * 60_000);
    buildDay.mockResolvedValue({ ...day("same"), generatedAt: last.toISOString(), word: {} });
    await owner.refresh(last.toISOString());
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(durable.get("day")).toMatchObject({ generatedAt: last.toISOString(), changedAt: last.toISOString() });
    // and a later empty retry keeps it
    buildDay.mockResolvedValue({ ...day("same"), generatedAt: NOW.toISOString(), word: {} });
    await owner.refresh(NOW.toISOString());
    expect(durable.get("day")?.changedAt).toBe(last.toISOString());
  });

  it("stores and mirrors a newly settled source without moving changedAt", async () => {
    durable.set("day", { ...day("same"), changedAt: NOW.toISOString() });
    const later = new Date(NOW.getTime() + 15 * 60_000);
    buildDay.mockResolvedValue({ ...day("same"), generatedAt: later.toISOString(), noPicture: ["met"] });
    await owner.refresh(later.toISOString());
    expect(durable.get("day")).toMatchObject({ changedAt: NOW.toISOString(), noPicture: ["met"] });
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(JSON.parse(store.get(KEY) ?? "{}").noPicture).toEqual(["met"]);
    // a retry that settles nothing new writes no KV and keeps changedAt
    const last = new Date(NOW.getTime() + 30 * 60_000);
    buildDay.mockResolvedValue({ ...day("same"), generatedAt: last.toISOString(), noPicture: ["met"] });
    await owner.refresh(last.toISOString());
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(durable.get("day")).toMatchObject({ generatedAt: last.toISOString(), changedAt: NOW.toISOString() });
  });

  it("mirrors a venue that answers with nothing this week, without moving changedAt", async () => {
    const events = { items: [], url: "https://paard.test/", credit: { name: "Paard", url: "https://paard.test/" } };
    durable.set("day", {
      ...day("same"),
      events: { ...events, failed: ["De Regentes"] },
      changedAt: NOW.toISOString(),
    });
    const later = new Date(NOW.getTime() + 15 * 60_000);
    buildDay.mockResolvedValue({ ...day("same"), events, generatedAt: later.toISOString() });
    await owner.refresh(later.toISOString());
    expect(durable.get("day")?.changedAt).toBe(NOW.toISOString());
    expect(JSON.parse(store.get(KEY) ?? "{}").events).toEqual(events);
    // new shows are new content
    const last = new Date(NOW.getTime() + 30 * 60_000);
    const show = { name: "Show", day: "2026-11-10", time: null, venue: "Paard", url: "https://paard.test/show" };
    buildDay.mockResolvedValue({
      ...day("same"),
      events: { ...events, items: [show] },
      generatedAt: last.toISOString(),
    });
    durable.set("day", {
      ...durable.get("day"),
      word: undefined,
      events: { ...events, failed: ["De Regentes"] },
    } as Day);
    await owner.refresh(last.toISOString());
    expect(durable.get("day")?.changedAt).toBe(last.toISOString());
  });

  it("fits a complete stored day to the configuration when a refresh finds it", async () => {
    const pictures = [...PICTURE_ORDER].reverse().map((kind) => ({ kind, imageUrl: `https://${kind}.test/a.jpg` }));
    durable.set("day", {
      ...day("published"),
      ...{ onThisDay: {}, featured: {}, word: {}, quote: {}, tides: {}, events: {}, iss: {}, didYouKnow: [{}] },
      pictures,
    } as unknown as Day);
    const result = await refreshDay(NOW);
    expect(buildDay).not.toHaveBeenCalled();
    expect(result.pictures.map((p) => p.kind)).toEqual(PICTURE_ORDER);
  });

  it("builds once across separate callers and keeps the result after a restart", async () => {
    let release!: (day: Day) => void;
    buildDay.mockReturnValue(
      new Promise<Day>((resolve) => {
        release = resolve;
      }),
    );
    const first = refreshDay(NOW);
    // Separate Worker module instances share only the named Durable Object binding.
    vi.resetModules();
    const other = await import("../../src/lib/today");
    const second = other.refreshDay(NOW);
    await vi.waitFor(() => expect(buildDay).toHaveBeenCalledTimes(1));
    release(day("first"));
    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual(b);
    expect(namespace.getByName).toHaveBeenCalledWith(`${configKey}/2026-11-10`);
    owner = coordinator();
    store.set(KEY, JSON.stringify(day("stale-mirror")));
    expect((await owner.read("2026-11-10"))?.quiz).toEqual(a.quiz);
  });

  it("does not publish a replacement when the existing day cannot be read", async () => {
    kv.get.mockRejectedValueOnce(new Error("KV unavailable"));
    buildDay.mockResolvedValue(day("replacement"));
    await expect(refreshDay(NOW)).rejects.toThrow("KV unavailable");
    expect(buildDay).not.toHaveBeenCalled();
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("does not return an unpersisted quiz after a storage write fails", async () => {
    storage.put.mockRejectedValueOnce(new Error("storage unavailable"));
    buildDay.mockResolvedValue(day("replacement"));
    await expect(refreshDay(NOW)).rejects.toThrow("storage unavailable");
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("serves durable content even when the KV mirror fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    kv.put.mockRejectedValueOnce(new Error("KV unavailable"));
    buildDay.mockResolvedValue(day("first"));
    const result = await refreshDay(NOW);
    expect((await owner.read("2026-11-10"))?.quiz).toEqual(result.quiz);
    vi.restoreAllMocks();
  });

  it("keeps an all-failed day out of the KV mirror, so a read after its alarm rebuilds", async () => {
    const failed = { ...day("none"), quiz: null } as Day;
    buildDay.mockResolvedValue(failed);
    // the retry minute runs on the real clock: pin it to NOW
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      await getToday(NOW);
    } finally {
      vi.useRealTimers();
    }
    expect(storage.setAlarm).toHaveBeenCalledWith(NOW.getTime() + 60_000);
    expect(kv.put).not.toHaveBeenCalled();
    await owner.alarm();
    buildDay.mockResolvedValue(day("rebuilt"));
    expect((await getToday(NOW)).quiz).toEqual(day("rebuilt").quiz);
  });

  it("serves an incomplete stored day while retrying in the background", async () => {
    durable.set("day", {
      ...day("published"),
      generatedAt: "2026-11-10T06:00:00Z",
    });
    buildOffline();
    const result = await getToday(NOW);
    expect(result.quiz).toEqual(day("published").quiz);
    // one call to the coordinator, which refills on its own
    expect(namespace.getByName).toHaveBeenCalledTimes(1);
    expect(refill).toHaveBeenCalledTimes(1);
    await refill.mock.calls[0]?.[0];
    expect(buildDay).toHaveBeenCalledTimes(1);
    expect(durable.get("day")).toMatchObject({ generatedAt: NOW.toISOString(), quiz: result.quiz });
  });

  it.each([
    ["an incomplete day built 9 minutes ago", {}, "2026-11-10T07:51:00Z"],
    [
      "a complete day built 2 hours ago",
      {
        ...{ onThisDay: {}, featured: {}, word: {}, quote: {}, tides: {}, events: {}, iss: {}, didYouKnow: [{}] },
        pictures: PICTURE_ORDER.map((kind) => ({ kind, imageUrl: `https://${kind}.test/a.jpg` })),
      },
      "2026-11-10T06:00:00Z",
    ],
  ])("serves %s without a refill", async (_, sections, generatedAt) => {
    durable.set("day", { ...day("published"), ...sections, generatedAt } as unknown as Day);
    expect((await owner.day(NOW.toISOString())).quiz).toEqual(day("published").quiz);
    expect(refill).not.toHaveBeenCalled();
    expect(buildDay).not.toHaveBeenCalled();
  });

  it("asks ARISS once in 2 hours when the build finds no edge cache, and says so with each request", async () => {
    vi.stubGlobal("caches", undefined);
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    let asked = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (new URL(url).hostname === "live.ariss.org") asked++;
      return new Response("", { status: 503 });
    });
    buildDay.mockImplementation(build.real);
    cached.mockImplementation(cache.real as typeof noFeeds);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      await owner.refresh(NOW.toISOString());
      // every source is down, so the day is all-failed and expires after a minute
      vi.setSystemTime(at(1));
      await owner.alarm();
      expect(durable.has("day")).toBe(false);
      vi.setSystemTime(at(10));
      await owner.refresh(at(10).toISOString());
      expect(asked).toBe(1);
      vi.setSystemTime(at(121));
      await owner.refresh(at(121).toISOString());
      expect(asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
    // once per ARISS request, not once per rebuild
    expect(warn.mock.calls.filter(([line]) => line.msg === "edge cache missing")).toHaveLength(2);
    warn.mockRestore();
  });

  it("refills an incomplete day built 11 minutes ago", async () => {
    durable.set("day", { ...day("published"), generatedAt: "2026-11-10T07:49:00Z" });
    buildOffline();
    expect((await owner.day(NOW.toISOString())).quiz).toEqual(day("published").quiz);
    expect(refill).toHaveBeenCalledTimes(1);
    await refill.mock.calls[0]?.[0];
    expect(durable.get("day")?.generatedAt).toBe(NOW.toISOString());
  });

  it("refills an incomplete day whose build time can't be read", async () => {
    durable.set("day", { ...day("published"), generatedAt: "not a date" });
    buildOffline();
    expect((await owner.day(NOW.toISOString())).quiz).toEqual(day("published").quiz);
    expect(refill).toHaveBeenCalledTimes(1);
    await refill.mock.calls[0]?.[0];
    expect(durable.get("day")).toMatchObject({ generatedAt: NOW.toISOString(), quiz: day("published").quiz });
  });

  it("reads yesterday through its own canonical owner and expires after two Amsterdam days", async () => {
    store.set(`day/v3/${configKey}/2026-11-09`, JSON.stringify({ ...day("yesterday"), date: "2026-11-09" }));
    expect((await getYesterday(NOW))?.quiz).toEqual(day("yesterday").quiz);
    expect(namespace.getByName).toHaveBeenCalledWith(`${configKey}/2026-11-09`);
    expect(storage.setAlarm).toHaveBeenCalledWith(Date.parse("2026-11-11T00:00:00+01:00"));
    await owner.alarm();
    expect(durable.size).toBe(0);
  });

  it.each(["2026-11-09", "2026-11-10"])(
    "keeps the published paper for %s after a source is turned off",
    async (date) => {
      const pictures = [
        { kind: "met", imageUrl: "https://example.org/met.jpg" },
        { kind: "smk", imageUrl: "https://example.org/smk.jpg" },
      ];
      store.set(`day/v3/${configKey}/${date}`, JSON.stringify({ ...day("published"), date, pictures }));
      buildDay.mockResolvedValue(day("replacement"));
      const paper = date === "2026-11-09" ? await getYesterday(NOW) : await getToday(NOW);
      expect(paper?.quiz).toEqual(day("published").quiz);
      expect(paper?.pictures).toEqual([pictures[0]]);
      // checked before any background refill could run: none was started
      expect(refill).not.toHaveBeenCalled();
      expect(buildDay).not.toHaveBeenCalled();
    },
  );

  it("applies fresh rain/v1 from KV in getToday and falls back when KV throws", async () => {
    durable.set("day", day("published"));
    const baseWeather = {
      now: {
        description: "overcast",
        temperatureC: 10,
        windKmh: 12,
        windBeaufort: 3,
        windFrom: "W",
        cloudPct: 80,
      },
      today: { maxC: 12, minC: 8, rainChancePct: 20 },
      rainNext2h: [{ time: "09:00", mm: 0 }],
      rainCredit: { name: "Buienradar", url: "https://www.buienradar.nl/" },
      rainStepMin: 5,
      air: null,
      fetchedAt: NOW.toISOString(),
      credit: { name: "Open-Meteo", url: "https://open-meteo.com/" },
    };
    cached.mockImplementation(async (_c: unknown, key: string) =>
      key.startsWith("weather/") ? baseWeather : key === "recipes" ? [] : null,
    );
    store.set(
      "rain/v1",
      JSON.stringify({
        issuedAt: "2026-11-10T07:55:00Z",
        lat: 52.08,
        lon: 4.31,
        steps: [{ time: "09:00", mm: 0.36 }],
      }),
    );
    const withKnmi = await getToday(NOW);
    expect(withKnmi.weather?.rainCredit.name).toBe("KNMI");
    expect(withKnmi.weather?.rainNext2h).toEqual([{ time: "09:00", mm: 0.36 }]);
    // The same cached forecast is checked again on each request, even without a refresh.
    const later = await getToday(new Date("2026-11-10T08:05:00Z"));
    expect(later.weather?.rainNext2h).toEqual([]);
    expect(later.weather?.rainCredit.name).toBe("Buienradar");

    kv.get.mockImplementation(async (key: string) => {
      if (key === "rain/v1") throw new Error("KV timeout");
      return readStore(key);
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fallback = await getToday(NOW);
    expect(fallback.weather?.rainCredit.name).toBe("Buienradar");
    expect(warn).toHaveBeenCalledWith({ msg: "kv read failed", source: "rain/v1", error: "KV timeout" });
    warn.mockRestore();
  });
});

describe("live feeds follow site.content", () => {
  // each setting, the KV entry or cache key it reads, and the values that show and hide it
  it.each([
    ["events", "agenda/v1", true, false],
    ["radar", "rain/v1", "knmi", "buienradar"],
    ["sea", "sea", true, false],
    ["warnings", "warnings", "nws", "none"],
  ] as const)("reads the %s feed (%s) only while the page shows it", async (name, key, shown, hidden) => {
    durable.set("day", day("published"));
    const content = site.content as unknown as Record<string, unknown>;
    const before = content[name];
    const keysRead = async (value: unknown) => {
      content[name] = value;
      kv.get.mockClear();
      cached.mockClear();
      await getToday(NOW);
      return [...kv.get.mock.calls.map((c) => c[0]), ...cached.mock.calls.map((c) => c[1])];
    };
    try {
      expect(await keysRead(shown)).toContain(key);
      expect(await keysRead(hidden)).not.toContain(key);
    } finally {
      content[name] = before;
    }
  });
});

describe("front page fallback", () => {
  it("answers 503 with a retry hint when the day can't be read", async () => {
    namespace.getByName.mockImplementation(() => ({
      day: async () => {
        throw new Error("KV timeout");
      },
    }));
    const res = await todayOrUnavailable(NOW);
    expect(res).toBeInstanceOf(Response);
    const r = res as Response;
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("30");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("passes the day through when it can be read", async () => {
    buildDay.mockResolvedValue(day("q1"));
    expect(await todayOrUnavailable(NOW)).not.toBeInstanceOf(Response);
  });
});
