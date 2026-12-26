import { expect, it } from "vitest";
import { parseWord } from "../../src/lib/sources/wiktionary";
import feed from "./fixtures/wiktionary.atom?raw";

function atom(sense: string) {
  const html = `<b><span id="WOTD-rss-title">Mamie pink</span></b> <i>n</i><div id="WOTD-rss-description"><ol><li>${sense}</li></ol></div>`;
  return `<feed><entry><id>/wotd/20261114</id><summary type="html">${html.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</summary></entry></feed>`;
}

it.each([
  ["in a nested list", (panel: string) => `<dl><dd>${panel}</dd></dl>`],
  ["in the sense itself", (panel: string) => panel],
])("omits Wiktionary's colour-swatch caption %s from the definition", (_, wrap) => {
  const definition = "(US) A light rosy pink colour with a slight orangish tinge.";
  const swatch =
    '<div class="color-panel mw-no-invert">Mamie pink: <span style="background-color:#F3CAC5; display:inline-block; width:80px">&nbsp;</span></div>';
  expect(parseWord(atom(definition + wrap(swatch)), "2026-11-14")?.gloss).toBe(definition);
});

it("keeps the word when it occurs in the definition itself", () => {
  const definition = "Mamie pink: a light rosy pink colour.";
  expect(parseWord(atom(definition), "2026-11-14")?.gloss).toBe(definition);
});

// the recorded feed's own entries
it.each([
  // a grammar label goes
  ["2026-11-02", "deadname", /^To refer to \(someone, especially a transgender person .* by a previous name\.$/],
  // a field, period or register label stays: the definition holds only there
  ["2026-11-03", "myonymy", /^\(anatomy, obsolete, rare\) A nomenclature of the muscles\.$/],
  // the grammar goes from a mixed label, and the finance sub-sense goes with its list
  ["2026-11-04", "lame duck", /^\(idiomatic, informal\) A person or thing that is unable .* or inefficient\.$/],
  // a sense that is only a label takes its first sub-sense
  ["2026-11-01", "metonymy", /^\(rhetoric\) The use of a single characteristic .* producing this\.$/],
])("shows one plain definition on %s, %s", (date, word, gloss) => {
  const parsed = parseWord(feed, date);
  expect(parsed?.word).toBe(word);
  expect(parsed?.gloss).toMatch(gloss);
});

it.each([
  ["(transitive) To dull.", "To dull."],
  ["(transitive, intransitive) To dull.", "To dull."],
  ["(chiefly in the plural) Odds and ends.", "Odds and ends."],
  ["(countable and uncountable, law) A plea.", "(law) A plea."],
  ["(of a person) Tall.", "(of a person) Tall."],
  ["To dull. (specifically, transitive)", "To dull. (specifically, transitive)"],
  ["To dull.<dl><dd>He dulled it.</dd></dl><ul><li>1850, a quotation</li></ul>", "To dull."],
  ["To dull.<ol><li>(specifically) To dull by use.</li></ol>", "To dull."],
])("reads %s as %s", (sense, gloss) => {
  expect(parseWord(atom(sense), "2026-11-14")?.gloss).toBe(gloss);
});
