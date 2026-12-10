import { DurableObject, type env } from "cloudflare:workers";
import { allFailed, buildDay, configured, type Day, incomplete, mergeDay } from "./build";
import { configKey } from "./config";
import { isoLocal, localDay, shift } from "./day";
import { httpsUrl, logWarn } from "./util";

const keyFor = (date: string) => `day/v3/${configKey}/${date}`;

/** Whether every string under a `url` or `*Url` key is an https URL, so a planted mirror day can't add a `javascript:` link. */
const linksSafe = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.every(linksSafe)
    : typeof value !== "object" || value === null
      ? true
      : Object.entries(value).every(([key, v]) =>
          /^url$|Url$/.test(key) && typeof v === "string" ? !!httpsUrl(v) : linksSafe(v),
        );

/** The mirror's copy of `date`, or null when it is for another date, lacks its sections or carries an unsafe link. */
const mirrorDay = (value: unknown, date: string): Day | null => {
  const d = value as Day | null;
  return d?.date === date && Array.isArray(d.pictures) && Array.isArray(d.didYouKnow) && linksSafe(d) ? d : null;
};

/** One durable owner publishes each day; requests never read the eventually consistent mirror. */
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
    const day = mergeDay(prev, await buildDay(date, now, this.env.NASA_API_KEY, prev));
    // Persist before returning a quiz, so a restart cannot publish a different one.
    await this.save(day);
    return day;
  }

  /** `mirror` false: the day was read back from KV, so it is there already. */
  private async save(day: Day, mirror = true): Promise<void> {
    const end = shift(day.date, 2);
    const midnight = `${end}T00:00:00`;
    const initial = Date.parse(`${midnight}${isoLocal(new Date(`${midnight}Z`)).slice(-6)}`);
    const corrected = Date.parse(`${midnight}${isoLocal(new Date(initial)).slice(-6)}`);
    // Use the offset at local midnight; a forward jump can make midnight itself nonexistent.
    const boundary = localDay(new Date(corrected)) < end ? initial : corrected;
    const expiration = allFailed(day) ? Date.now() + 60_000 : boundary;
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
    await this.ctx.storage.deleteAll();
  }
}
