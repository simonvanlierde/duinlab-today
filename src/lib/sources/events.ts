import { isoLocal, shift } from "../day";
import type { Events, Happening } from "../types";
import { decodeEntities, getText, httpsUrl, safe } from "../util";

// The /event/ archive lists every upcoming show with its JSON-LD in one GET; the home and
// agenda pages carry none. robots.txt only disallows /wp-admin.
const AGENDA = "https://www.paard.nl/event/";
const PREVIEW = 5;
const SHOW_LENGTH_MS = 2 * 60 * 60 * 1000;
const EXCLUDED_VENUES = /(?:palace|paleis) noordeinde|namuso gallery|laan van meerdervoort\s+7\s*b|pulchri studio/i;
const BLOCK = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g;
const LOCAL = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/;

type Node = Record<string, unknown>;

/**
 * Paard writes most show names in capitals: those become title case ("MACY GRAY" to "Macy
 * Gray"). Names with any lower case are the venue's own styling and stay as they are.
 */
export function titleCase(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s\-/(&+])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
}

/** Every Event node in one JSON-LD value: a single object, an array, or an @graph. */
function eventNodes(v: unknown): Node[] {
  if (Array.isArray(v)) return v.flatMap(eventNodes);
  if (!v || typeof v !== "object") return [];
  const n = v as Node;
  const type = [n["@type"]].flat();
  const own = type.some((t) => typeof t === "string" && t.endsWith("Event")) ? [n] : [];
  return [...own, ...eventNodes(n["@graph"])];
}

/** Day and time in Amsterdam: Paard writes local time with no offset; an explicit offset is converted. */
function amsterdamStart(s: string): { day: string; time: string | null } | null {
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(s) && s.includes("T")) {
    const at = new Date(s);
    if (Number.isNaN(at.getTime())) return null;
    const iso = isoLocal(at);
    return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
  const m = LOCAL.exec(s);
  return m ? { day: m[1] as string, time: m[2] ?? null } : null;
}

/**
 * The next week of shows (`date` through date+6) from the page's JSON-LD: `items` is [] in a
 * week without shows, and the result is null when the page lists no shows at all.
 */
export function parseEvents(html: string, date: string): Events | null {
  const last = shift(date, 6);
  const found: (Happening & { start: string })[] = [];
  let shows = 0;
  for (const m of html.matchAll(BLOCK)) {
    let nodes: Node[];
    try {
      nodes = eventNodes(JSON.parse(m[1] as string));
    } catch {
      continue; // one broken block must not hide the rest
    }
    for (const n of nodes) {
      if (typeof n.name !== "string" || typeof n.startDate !== "string") continue;
      shows++;
      if (String(n.eventStatus ?? "").endsWith("EventCancelled")) continue;
      const start = amsterdamStart(n.startDate);
      const url = httpsUrl(typeof n.url === "string" ? n.url : undefined);
      const name = titleCase(decodeEntities(n.name).trim());
      if (!start || !url || !name || start.day < date || start.day > last) continue;
      found.push({
        name,
        day: start.day,
        time: start.time,
        venue: "Paard",
        url,
        start: `${start.day}T${start.time ?? "00:00"}`,
      });
    }
  }
  // no shows at all means the page changed; none this week (a summer break) is a real answer
  if (shows === 0) return null;
  found.sort((a, b) => a.start.localeCompare(b.start));
  return {
    items: found.map(({ start: _, ...h }) => h),
    url: AGENDA,
    credit: { name: "Paard", url: AGENDA },
  };
}

export const fetchEvents = (date: string) => safe("events", async () => parseEvents(await getText(AGENDA), date));

const SITE_NAMES: Record<string, string> = {
  "www.paard.nl": "Paard",
  "www.amare.nl": "Amare",
  "denhaag.com": "DenHaag.com",
};

/** One item of `agenda/v1` in KV, which a weekly job writes from Amare and denhaag.com. */
interface AgendaItem {
  venue: string;
  name: string;
  url: string;
  /** YYYY-MM-DD, Europe/Amsterdam */
  start: string;
  time: string | null;
  end: string | null;
}

/**
 * Paard's week plus the agenda's events that start this week (`date` through date+6), sorted.
 * The credit names
 * each site that has an item; the venue stays on the item.
 */
export function withAgenda(paard: Events | null, agenda: { items: AgendaItem[] } | null, date: string): Events | null {
  const last = shift(date, 6);
  const extra: Happening[] = (Array.isArray(agenda?.items) ? agenda.items : [])
    .filter(
      (a) =>
        a &&
        typeof a.name === "string" &&
        a.name.trim() &&
        typeof a.venue === "string" &&
        typeof a.start === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(a.start) &&
        (a.time === null || (typeof a.time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time))) &&
        a.start >= date &&
        a.start <= last &&
        httpsUrl(a.url) &&
        !EXCLUDED_VENUES.test(a.venue),
    )
    .map((a) => ({
      name: a.name,
      day: a.start,
      time: a.time,
      venue: a.venue,
      url: a.url,
    }));
  if (!paard && extra.length === 0) return null;
  const items = [...(paard?.items ?? []), ...extra].sort((a, b) =>
    `${a.day}T${a.time ?? "00:00"}`.localeCompare(`${b.day}T${b.time ?? "00:00"}`),
  );
  const site = (i: Happening) => new URL(i.url).hostname;
  const sites = [...new Set(items.map((i) => SITE_NAMES[site(i)] ?? site(i)))];
  return {
    items,
    url: paard?.url ?? AGENDA,
    credit: {
      name: sites.join(", ") || "Paard",
      url: paard?.credit.url ?? AGENDA,
    },
  };
}

/**
 * The first five events still worth going to at `now`, at most two per source when several sources
 * are available. The sources give no end time, so a show counts as over two hours after its start;
 * one without a start time stays all day.
 */
export function previewEvents(all: Happening[], now: Date): Happening[] {
  const site = (i: Happening) => new URL(i.url).hostname;
  const over = isoLocal(new Date(now.getTime() - SHOW_LENGTH_MS)).slice(0, 16);
  const items = all.filter((i) => !i.time || `${i.day}T${i.time}` > over);
  const perSite = new Set(items.map(site)).size > 1 ? 2 : PREVIEW;
  const taken = new Map<string, number>();
  return items
    .filter((i) => {
      const n = taken.get(site(i)) ?? 0;
      taken.set(site(i), n + 1);
      return n < perSite;
    })
    .slice(0, PREVIEW);
}
