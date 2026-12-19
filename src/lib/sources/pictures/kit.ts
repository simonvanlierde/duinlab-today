// Shared by the picture sources: one per file in this folder, registered in ../picture.ts.
import type { Picture } from "../../types";
import { seededRandom } from "../../util";

/** A picture's fields; `alt` defaults to the title and artist, the size to unknown. */
type Fields = Omit<Picture, "alt" | "width" | "height"> & Partial<Pick<Picture, "alt" | "width" | "height">>;

export function artwork(f: Fields): Picture {
  return {
    ...f,
    alt: f.alt || (f.by ? `${f.title}, by ${f.by}` : f.title),
    width: f.width ?? null,
    height: f.height ?? null,
  };
}

/** Panoramas and scrolls are a sliver in the strip: skip a picture wider or taller than this ratio. */
const MAX_RATIO = 3;

/** Unknown sizes pass: the pipeline reads them later. */
function showable(p: Picture): boolean {
  if (!p.width || !p.height) return true;
  const ratio = p.width / p.height;
  return ratio <= MAX_RATIO && ratio >= 1 / MAX_RATIO;
}

/** The first candidate that parses to a showable picture: a source asks for a few in case some don't. */
export function firstPicture<T>(candidates: readonly (T | null | undefined)[], parse: (c: T) => Picture | null) {
  for (const c of candidates) {
    const p = c == null ? null : parse(c);
    if (p && showable(p)) return p;
  }
  return null;
}

/** Windows a source tries per day: about 9% of Cleveland's windows of five hold no showable picture. */
const WINDOWS = 3;
/**
 * No new window starts after this: fetchPictures stops waiting at 5 s, but its deadline does
 * not cancel the work, so a later window would only spend subrequests.
 */
const WINDOWS_MS = 4000;

/**
 * A source's answer when it answered and has nothing usable for the date. A retry would ask the
 * same seeded windows and get the same answer, so the day stops asking it; null means it failed.
 */
export const NONE = "none";
export type PictureAnswer = Picture | typeof NONE | null;

/**
 * The day's picture from the first seeded window with a usable one. Each window starts at a
 * whole number in [0, n), seeded by source, date and attempt, so every visitor and every retry
 * gets the same picture; `window` may draw more from `rand`. A start already tried is skipped.
 * A throw ends the search: the source failed, its window was not empty. `began` is when the
 * source started, before any count request, since the source's deadline runs from then.
 * NONE once every window answered with nothing usable; null when time ran out first, as a retry
 * may reach the windows left. A window that fetches objects one by one calls `failed` when one
 * of them did not answer: the source then gives null, since a retry may get that object.
 */
export async function dayPick(
  kind: string,
  date: string,
  n: number,
  began: number,
  window: (start: number, rand: () => number, failed: () => void) => Promise<Picture | null>,
): Promise<PictureAnswer> {
  const tried = new Set<number>();
  let unanswered = false;
  const failed = () => {
    unanswered = true;
  };
  for (let i = 0; i < WINDOWS; i++) {
    if (Date.now() - began >= WINDOWS_MS) return null;
    const rand = seededRandom(`${kind}:${date}${i ? `:${i}` : ""}`);
    const start = Math.floor(rand() * n);
    if (tried.has(start)) continue;
    tried.add(start);
    const p = await window(start, rand, failed);
    if (p) return p;
  }
  return unanswered ? null : NONE;
}

/**
 * A window's result list. `[]` is a real empty answer; a missing list is an answer of another
 * shape (an error body with a 200), so it throws: the source failed, its window was not empty.
 */
export function list<T>(kind: string, items: T[] | undefined): T[] {
  if (!Array.isArray(items)) throw new Error(`${kind}: no result list`);
  return items;
}

/** A number from an API that sends sizes as text ("900"); null when absent or not positive. */
export function size(v: string | number | undefined): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
