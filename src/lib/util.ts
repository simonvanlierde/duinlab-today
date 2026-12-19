import { decodeHTMLAttribute } from "entities";
import { site } from "./config";

export const UA = `duinlab-today/1.0 (${site.site.url})`;
const TIMEOUT_MS = 4000;

/** True in a pull request preview build: fixtures answer every upstream request. */
declare const __PREVIEW__: boolean;
/** The e2e fixture server's origin in an e2e build, else "": production bundles leave the rewrite out. */
declare const __FIXTURE_ORIGIN__: string;

/** Whether fixtures answer every source (e2e and previews): they are dated today at any hour. */
export const fromFixtures = () => __PREVIEW__ || __FIXTURE_ORIGIN__ !== "";

/** `fetch` for a source: the fixture server in e2e, the built-in fixtures in a preview. */
export async function upstreamFetch(url: string, init: RequestInit): Promise<Response> {
  if (__PREVIEW__) return (await import("./preview-fixtures")).fixtureResponse(url);
  // `https://host/path?q` becomes `${origin}/host/path?q`
  if (__FIXTURE_ORIGIN__) return fetch(`${__FIXTURE_ORIGIN__}/${url.replace(/^https:\/\//, "")}`, init);
  return fetch(url, init);
}

/** A non-2xx answer, with its status for a caller that treats some as normal. */
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** `post` sends that body as JSON with a POST. */
export async function getText(url: string, accept = "*/*", post?: unknown): Promise<string> {
  const res = await upstreamFetch(url, {
    headers: {
      "user-agent": UA,
      accept,
      ...(post === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(post === undefined ? {} : { method: "POST", body: JSON.stringify(post) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // host and path only: a query string can carry an API key into the logs
  if (!res.ok) {
    const u = new URL(url);
    throw new HttpError(`${u.host}${u.pathname}: HTTP ${res.status}`, res.status);
  }
  return res.text();
}

export async function getJson<T>(url: string, accept = "application/json"): Promise<T> {
  return JSON.parse(await getText(url, accept)) as T;
}

/** Logs one JSON object, so Workers Logs can filter on each field. */
export function logWarn(msg: string, { error, ...fields }: { source?: string; date?: string; error?: unknown } = {}) {
  console.warn({
    msg,
    ...fields,
    ...(error !== undefined && { error: error instanceof Error ? error.message : String(error) }),
  });
}

/**
 * Runs a source; any failure (network, timeout, unexpected shape) becomes null. A null answer is
 * logged as `source empty`, as for most sources it means the page or feed changed shape. A source
 * whose null is a normal answer (clean air, a quote page not written yet) passes `emptyOk`.
 */
export async function safe<T>(name: string, run: () => Promise<T | null>, { emptyOk = false } = {}): Promise<T | null> {
  try {
    const value = await run();
    if (value === null && !emptyOk) logWarn("source empty", { source: name });
    return value;
  } catch (err) {
    logWarn("source failed", { source: name, error: err });
    return null;
  }
}

/**
 * `work`'s answer, or null once `ms` have passed; the work itself is not cancelled. With a
 * `name` the timeout is logged as that source being late; without one it is an expected cut-off.
 */
export function deadline<T>(work: Promise<T | null>, ms: number, name?: string): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      if (name) logWarn("source late", { source: name });
      resolve(null);
    }, ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** `s` when it is an https URL, else undefined: upstream links go into href and src. */
export const httpsUrl = (s: string | undefined) =>
  s && URL.canParse(s) && new URL(s).protocol === "https:" ? s : undefined;

// attribute rules: `&amp` without a semicolon decodes, but `&copy=` in a URL query stays as it is
export const decodeEntities = decodeHTMLAttribute;

/** Plain text from an HTML fragment; the page escapes it again when it renders. */
export function stripTags(html: string): string {
  let text = html;
  // repeat until stable: one pass leaves "<script" behind in "<scr<b>ipt"
  for (let prev = ""; prev !== text; ) {
    prev = text;
    text = text.replace(/<[^>]*>/g, "");
  }
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

/** 32-bit FNV-1a, enough to seed a per-day choice. */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Small seeded PRNG (mulberry32): the same seed gives the same sequence on every visit. */
export function seededRandom(seed: string): () => number {
  let a = hashString(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}
