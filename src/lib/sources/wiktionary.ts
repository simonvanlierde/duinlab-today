import type { Word } from "../types";
import { decodeEntities, getText, safe, stripTags } from "../util";

const POS: Record<string, string> = {
  n: "noun",
  v: "verb",
  adj: "adjective",
  adv: "adverb",
  prep: "preposition",
  pron: "pronoun",
  conj: "conjunction",
  interj: "interjection",
  phrase: "phrase",
  prov: "proverb",
};

/** Words that make a label pure grammar, which a reader of the definition does not need. */
const GRAMMAR =
  /^(?:(?:also|and|or|often|usually|chiefly|sometimes|now|not|in|the|transitive|intransitive|ambitransitive|ditransitive|reflexive|copulative|stative|countable|uncountable|attributive|attributively|predicative|predicatively|comparable|singular|plural)(?:\s+|$))+$/i;

/** Drops the grammar from a leading "(transitive, law)"; a field, place or register stays, since it limits the meaning. */
const withoutGrammar = (text: string) =>
  text.replace(/^\(([^()]*)\)\s*/, (label, inside: string) => {
    const parts = inside.split(/,\s*/);
    const kept = parts.filter((part) => !GRAMMAR.test(part));
    if (kept.length === parts.length) return label;
    return kept.length ? `(${kept.join(", ")}) ` : "";
  });

/**
 * The first list item's own text, without the sub-senses, examples and quotations nested in it as
 * lists. An item that is only a label, such as "(rhetoric)", goes on with its first sub-sense.
 */
function firstSense(html: string): string {
  const start = /<li\b[^>]*>/.exec(html);
  if (!start) return "";
  const item = html.slice(start.index + start[0].length);
  let depth = 0;
  let own = "";
  let from = 0;
  let nested = item.length;
  for (const tag of item.matchAll(/<(\/?)(ol|ul|dl|li)\b[^>]*>/g)) {
    if (depth === 0) own += item.slice(from, tag.index);
    from = tag.index + tag[0].length;
    if (tag[2] === "li") {
      if (depth === 0) break;
    } else {
      if (depth === 0) nested = Math.min(nested, tag.index);
      depth += tag[1] ? -1 : 1;
      if (depth < 0) break;
    }
  }
  const text = withoutGrammar(stripTags(own));
  return /^(?:\([^()]*\))?$/.test(text) ? `${text} ${firstSense(item.slice(nested))}`.trim() : text;
}

/**
 * The atom feed holds a week of entries keyed by the UTC day; take the one for `date`. Just
 * after Amsterdam midnight it is not out yet: null, so the day retries rather than keeping
 * yesterday's word.
 */
export function parseWord(atom: string, date: string): Word | null {
  const entries = atom.split("<entry>").slice(1);
  const entry = entries.find((e) => e.includes(`/wotd/${date.replaceAll("-", "")}`));
  const summary = /<summary[^>]*>([\s\S]*?)<\/summary>/.exec(entry ?? "")?.[1];
  if (!summary) return null;
  const html = decodeEntities(summary);
  const word = /<span id="WOTD-rss-title">([^<]+)<\/span>/.exec(html)?.[1]?.trim();
  if (!word) return null;
  const posAbbr = /id="WOTD-rss-title"[\s\S]*?<\/b>\s*<i>([^<]+)<\/i>/.exec(html)?.[1]?.trim();
  const desc = html.slice(html.indexOf('id="WOTD-rss-description"'));
  // Colour-swatch captions belong to the illustration, not the definition.
  const gloss = firstSense(
    desc.replace(/<div\b[^>]*class=["'][^"']*\bcolor-panel\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, ""),
  );
  if (!gloss) return null;
  return {
    word,
    gloss,
    partOfSpeech: posAbbr ? (POS[posAbbr] ?? posAbbr) : null,
    url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}`,
    credit: {
      name: "Wiktionary",
      url: "https://en.wiktionary.org/wiki/Wiktionary:Word_of_the_day",
    },
  };
}

// null until the feed has the date's entry, at 00:00 UTC: the day retries
export const fetchWord = (date: string) =>
  safe(
    "wiktionary",
    async () =>
      parseWord(
        await getText("https://en.wiktionary.org/w/api.php?action=featuredfeed&feed=wotd&feedformat=atom"),
        date,
      ),
    { emptyOk: true },
  );
