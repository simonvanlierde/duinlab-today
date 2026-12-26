import { isoLocal, shift } from "../day";
import type { Events, Happening } from "../types";
import { decodeEntities, getText, httpsUrl, safe } from "../util";

interface Venue {
  name: string;
  /** The page that lists the upcoming shows with their JSON-LD in one GET. */
  agenda: string;
  /** The venue's whole name as agenda/v1 may write it, so a namesake such as "Paardcafé" is kept. */
  listed: RegExp;
}
// Paard's home and agenda pages carry no JSON-LD. Its robots.txt only disallows /wp-admin.
export const PAARD: Venue = { name: "Paard", agenda: "https://www.paard.nl/event/", listed: /^(?:poppodium )?paard$/i };
// Without www, which redirects. Its robots.txt disallows nothing.
export const REGENTES: Venue = {
  name: "De Regentes",
  agenda: "https://theaterderegentes.nl/agenda/",
  listed: /^(?:theat(?:er|re) )?de (?:nieuwe )?regentes$/i,
};
const VENUES = [PAARD, REGENTES];
const answered = (failed: string[] = []) => VENUES.filter((v) => !failed.includes(v.name));
const PREVIEW = 5;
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

/** Day and time in Amsterdam: Paard writes local time with no offset; De Regentes' offset is converted. */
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
export function parseEvents(html: string, date: string, venue: Venue): Events | null {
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
        venue: venue.name,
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
    url: venue.agenda,
    credit: { name: venue.name, url: venue.agenda },
  };
}

/**
 * The venues' week, each venue failing on its own: `failed` names the ones without an answer,
 * and null means none had one. The link and credit are those of the first venue in the list that
 * answered, today or on an earlier try. A retry passes the day's `stored` events, keeps them and asks only
 * the failed venues. withAgenda sorts the items.
 */
export async function fetchEvents(date: string, stored: Events | null = null): Promise<Events | null> {
  const asked = VENUES.filter((v) => !stored || stored.failed?.includes(v.name));
  const found = await Promise.all(
    asked.map((v) => safe(`events ${v.name}`, async () => parseEvents(await getText(v.agenda), date, v))),
  );
  const failed = asked.filter((_, i) => !found[i]).map((v) => v.name);
  const [first] = answered(failed);
  if (!first) return null;
  return {
    items: [stored, ...found].flatMap((e) => e?.items ?? []),
    url: first.agenda,
    credit: { name: first.name, url: first.agenda },
    ...(failed.length > 0 && { failed }),
  };
}

const SITE_NAMES: Record<string, string> = {
  "www.paard.nl": "Paard",
  "theaterderegentes.nl": "De Regentes",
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
 * The venues' week plus the agenda's events that start this week (`date` through date+6), sorted.
 * The credit names each site that has an item; the venue stays on the item. The agenda's item for
 * a venue that answered is dropped, as its own page lists the show already.
 */
export function withAgenda(venues: Events | null, agenda: { items: AgendaItem[] } | null, date: string): Events | null {
  const last = shift(date, 6);
  const own = venues ? answered(venues.failed) : [];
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
        !EXCLUDED_VENUES.test(a.venue) &&
        !own.some((v) => v.listed.test(a.venue.trim())),
    )
    .map((a) => ({
      name: a.name,
      day: a.start,
      time: a.time,
      venue: a.venue,
      url: a.url,
    }));
  if (!venues && extra.length === 0) return null;
  const items = [...(venues?.items ?? []), ...extra].sort((a, b) =>
    `${a.day}T${a.time ?? "00:00"}`.localeCompare(`${b.day}T${b.time ?? "00:00"}`),
  );
  const site = (i: Happening) => new URL(i.url).hostname;
  const sites = [...new Set(items.map((i) => SITE_NAMES[site(i)] ?? site(i)))];
  return {
    items,
    url: venues?.url ?? PAARD.agenda,
    credit: {
      name:
        sites.join(", ") ||
        answered(venues?.failed)
          .map((v) => v.name)
          .join(", "),
      url: venues?.credit.url ?? PAARD.agenda,
    },
  };
}

/** The first five events, at most two per source when several sources are available. */
export function previewEvents(items: Happening[]): Happening[] {
  const site = (i: Happening) => new URL(i.url).hostname;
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
