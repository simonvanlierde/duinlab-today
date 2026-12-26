// Played-today state, kept in this browser only: the games island reads and writes it.
import { allPlayed as allPlayedOn, localDay, streak as run, shift } from "../lib/day";
import { lockedWrite } from "./locked";

export const KEY = "today.games.v1";

export const store = $state({
  /** localStorage was read; before that (server, no script) rows are plain links. */
  ready: false,
  /** localStorage is missing or throws: stay plain. */
  off: false,
  day: "",
  played: {} as Record<string, string[]>,
  ids: [] as string[],
});

async function save() {
  const write = () => {
    load();
    try {
      localStorage.setItem(KEY, JSON.stringify(store.played));
    } catch {
      // private window or full quota: keep progress for this visit
    }
  };
  await lockedWrite(KEY, write);
}

/** Saved plays from storage; unreadable JSON counts as none, and the next save replaces it. */
function parsed(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "{}");
  } catch {
    return {};
  }
}

function load() {
  try {
    const raw = parsed(localStorage.getItem(KEY));
    const clean: Record<string, string[]> = {};
    if (raw && typeof raw === "object") {
      for (const [id, days] of Object.entries(raw)) {
        if (Array.isArray(days))
          clean[id] = [...new Set([...(store.played[id] ?? []), ...days.filter((d) => typeof d === "string")])];
      }
    }
    store.played = { ...store.played, ...clean };
    store.off = false;
  } catch {
    store.off = true;
  }
  store.day = localDay();
  store.ready = true;
  syncPage();
}

export function allPlayed(): boolean {
  return allPlayedOn(store.ids, store.played, store.day);
}

/**
 * The page outside the island: every game played raises the sky to full day for the rest of the
 * day, and the masthead's link counts the games left.
 */
function syncPage() {
  const root = document.documentElement;
  if (!store.off && allPlayed()) root.setAttribute("data-whiteout", "");
  else root.removeAttribute("data-whiteout");
  document.dispatchEvent(new Event("sky"));
  const link = document.querySelector("[data-games-left]");
  const left = store.ids.length - playedCount();
  if (link && !store.off) link.textContent = `${left} ${left === 1 ? "game" : "games"} left`;
}

let wired = false;
export function init(ids: string[]) {
  store.ids = ids;
  load();
  if (wired) return;
  wired = true;
  // another tab, or a tab left open past local midnight
  addEventListener("storage", (e) => e.key === KEY && load());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load();
  });
}

export function isPlayed(id: string, day = store.day): boolean {
  return !!store.played[id]?.includes(day);
}

export async function mark(id: string) {
  // the clock's day, not the page's: the game sites start a new puzzle at local midnight
  store.day = localDay();
  if (isPlayed(id)) return;
  store.played[id] = [...(store.played[id] ?? []), store.day];
  syncPage();
  await save();
}

export function playedCount(): number {
  return store.ids.filter((id) => isPlayed(id)).length;
}

/** The last 14 days, oldest first; the last entry is today. */
export function ticks(id: string): boolean[] {
  return Array.from({ length: 14 }, (_, i) => isPlayed(id, shift(store.day, i - 13)));
}

/** Consecutive days played. Today not yet played does not break a run that reaches yesterday. */
export function streak(id: string): number {
  return run((day) => isPlayed(id, day), store.day);
}
