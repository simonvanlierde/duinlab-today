import type { Quote } from "../types";
import { getJson, safe } from "../util";

/** The quote of the day for `date`; null while ZenQuotes still serves another day's. */
export function parseQuote(body: unknown, date: string): Quote | null {
  const q = Array.isArray(body) ? body[0] : null;
  // Over the rate limit ZenQuotes answers 200 with a notice in place of a quote.
  if (!q || typeof q.q !== "string" || typeof q.a !== "string" || q.a === "Zen Quotes") return null;
  // a quote without a date cannot be checked, so it is kept
  if (typeof q.date === "string" && q.date !== date) return null;
  return {
    text: q.q,
    author: q.a,
    credit: { name: "ZenQuotes", url: "https://zenquotes.io/" },
  };
}

export const fetchQuote = (date: string) =>
  safe("zenquotes", async () => parseQuote(await getJson("https://zenquotes.io/api/today"), date));
