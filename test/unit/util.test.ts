import { afterEach, describe, expect, it, vi } from "vitest";
import { deadline, decodeEntities, httpsUrl, safe, stripTags } from "../../src/lib/util";

describe("decodeEntities", () => {
  it.each(["Beyoncé ©", "Beyonc&eacute; &copy;", "Beyonc&#233; &#169;", "Beyonc&#xE9; &#xA9;"])(
    "decodes equivalent text: %s",
    (text) => {
      expect(decodeEntities(text)).toBe("Beyoncé ©");
    },
  );

  it("uses HTML replacement characters for invalid numeric references", () => {
    expect(decodeEntities("&#1114112; &#xD800; &#0;")).toBe("� � �");
  });

  it("preserves case-sensitive names and unknown references", () => {
    expect(decodeEntities("&Eacute; &eacute; &NotEqualTilde; &unknown;")).toBe("É é ≂̸ &unknown;");
  });

  it("decodes a legacy entity without its semicolon in text", () => {
    expect(decodeEntities("Tom &amp Jerry")).toBe("Tom & Jerry");
  });

  it("leaves a bare ampersand in a URL query alone", () => {
    expect(decodeEntities("https://x/a?x=1&copy=2&notes=3")).toBe("https://x/a?x=1&copy=2&notes=3");
  });
});

describe("stripTags", () => {
  it("decodes text after removing markup and normalizes whitespace", () => {
    expect(stripTags("<p>Caf&eacute;&nbsp; &amp; &#x1F30A;</p>")).toBe("Café & 🌊");
    expect(stripTags("&lt;img src=x onerror=alert(1)&gt;")).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("source logging", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([
    ["an answer", { n: 1 }, []],
    ["nothing", null, [{ msg: "source empty", source: "wiktionary" }]],
  ])("logs a source that answers with %s only when it is empty", async (_, value, logged) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await safe("wiktionary", async () => value)).toEqual(value);
    expect(warn.mock.calls.map(([line]) => line)).toEqual(logged);
  });

  it.each([
    ["a named source", "met", [{ msg: "source late", source: "met" }]],
    ["an unnamed cut-off", undefined, []],
  ])("logs a timeout for %s", async (_, name, logged) => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = deadline(new Promise<null>(() => {}), 50, name);
    await vi.advanceTimersByTimeAsync(50);
    expect(await result).toBeNull();
    expect(warn.mock.calls.map(([line]) => line)).toEqual(logged);
  });

  it("does not log a source that answers within its deadline", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await deadline(Promise.resolve(1), 50, "met")).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("httpsUrl", () => {
  it.each(["", undefined, "http://example.org/a", "javascript:alert(1)", "//example.org/a", "not a url"])(
    "rejects %j",
    (s) => {
      expect(httpsUrl(s)).toBeUndefined();
    },
  );

  it("keeps an https URL as it is", () => {
    expect(httpsUrl("https://example.org/a?b=1&c=2")).toBe("https://example.org/a?b=1&c=2");
  });
});
