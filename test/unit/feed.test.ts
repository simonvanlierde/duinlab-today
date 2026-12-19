import sax from "sax";
import { describe, expect, it } from "vitest";
import type { Day } from "../../src/lib/build";
import { configKey, site } from "../../src/lib/config";
import { atomFeed } from "../../src/lib/feed";

interface Node {
  name: string;
  attributes: Record<string, string>;
  text: string;
  children: Node[];
}

/** Parses with a strict XML parser, which throws on anything that isn't well-formed. */
function parse(xml: string): Node {
  const parser = sax.parser(true, { xmlns: false });
  const root: Node = { name: "", attributes: {}, text: "", children: [] };
  const stack = [root];
  // without xmlns every attribute is a plain string
  parser.onopentag = (tag) => {
    const node = { name: tag.name, attributes: tag.attributes as Record<string, string>, text: "", children: [] };
    stack.at(-1)?.children.push(node);
    stack.push(node);
  };
  parser.onclosetag = () => void stack.pop();
  parser.ontext = (t) => {
    const top = stack.at(-1);
    if (top) top.text += t;
  };
  parser.onerror = (e) => {
    throw e;
  };
  parser.write(xml).close();
  return root.children[0];
}

const child = (n: Node, name: string) => n.children.filter((c) => c.name === name);
const one = (n: Node, name: string) => {
  const [found, ...more] = child(n, name);
  expect(found, `<${name}> in <${n.name}>`).toBeDefined();
  expect(more).toHaveLength(0);
  return found;
};

const day = (date: string, title: string): Day =>
  ({
    date,
    generatedAt: `${date}T00:31:00.000Z`,
    featured: { title, url: "https://en.wikipedia.org/wiki/A?b=1&c=2", extract: "", credit: { name: "", url: "" } },
    word: { word: "sax", gloss: 'a "cutting" tool <for slate>', url: "https://en.wiktionary.org/wiki/sax" },
    pictures: [{ title: "Dunes & sea", pageUrl: "https://commons.wikimedia.org/wiki/File:D.jpg" }],
  }) as unknown as Day;

describe("the Atom feed", () => {
  // today was retried at 06:00 with nothing new; yesterday was stored before changedAt existed
  const today = {
    ...day("2026-12-11", "Rock & <roll>"),
    generatedAt: "2026-12-11T06:00:00.000Z",
    changedAt: "2026-12-11T00:31:00.000Z",
  };
  const yesterday = { ...day("2026-12-10", "Plain"), featured: null, pictures: [] } as Day;
  const feed = parse(atomFeed([today, yesterday]));

  it("is an Atom feed with the elements RFC 4287 requires", () => {
    expect(feed.name).toBe("feed");
    expect(feed.attributes.xmlns).toBe("http://www.w3.org/2005/Atom");
    expect(one(feed, "id").text).toMatch(/^tag:/);
    expect(one(feed, "title").text).toBe(site.site.title);
    expect(one(feed, "updated").text).toBe("2026-12-11T00:31:00.000Z");
    expect(one(one(feed, "author"), "name").text).toBe(site.site.title);
    expect(child(feed, "link").find((l) => l.attributes.rel === "self")?.attributes.href).toBe(
      `${site.site.url}/feed.xml`,
    );
  });

  // a reader keeps an entry's link past midnight, when /yesterday holds another day
  it("has one entry per day, newest first, with a stable id, each linking the site", () => {
    const entries = child(feed, "entry");
    expect(entries).toHaveLength(2);
    const host = new URL(site.site.url).host;
    expect(entries.map((e) => one(e, "id").text)).toEqual([
      `tag:${host},2026:${configKey}/2026-12-11`,
      `tag:${host},2026:${configKey}/2026-12-10`,
    ]);
    expect(entries.map((e) => one(e, "title").text)).toEqual(["Friday 11 December 2026", "Thursday 10 December 2026"]);
    expect(entries.map((e) => one(e, "updated").text)).toEqual([today.changedAt, yesterday.generatedAt]);
    expect(entries.map((e) => one(e, "link").attributes.href)).toEqual([`${site.site.url}/`, `${site.site.url}/`]);
  });

  it("escapes the day's text, and leaves out what the day lacks", () => {
    const [first, second] = child(feed, "entry").map((e) => one(e, "content"));
    expect(first.attributes.type).toBe("html");
    expect(first.text).toBe(
      '<p>Featured article: <a href="https://en.wikipedia.org/wiki/A?b=1&amp;c=2">Rock &amp; &lt;roll&gt;</a></p>' +
        '<p>Word of the day: <a href="https://en.wiktionary.org/wiki/sax">sax</a>, a &quot;cutting&quot; tool &lt;for slate&gt;</p>' +
        '<p>Picture: <a href="https://commons.wikimedia.org/wiki/File:D.jpg">Dunes &amp; sea</a></p>',
    );
    expect(second.text).not.toMatch(/Featured|Picture/);
  });
});
