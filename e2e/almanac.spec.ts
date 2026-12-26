import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./base";
import { moonNow, pinSky, starNow } from "./sky";

test("the moon leads on keyboard opening and the rest of the almanac stays available", async ({ page }, testInfo) => {
  const at = await pinSky(page, (at) => moonNow(at).alt > 5);
  await page.goto("/?phase=night");
  const moon = page.locator("button[data-orb=moon]");
  await expect(moon).toBeVisible();
  await moon.focus();
  await page.keyboard.press("Enter");
  const almanac = page.locator("#almanac");
  await expect(almanac).toBeVisible();
  await expect(almanac.getByRole("heading", { name: "Moon", exact: true })).toBeFocused();
  await expect(almanac.locator(".almanac-selected > :first-child")).toHaveAttribute("data-almanac-body", "moon");
  await expect(almanac.locator(".almanac-group [data-almanac-body=sun]")).toHaveAttribute("data-almanac-body", "sun");
  // the heading names the body left under it
  await expect(almanac.locator("#almanac-sun-moon")).toHaveText("Sun");
  await expect(almanac.locator("[data-moon-line]")).toHaveCount(1);
  await expect(almanac).toContainText(/Moonrise \d\d:\d\d|No moonrise today/);
  await expect(almanac).toContainText(/Moonset \d\d:\d\d|No moonset today/);
  await expect(almanac).toContainText(/Sunrise \d\d:\d\d/);
  await expect(almanac).toContainText("Scheveningen");
  // the fixture orbit's morning pass after the fixed 21:00 clock; the evening ones are already over
  await expect(almanac.getByRole("heading", { name: "Space station tonight" })).toBeVisible();
  await expect(almanac).toContainText("ISS 06:39–06:46 tomorrow, from the south-west, very bright");
  await expect(almanac).not.toContainText("ISS 07:25");
  await expect(almanac.getByRole("link", { name: "Open-Meteo" })).toBeVisible();
  await page.clock.fastForward(60000);
  await expect(almanac.locator("[data-moon-line]")).toHaveText(moonNow(at + 60000).line);
  expect((await new AxeBuilder({ page }).include("#almanac").analyze()).violations).toEqual([]);
  await page.screenshot({
    path: `test-results/almanac-moon-${testInfo.project.name}.png`,
  });
  await page.keyboard.press("Escape");
  await expect(almanac).toBeHidden();
  await expect(moon).toBeFocused();
});

test("each planet leads with its own detail, and sun opening resets the order", async ({ page }, testInfo) => {
  await page.goto("/?phase=night");
  const almanac = page.locator("#almanac");
  for (const name of ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"]) {
    // Exercise every trigger even when today's geometry puts that planet below the horizon.
    await page.locator(`button[data-planet=${name}]`).evaluate((button: HTMLButtonElement) => button.click());
    await expect(almanac.getByRole("heading", { name, exact: true })).toBeVisible();
    const lead = almanac.locator(".almanac-selected > :first-child");
    await expect(lead).toHaveAttribute("data-almanac-body", name);
    await expect(lead).toBeVisible();
    await expect(lead).toContainText(/in the |No remaining observing window/i);
    // the heading names the planet, so its row does not repeat it
    await expect(lead.locator(".planet-name")).toBeHidden();
    expect(
      await lead.locator(".planet-window").evaluate((row) => getComputedStyle(row, "::first-letter").textTransform),
    ).toBe("uppercase");
    await expect(almanac.locator("[data-almanac-body=sun]")).toBeVisible();
    await expect(almanac.locator("[data-moon-line]")).toBeVisible();
    await expect(almanac.locator("#almanac-sun-moon")).toHaveText("Sun and moon");
    await expect(almanac.locator("[data-moon-line]")).toHaveCount(1);
    await expect(almanac.locator(".almanac-group [data-almanac-body=sun]")).toHaveCount(1);
    await page.keyboard.press("Escape");
  }
  await page.locator("button[data-orb=sun]").evaluate((button: HTMLButtonElement) => button.click());
  await expect(almanac.getByRole("heading", { name: "Sun", exact: true })).toBeVisible();
  await expect(almanac.locator(".almanac-selected > :first-child")).toHaveAttribute("data-almanac-body", "sun");
  await expect(almanac.locator("#almanac-sun-moon")).toHaveText("Moon");
  await expect(almanac.locator(".almanac-group [data-almanac-body=moon]")).toHaveCount(1);
  await expect(almanac.locator(".almanac-group [data-almanac-body=Saturn]")).toHaveCount(1);
  await page.screenshot({
    path: `test-results/almanac-sun-${testInfo.project.name}.png`,
  });
});

