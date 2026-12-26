import { DurableObject, type env } from "cloudflare:workers";
import { allFailed, buildDay, configured, type Day, incomplete } from "./build";
import { edgeCache } from "./cache";
import { configKey } from "./config";
import { localDay, localMidnight, onRealClock, shift } from "./day";
import { TLE_RETRY_MS } from "./sources/iss";
import { httpsUrl, logWarn } from "./util";

const keyFor = (date: string) => `day/v3/${configKey}/${date}`;
/** A request rebuilds an incomplete day at most this often; the hourly refresh does the rest. */
const RETRY_MS = 10 * 60 * 1000;

/** Whether every string under a `url` or `*Url` key is an https URL, so a planted mirror day can't add a `javascript:` link. */
const linksSafe = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.every(linksSafe)
    : typeof value !== "object" || value === null
      ? true
      : Object.entries(value).every(([key, v]) =>
          /^url$|Url$/.test(key) && typeof v === "string" ? !!httpsUrl(v) : linksSafe(v),
        );

/**
 * The mirror's copy of `date`, or null when it is for another date, lacks a part every render
 * reads (the sun's four times, planets, pictures, Did you know, a quiz's questions and credit
 * link, the list in events), has a `noPicture` or `events.failed` that is not a list, or carries an unsafe link. A day adopted here is served until its alarm two days on, so
 * one that can't render would break the page.
 */
const mirrorDay = (value: unknown, date: string): Day | null => {
  const d = value as Day | null;
  return d?.date === date &&
    (["dawn", "sunrise", "sunset", "dusk"] as const).every((k) => typeof d.sun?.[k] === "string") &&
    (d.quiz == null || (Array.isArray(d.quiz.questions) && typeof d.quiz.credit?.url === "string")) &&
    Array.isArray(d.planets) &&
    Array.isArray(d.pictures) &&
    (d.noPicture === undefined || (Array.isArray(d.noPicture) && d.noPicture.every((k) => typeof k === "string"))) &&
    Array.isArray(d.didYouKnow) &&
    (d.events == null || (Array.isArray(d.events.items) && Array.isArray(d.events.failed ?? []))) &&
    linksSafe(d)
    ? d
    : null;
};

/** The same day apart from when it was built, which sources had nothing to show and which venues failed: none of it is new content. */
const sameContent = (a: Day, b: Day) => content(a) === content(b);
// left out rather than blanked, so a key the other day lacks can't shift the order
const content = ({ generatedAt: _built, changedAt: _changed, noPicture: _none, events, ...rest }: Day) =>
  JSON.stringify({ ...rest, events: events && { ...events, failed: undefined } });
/** What a retry skips or asks again, which a cold start must find in the mirror too. */
const settled = (day: Day | null) => JSON.stringify([day?.noPicture ?? [], day?.events?.failed ?? []]);

/**
 * One durable owner publishes each day. Requests reach the eventually consistent KV mirror only
 * through it, and only while it has no day stored.
 */
export class DayCoordinator extends DurableObject<typeof env> {
  private building?: Promise<Day>;

  read(date: string): Promise<Day | null> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const stored = await this.ctx.storage.get<Day>("day");
      if (stored) return stored;
      // A failed mirror read must stop publication: it may conceal an existing quiz.
      const mirrored = await this.env.DAYS.get(keyFor(date), "json");
      const day = mirrorDay(mirrored, date);
      if (mirrored && !day) logWarn("kv mirror rejected", { date });
      if (day) await this.save(day, false);
      return day;
    });
  }

  /**
   * The day at `instant`, fitted to the configuration: the stored one, or built now when there is
   * none. A stored day that still lacks a section is served as it is and refilled in the
   * background, at most once per RETRY_MS.
   */
  async day(instant: string): Promise<Day> {
    const now = new Date(instant);
    const stored = await this.read(localDay(now));
    if (!stored) return this.refresh(instant);
    // written as !(age < RETRY_MS) so an unreadable generatedAt (NaN) refills too
    if (incomplete(stored, !!this.env.NASA_API_KEY) && !(now.getTime() - Date.parse(stored.generatedAt) < RETRY_MS)) {
      // The answer doesn't wait for the refill; waitUntil keeps the object from being evicted
      // until it settles (up to 15 minutes).
      this.ctx.waitUntil(
        this.refresh(instant).catch((error) => logWarn("day refresh failed", { date: localDay(now), error })),
      );
    }
    return configured(stored);
  }

  refresh(instant: string): Promise<Day> {
    if (!this.building) {
      this.building = this.rebuild(new Date(instant)).finally(() => {
        this.building = undefined;
      });
    }
    return this.building;
  }

  private async rebuild(now: Date): Promise<Day> {
    const date = localDay(now);
    const prev = await this.read(date);
    // a request that lost the race to an earlier rebuild gets the same fitted day as a read
    if (prev && !incomplete(prev, !!this.env.NASA_API_KEY)) return configured(prev);
    // The ISS source spaces its ARISS requests through the edge cache. Where a build finds none,
    // the last attempt is kept in this object's storage instead. It outlives an all-failed day's
    // one-minute expiry; the next date's object starts without it and asks again (accepted).
    const cacheless = !edgeCache();
    const issAt = cacheless ? await this.ctx.storage.get<number>("issAt") : undefined;
    const askIss = !(Date.now() - (issAt ?? 0) < TLE_RETRY_MS);
    if (cacheless && askIss) {
      // logged with the ARISS request it spaces, so at most 12 times a day
      if (navigator.userAgent === "Cloudflare-Workers") logWarn("edge cache missing", { date });
      await this.ctx.storage.put("issAt", Date.now());
    }
    const built = await buildDay(date, now, this.env.NASA_API_KEY, prev, { askIss });
    const changed = !prev || !sameContent(prev, built);
    // a day stored before changedAt existed falls back to its build time
    const day = { ...built, changedAt: changed ? built.generatedAt : (prev.changedAt ?? prev.generatedAt) };
    // Persist before returning a quiz, so a restart cannot publish a different one. The new
    // generatedAt is always stored, as it spaces the retries, but a retry that found nothing
    // new skips the KV write: the free plan allows 1,000 a day.
    await this.save(day, changed || settled(prev) !== settled(built));
    return day;
  }

  /** `mirror` false: KV has this day already (read back from it, or unchanged by a retry). */
  private async save(day: Day, mirror = true): Promise<void> {
    const expiration = allFailed(day) ? Date.now() + 60_000 : onRealClock(localMidnight(shift(day.date, 2)));
    await this.ctx.storage.transaction(async (storage) => {
      await storage.put("day", day);
      await storage.setAlarm(expiration);
    });
    // KV's edge copy can outlive the alarm: a mirrored failure would come back as the day.
    if (!mirror || allFailed(day)) return;
    try {
      await this.env.DAYS.put(keyFor(day.date), JSON.stringify(day), {
        expiration: Math.floor(expiration / 1000),
      });
    } catch (err) {
      logWarn("kv mirror failed", { date: day.date, error: err });
    }
  }

  async alarm(): Promise<void> {
    // an all-failed day expires after a minute: keep issAt, or a full outage asks ARISS every minute
    const day = await this.ctx.storage.get<Day>("day");
    if (day && allFailed(day)) await this.ctx.storage.delete("day");
    else await this.ctx.storage.deleteAll();
  }
}
