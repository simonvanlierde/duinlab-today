/** An `<img>`'s src, srcset and sizes. */
export interface ImageSources {
  src: string;
  srcset?: string;
  sizes?: string;
}

/**
 * How wide a slide shows its picture: the page width on phones, about 45% of it from 1100px
 * (the grid stops at 1344px). The slide's box is 6:5 with object-fit: contain, so a narrower
 * picture shows at its height and needs fewer pixels.
 */
export function slideSizes(width?: number, height?: number): string {
  // at least 0.1, so a very tall picture never asks for no pixels at all
  const f = width && height ? Math.max(0.1, Math.min(1, ((width / height) * 5) / 6)) : 1;
  const scale = f < 1 ? ` * ${f.toFixed(2)}` : "";
  return `(min-width: 1100px) calc(min(45vw, 600px)${scale}), calc((100vw - 32px)${scale})`;
}

/** Boxes NASA's image server scales to; the 960 one is the plain src. */
const NASA_BOXES = [640, 960, 1600];
/** One smaller copy per host: Wikimedia serves only its standard thumbnail widths, and 500 is one. */
const SMALLER = { iiif: 640, wikimedia: 500 };
const UNVERIFIED = new Set(["www.artic.edu", "iip-thumb.smk.dk"]);

const withSizes = (src: string, sized: [string, number][], width?: number, height?: number): ImageSources =>
  sized.length > 1
    ? { src, srcset: sized.map(([url, w]) => `${url} ${w}w`).join(", "), sizes: slideSizes(width, height) }
    : { src };

/**
 * Smaller copies of a picture where its host resizes on request, worked out at render time so
 * stored days benefit too. Only NASA gets copies larger than the stored URL's own: the others
 * may refuse to scale past it. A host that can't resize keeps the stored URL alone.
 */
export function imageSources(url: string, width?: number | null, height?: number | null): ImageSources {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { src: url };
  }

  // NASA's feed links the original, several MB at 4000 px or more, under /dynamicimage/ with its
  // size in `w` and `h`, or under /content/dam/, which ignores `w`; the resizer serves that file
  // as /dynamicimage/assets/<the rest>
  const dam = u.pathname.startsWith("/content/dam/");
  if (u.hostname === "assets.science.nasa.gov" && (dam || u.pathname.startsWith("/dynamicimage/"))) {
    const path = dam ? `/dynamicimage/assets/${u.pathname.slice("/content/dam/".length)}` : u.pathname;
    const w = Number(u.searchParams.get("w")) || width || 0;
    const h = Number(u.searchParams.get("h")) || height || 0;
    const long = Math.max(w, h);
    // no size known, so no srcset: the 960 box alone
    if (!w || !h) return { src: `${u.origin}${path}?w=960&h=960&fit=clip` };
    const boxes = NASA_BOXES.filter((n) => n < long);
    const sized: [string, number][] = boxes.map((n) => [
      `${u.origin}${path}?w=${n}&h=${n}&fit=clip`,
      Math.round((w * n) / long),
    ]);
    if (long <= Math.max(...NASA_BOXES)) sized.push([url, w]);
    return withSizes(boxes.includes(960) ? sized[boxes.indexOf(960)][0] : url, sized, w, h);
  }

  // AIC (403 to scripts, and its docs name 843 as the cached size) and SMK's iip-thumb (timed
  // out) are unverified with other sizes, so they keep the stored URL
  if (UNVERIFIED.has(u.hostname)) return { src: url };
  // IIIF: .../full/960,/0/default.jpg
  const iiif = /\/full\/(\d+),\/0\/default\.jpg$/.exec(u.pathname);
  // Wikimedia thumbs only: .../thumb/a/ab/Name.jpg/960px-Name.jpg, or page1-960px- for a TIFF or PDF
  const thumb = u.hostname.endsWith(".wikimedia.org")
    ? /\/thumb\/.+\/((?:lossy-)?page\d+-)?(\d+)px-[^/]+$/.exec(u.pathname)
    : null;
  const stored = Number(iiif?.[1] ?? thumb?.[2]);
  const smaller = iiif ? SMALLER.iiif : SMALLER.wikimedia;
  if (!stored || smaller >= stored) return { src: url };
  const copy = new URL(url);
  copy.pathname = iiif
    ? u.pathname.replace(/\/full\/\d+,\//, `/full/${smaller},/`)
    : u.pathname.replace(/\/((?:lossy-)?page\d+-)?\d+px-([^/]+)$/, `/$1${smaller}px-$2`);
  return withSizes(
    url,
    [
      [copy.href, smaller],
      [url, stored],
    ],
    width ?? undefined,
    height ?? undefined,
  );
}