test("reopening on a short screen shows the newly selected object at the top", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/?phase=day");
  await page.locator("button[data-orb=sun]").click();
  const almanac = page.locator("#almanac");
  await expect(almanac).toBeVisible();
  await almanac.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await almanac.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.locator("button[data-planet=Jupiter]").evaluate((button: HTMLButtonElement) => button.click());
  await expect(almanac.getByRole("heading", { name: "Jupiter", exact: true })).toBeInViewport();
  await expect(almanac.locator(".almanac-selected > :first-child")).toBeInViewport();
  expect(await almanac.evaluate((el) => el.scrollTop)).toBe(0);
});

test("the selected star leads with its current position and stays current", async ({ page }, testInfo) => {
  const at = await pinSky(
    page,
    (at) =>
      starNow(at).name !== starNow(at + 1800000).name && moonNow(at).alt < -0.5 && moonNow(at + 1800000).alt < -0.5,
  );
  await page.goto("/?phase=night");
  await page.locator("button[data-orb=star]").click();
  const almanac = page.locator("#almanac");
  await expect(almanac.getByRole("heading", { name: "Star", exact: true })).toBeFocused();
  const lead = almanac.locator(".almanac-selected > :first-child");
  await expect(lead).toHaveAttribute("data-almanac-body", "star");
  await expect(lead).toHaveText(`${starNow(at).name}, ${Math.round(starNow(at).alt)}° above the horizon`);
  await expect(almanac.locator("[data-almanac-body=sun]")).toBeVisible();
  await expect(almanac.locator("[data-moon-line]")).toBeVisible();
  await page.clock.fastForward(1800000);
  const next = starNow(at + 1800000);
  await expect(lead).toHaveText(`${next.name}, ${Math.round(next.alt)}° above the horizon`);
  await expect(page.locator("button[data-orb=star]")).toHaveAttribute("aria-label", `${next.name}: sun and moon times`);
  await page.screenshot({
    path: `test-results/almanac-star-${testInfo.project.name}.png`,
  });
  await page.keyboard.press("Escape");
  await page.locator("button[data-orb=sun]").evaluate((button: HTMLButtonElement) => button.click());
  await expect(almanac.locator("[data-almanac-body=star]")).toBeHidden();
});

test.describe("the almanac without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("native sky controls still open the complete overview", async ({ page }) => {
    await page.goto("/");
    await page.locator("button[popovertarget=almanac]:not([hidden])").first().focus();
    await page.keyboard.press("Enter");
    const almanac = page.locator("#almanac");
    await expect(almanac).toBeVisible();
    await expect(almanac.getByRole("heading", { name: "Almanac", exact: true })).toBeVisible();
    await expect(almanac).toContainText(/Sunrise \d\d:\d\d/);
    await expect(almanac).toContainText(/Moonrise \d\d:\d\d|No moonrise today/);
    await expect(almanac).toContainText(/Moonset \d\d:\d\d|No moonset today/);
    await expect(almanac).toContainText(/% lit/);
    await expect(almanac).toContainText("Scheveningen");
    if (await page.locator("button[data-orb=star]").isVisible())
      await expect(almanac.locator("[data-star-line]")).toHaveText(/.+, \d+° above the horizon/);
  });
});
