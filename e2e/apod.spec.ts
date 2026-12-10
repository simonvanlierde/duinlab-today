import { expect, test } from "@playwright/test";
import { imageHosts } from "./fixture-pictures";

const moon = "Moon & stars";
const note = "Example astronomy note for the preview. On the live page this text comes from NASA.";
const source = "https://science.nasa.gov/image-article/example-apod/";

test.beforeEach(async ({ page }) => {
  await page.route(imageHosts, (route) =>
    route.fulfill({
      path: "e2e/fixtures/picture.png",
      contentType: "image/png",
    }),
  );
});

test("picture context is available in the viewer, not on the paper", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("About this picture", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: `Look closer: ${moon}` }).click();
  const viewer = page.getByRole("dialog", { name: "Picture viewer" });
  const context = viewer.locator("details");
  await expect(viewer.getByRole("link", { name: moon })).toHaveAttribute("href", source);
  await expect(context).not.toHaveAttribute("open", "");
  await context.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(context.locator("p")).toHaveText(note);
  await expect(context.locator("p")).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByRole("region", { name: "Enlarged picture" })).toBeFocused();
  await expect(context).not.toHaveAttribute("open", "");
  await context.locator("summary").click();
  await expect(context).toContainText("Oil on canvas");
  await expect(context.getByRole("link", { name: "Read about this picture" })).toHaveAttribute(
    "href",
    "https://museum.example/notes/436535",
  );
  await page.keyboard.press("ArrowRight");
  await context.locator("summary").click();
  await expect(context).toContainText("12th-century crypt");
  await expect(viewer.getByRole("link", { name: /Wikimedia Commons/ })).toHaveAttribute("href", /creativecommons.org/);
  await page.keyboard.press("ArrowRight");
  await expect(context).toHaveCount(0);
});

test.describe("APOD without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the title still links to the picture's dated source page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: moon, exact: true })).toHaveAttribute("href", source);
  });
});
