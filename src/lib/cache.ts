import { configKey, site } from "./config";
import { logWarn } from "./util";

/** The Workers cache every request shares; undefined outside the Workers runtime, as in most unit tests. */
export const edgeCache = () => (globalThis as { caches?: { default?: Cache } }).caches?.default;

const keyFor = (name: string) => new Request(`${site.site.url}/__cache/${configKey}/${name}`);

/**
 * How long a value is fresh (`ttl`) and then still served while a request refreshes it in the
 * background (`stale`), both in seconds. A `stale` of 0 is for a failed fetch: retry soon, never
 * serve it past its ttl.
 */
interface Life {
  ttl: number;
  stale: number;
}

interface Stored<T> extends Life {
  value: T;
  /** Epoch ms of the fetch. */
  at: number;
}

type Freshness = "fresh" | "stale" | "expired";

export function freshness(ageMs: number, { ttl, stale }: Life): Freshness {
  if (ageMs < ttl * 1000) return "fresh";
  return ageMs < (ttl + stale) * 1000 ? "stale" : "expired";
}

/** Names being refreshed in this isolate, so a burst of views starts one refresh each. */
const refreshing = new Set<string>();
/** Epoch ms before which a stale name is not refreshed again after a refresh failed. */
const retryAt = new Map<string, number>();
const RETRY_MS = 60_000;

async function store<T>(cache: Cache, name: string, value: T, life: Life) {
  try {
    await cache.put(
      keyFor(name),
      new Response(JSON.stringify({ value, at: Date.now(), ...life } satisfies Stored<T>), {
        headers: {
          "content-type": "application/json",
          // the Cache API drops the entry once it is too stale to serve
          "cache-control": `public, max-age=${life.ttl + life.stale}`,
        },
      }),
    );
  } catch (err) {
    logWarn("cache put failed", { source: name, error: err });
  }
}

/**
 * Returns the JSON stored under `name` in the Workers cache. A fresh entry is returned as is; one
 * past its ttl but within its stale window is returned too, and `waitUntil` refreshes it behind
 * the response. With no usable entry it builds the value and stores it for `life(value)` (null:
 * not stored). A cache error never fails the request; with no cache at all it only builds.
 */
export async function cached<T>(
  cache: Cache | undefined,
  name: string,
  build: () => Promise<T>,
  life: (value: T) => Life | null,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<T> {
  if (!cache) return build();
  try {
    const hit = await cache.match(keyFor(name));
    if (hit) {
      const entry = (await hit.json()) as Stored<T>;
      const state = freshness(Date.now() - entry.at, entry);
      if (state === "stale" && !refreshing.has(name) && (retryAt.get(name) ?? 0) <= Date.now()) {
        refreshing.add(name);
        // a failed refresh leaves the older value to age out, and pauses retries so a down
        // upstream is not fetched on every view
        const failed = () => retryAt.set(name, Date.now() + RETRY_MS);
        waitUntil(
          build()
            .then(async (value) => {
              const next = life(value);
              if (next && next.stale > 0) {
                await store(cache, name, value, next);
                retryAt.delete(name);
              } else failed();
            })
            .catch((err) => {
              failed();
              logWarn("cache refresh failed", { source: name, error: err });
            })
            .finally(() => refreshing.delete(name)),
        );
      }
      if (state !== "expired") return entry.value;
    }
  } catch (err) {
    // a cache error or a corrupt entry: rebuild below
    logWarn("cache read failed", { source: name, error: err });
  }
  const value = await build();
  const next = life(value);
  if (next) await store(cache, name, value, next);
  return value;
}
