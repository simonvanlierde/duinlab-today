import AxeBuilder from "@axe-core/playwright";
import { site } from "../src/lib/config";
import { clock, temperature } from "../src/lib/format";
import { expect, test } from "./base";
import { FIXTURE_DAY, middayOf } from "./sky";

test("configured paper uses its city, clock, units, sources and identity", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const day = await (await page.request.get("/today.json")).json();
  expect(day.date).toBe(FIXTURE_DAY);
  // the browser clock stands still mid-day in the city, so the painted clock cannot roll over
  const at = new Date(middayOf(day.date));
  await page.clock.setFixedTime(at);
  await page.goto("/");
  await page.locator("astro-island:not([ssr]) .games").waitFor();
  await expect(page).toHaveTitle(new RegExp(site.site.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await expect(page.locator("[data-clock]")).toHaveText(clock(at));
  await expect(page.locator("a.wx")).toHaveAttribute(
    "href",
    `https://www.meteoblue.com/en/weather/week/${site.location.latitude}N${site.location.longitude}E`,
  );
  await expect(page.locator(".games .game")).toHaveCount(site.games.length);
  await expect(page.locator(".pic .slide")).toHaveCount(day.pictures.length);
  expect(day.sun.sunrise.slice(0, 10)).toBe(day.date);
  expect(day.games.map((game: { id: string }) => game.id).sort()).toEqual(site.games.map((game) => game.id).sort());
  await expect(page.locator(".temp")).toContainText(String(temperature(day.weather.now.temperatureC)));
  expect(day.weather.now.temperatureC).toBe(4.6);
  expect(day.pictures.every((picture: { kind: string }) => site.content.pictures.includes(picture.kind as never))).toBe(
    true,
  );
  // the fixture has a Severe warning and a Minor statement the page leaves out
  if (site.content.warnings === "nws") {
    await expect(page.locator(".strip .warning")).toContainText(
      /^Severe: Winter Storm Warning until (tomorrow|[A-Z][a-z]{2}) \d{2}:\d{2}/,
    );
    expect(day.warnings).toHaveLength(1);
  } else expect(day.warnings).toEqual([]);
  // the radar fixture has rain in the nowcast; without radar the nowcast is dry and the fixture's likely hour shows
  const laterRain = page
    .locator(".strip")
    .getByRole("link", { name: /^rain likely from about \d{2}:\d{2} \(Open-Meteo\)$/ });
  await expect(laterRain).toHaveCount(site.content.radar === "none" ? 1 : 0);
  if (!site.content.tides) expect(day.tides).toBeNull();
  if (!site.content.sea) expect(day.sea).toBeNull();
  if (!site.content.events) expect(day.events).toBeNull();
  if (!site.content.events && !site.content.sea && !site.content.tides) {
    await expect(page.locator("body")).not.toContainText(/Scheveningen|This week in The Hague/);
  }
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${site.site.url}/`);
  const manifestRes = await page.request.get("/manifest.webmanifest");
  expect(manifestRes.headers()["content-type"]).toMatch(/^application\/manifest\+json/);
  expect((await manifestRes.json()).name).toBe(site.site.title);
  const robots = await page.request.get("/robots.txt");
  expect(robots.headers()["content-type"]).toMatch(/^text\/plain/);
  expect(await robots.text()).toContain(`${site.site.url}/sitemap.xml`);
  expect(await (await page.request.get("/sitemap.xml")).text()).toContain(`<loc>${site.site.url}/</loc>`);
  await page.screenshot({
    path: `test-results/city-${site.location.country}-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/about");
  await expect(page.locator("main")).toContainText(site.location.name);
  await expect(page.locator("main")).toContainText("midnight, local time");
  if (!site.content.events && !site.content.sea && !site.content.tides) {
    await expect(page.locator("main")).not.toContainText(/Scheveningen|Paard|Regentes|Amare|DenHaag/);
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(errors).toEqual([]);
});
