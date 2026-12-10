import { expect, test } from "@playwright/test";
import { imageHosts, SLIDES } from "./fixture-pictures";

// The page caps hold for the fixture day's content: a long real day can need a page more.
// An open overlay may leave a page of its own, so those get one more.
const CASES = [
  { path: "/", overlay: null, slides: SLIDES, image: "picture.png", pages: 3 },
  { path: "/", overlay: null, slides: SLIDES, image: "portrait.png", pages: 3 },
  { path: "/", overlay: "almanac", slides: SLIDES, image: "picture.png", pages: 4 },
  { path: "/", overlay: "picture-viewer", slides: SLIDES, image: "picture.png", pages: 4 },
  { path: "/yesterday", overlay: null, slides: 1, image: "picture.png", pages: 3 },
] as const;

for (const { path, overlay, slides: count, image, pages: cap } of CASES) {
  const name = `${path}${overlay ? ` with ${overlay} open` : ""}, ${image}`;
  test(`print lays out every picture and caption on ${name}`, async ({ page }, testInfo) => {
    await page.route(imageHosts, (r) =>
      r.fulfill({
        path: `e2e/fixtures/${image}`,
        contentType: "image/png",
      }),
    );
    await page.goto(path);
    if (count > 1) await expect(page.locator(".dots")).toBeVisible();
    if (overlay === "almanac") {
      await page.locator("button[popovertarget=almanac]:not([hidden])").first().click();
      await expect(page.locator("#almanac")).toBeVisible();
    } else if (overlay === "picture-viewer") {
      await page.getByRole("link", { name: "Look closer: Wheat Field with Cypresses" }).click();
      await expect(page.locator(".picture-viewer")).toBeVisible();
    }
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({ width: 794, height: 1123 });
    const slides = await page.locator(".slide").evaluateAll((slides) =>
      slides.map((slide) => {
        const r = slide.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }),
    );
    expect(slides).toHaveLength(count);
    await expect(page.locator(".slide figcaption:visible")).toHaveCount(count);
    for (const [i, box] of slides.entries()) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(794);
      expect(box.top).toBeGreaterThanOrEqual(slides[i - 1]?.bottom ?? 0);
    }
    // the picture keeps its own shape: no letterbox fill around it
    for (const background of await page
      .locator(".pic img")
      .evaluateAll((imgs) => imgs.map((img) => getComputedStyle(img).backgroundColor)))
      expect(background).toBe("rgba(0, 0, 0, 0)");
    // the caption follows its picture, whatever the picture's shape
    for (const gap of await page.locator(".slide figure").evaluateAll((figures) =>
      figures.map((figure) => {
        const img = figure.querySelector("img")?.getBoundingClientRect();
        const caption = figure.querySelector("figcaption")?.getBoundingClientRect();
        return img && caption ? caption.left - img.right : Number.NaN;
      }),
    ))
      expect(gap).toBeLessThanOrEqual(24);
    await expect(page.locator(".dots")).toBeHidden();
    await expect(page.locator("#almanac")).toBeHidden();
    await expect(page.locator(".arrow").first()).toBeHidden();
    await expect(page.locator(".more").first()).toBeHidden();
    await expect(page.locator(".picture-viewer")).toBeHidden();
    const file = `${path === "/" ? "paper" : "yesterday"}-${overlay ?? "plain"}-${image.replace(".png", "")}-${testInfo.project.name}`;
    await page.screenshot({ path: `test-results/print-${file}.png`, fullPage: true });
    const pdf = await page.pdf({
      path: `test-results/${file}.pdf`,
      format: "A4",
      margin: { top: "12mm", bottom: "12mm", left: "10mm", right: "10mm" },
    });
    // each page is one "/Type /Page" object; "/Type /Pages" is the page tree
    const pages = pdf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
    expect(pages).toBeGreaterThan(0);
    expect(pages).toBeLessThanOrEqual(cap);
  });
}
