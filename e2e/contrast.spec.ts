import { expect, test } from "./base";
import { pinSky, sunNow } from "./sky";

const STEP = 5 * 60000;
/** The first moment the sun passes `alt` going up or down. */
const crossing = (alt: number, rising: boolean) => (at: number) =>
  rising ? sunNow(at - STEP) < alt && sunNow(at) >= alt : sunNow(at - STEP) > alt && sunNow(at) <= alt;

// The sky's colours follow the sun's altitude; these five span its table from night to noon.
const PHASES: [string, (at: number) => boolean][] = [
  ["night", (at) => sunNow(at) < -12],
  ["sunrise", crossing(0, true)],
  ["noon", (at) => sunNow(at) >= sunNow(at - STEP) && sunNow(at) > sunNow(at + STEP)],
  ["golden hour", crossing(4, false)],
  ["civil twilight", crossing(-3, false)],
];

for (const [phase, pick] of PHASES) {
  test(`masthead text keeps 4.5:1 against the sky at ${phase}`, async ({ page }) => {
    await pinSky(page, pick, STEP);
    await page.goto("/");
    const texts = page.locator("header.sky .mast :is(h1, [data-clock], .occasion, .strip > li, .games-left):visible");
    await expect(texts.first()).toBeVisible();
    // each text's colour and box, read before the text is hidden
    const targets = await texts.evaluateAll((els) => {
      const sky = document.querySelector("header.sky")?.getBoundingClientRect();
      const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      if (!sky || !g) throw new Error("no sky");
      return els.map((el) => {
        // the canvas turns any CSS colour into sRGB bytes
        g.fillStyle = getComputedStyle(el).color;
        g.fillRect(0, 0, 1, 1);
        const r = el.getBoundingClientRect();
        return {
          text: el.textContent?.trim().slice(0, 40) ?? "",
          rgb: [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)],
          box: [r.left - sky.left, r.top - sky.top, r.width, r.height].map(Math.round),
        };
      });
    });
    // the sky alone behind the text: no glyphs, stars or orbs. Style attributes, since the CSP
    // refuses an inline style sheet.
    await page.locator("header.sky").evaluate((sky: HTMLElement) => {
      sky.style.setProperty("--stars", "0");
      for (const el of sky.querySelectorAll<HTMLElement>(".mast, .mast *")) {
        el.style.setProperty("color", "transparent", "important");
        el.style.setProperty("text-shadow", "none", "important");
      }
      for (const el of sky.querySelectorAll<HTMLElement>(".orb"))
        el.style.setProperty("visibility", "hidden", "important");
    });
    const shot = (await page.locator("header.sky").screenshot({ animations: "disabled" })).toString("base64");
    const worst = await page.evaluate(
      async ({ shot, targets }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${shot}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const g = canvas.getContext("2d");
        if (!g) throw new Error("no canvas");
        g.drawImage(img, 0, 0);
        // WCAG 2.2 relative luminance and contrast ratio
        const lum = ([r, gr, b]: number[]) => {
          const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
          return 0.2126 * lin(r) + 0.7152 * lin(gr) + 0.0722 * lin(b);
        };
        return targets.map(({ text, rgb, box: [x, y, w, h] }) => {
          const fg = lum(rgb);
          const { data } = g.getImageData(x, y, Math.max(1, w), Math.max(1, h));
          let ratio = Number.POSITIVE_INFINITY;
          for (let i = 0; i < data.length; i += 4) {
            const bg = lum([data[i], data[i + 1], data[i + 2]]);
            ratio = Math.min(ratio, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05));
          }
          return { text, ratio: Math.round(ratio * 100) / 100 };
        });
      },
      { shot, targets },
    );
    expect(worst.filter((t) => t.ratio < 4.5)).toEqual([]);
  });
}
