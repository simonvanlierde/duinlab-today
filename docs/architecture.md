# Architecture

This page is for people changing the code. It names each module, follows a request and the hourly
cron through them, and lists every place data is kept. The [README](../README.md#how-it-works) has
the overview for readers, and [DEVELOPMENT.md](../DEVELOPMENT.md) has setup and test commands.

## Module map

One Cloudflare Worker runs everything. The modules below are grouped in the order data moves
through them: from the sources, through the day build and its storage, to the page and the browser.

### Worker entry and configuration

- [`src/worker.ts`](../src/worker.ts): the Worker. `fetch` goes to Astro; `scheduled` runs the hourly refresh. Exports the Durable Object class.
- [`src/middleware.ts`](../src/middleware.ts): adds the response headers to every rendered page.
- `src/lib/headers.ts`: those headers. The CSP itself is in `astro.config.mjs`.
- `src/lib/config.ts`: the site configuration and its `configKey`, both build-time constants. Also the forecast link.
- `src/lib/picture-sources.ts`: every picture source a configuration can list. It has no imports, so the config validation can read it.
- `src/lib/env.d.ts`: the `NASA_API_KEY` secret on the Worker's `Env`.
- `scripts/site-config.mjs`: reads and validates `site.toml`, and hashes the location into `configKey`.

### Sources

Each source fetches one section and returns `null` (or `[]`) when it fails. A failed source never
fails the day. A picture source that answered but has nothing usable for the date returns `NONE`
instead: the day lists it in `noPicture` and stops asking it.

- `src/lib/util.ts`: `upstreamFetch`, `getText`, `getJson`, `safe`, `deadline` and `logWarn`. Every source fetches through `upstreamFetch`.
- `src/lib/sources/wikipedia.ts`: the featured article, Did you know, On this day and the picture of the day, from one feed.
- `src/lib/sources/wiktionary.ts`: the word of the day.
- `src/lib/sources/quote.ts`: the quote: Wikiquote's quote of the day, else ZenQuotes'. Neither is asked before 00:30 UTC on the date.
- `src/lib/sources/trivia.ts`: the Open Trivia DB quiz, shuffled with the date as the seed.
- `src/lib/sources/tides.ts`: Rijkswaterstaat tides.
- `src/lib/sources/events.ts`: the agendas of Paard and De Regentes, one request each, and the merge with the `agenda/v1` feed.
- `src/lib/sources/weather.ts`: Open-Meteo, Buienradar, and the merge with the `rain/v1` feed.
- `src/lib/sources/sea.ts`: sea temperature, from Open-Meteo's marine model.
- `src/lib/sources/aurora.ts`: NOAA SWPC's Kp forecast, the Kp the configured latitude needs, and `auroraTonight`, which checks the night on each request.
- `src/lib/sources/warnings.ts`: active National Weather Service alerts for the configured point, for `content.warnings = "nws"`.
- `src/lib/sources/iss.ts`: the space station's orbit (a TLE) from ARISS, turned into the day's visible passes.
- `src/lib/sources/recipes.ts`: the recipe RSS feeds.
- `src/lib/sources/picture.ts`: runs the configured picture sources, merges them in `PICTURE_ORDER` and reads unknown image sizes.
- `src/lib/sources/pictures/kit.ts`: shared helpers for the picture adapters, including the daily pick.
- `src/lib/sources/pictures/{aic,apod,cleveland,met,rijks,smk,wellcome}.ts`: one adapter per picture source. [Adding a source](adding-a-source.md) covers them.

### Day build

- `src/lib/build.ts`: `buildDay`. The `SECTIONS` table maps each section to the setting that shows it. `buildDay` keeps every section and picture the stored day already has and fetches only the missing ones. It also works out the day's astronomy once (`astronomy`: moon times, the occasion line, the planet nights). `configured` fits a stored day to the current settings; `incomplete` and `allFailed` decide when to retry. A picture source in the day's `noPicture` is neither asked again nor waited for.
- `src/lib/day.ts`: local days in the configured time zone (`localDay`, `shift`, `localMidnight`). Also `allPlayed`, which the browser uses too.
- `src/lib/sun.ts`: sunrise, sunset, twilight, the sun's altitude and the sky phase. The moon's phase for the day.
- `src/lib/types.ts`: the shape of the day, as rendered and as served at `/today.json`.

### Coordinator and storage

- `src/lib/day-coordinator.ts`: `DayCoordinator`, the Durable Object that owns one day. `day(now)` answers requests; `refresh(now)` builds or refills; it mirrors the day to KV.
- `src/lib/today.ts`: what pages call. `getToday` joins the stored day with the KV feeds and the cached weather, sea, recipes, Kp forecast and warnings. Also `getYesterday`, `refreshDay` and `readWeather`.
- `src/lib/cache.ts`: `cached`, the stale-while-revalidate wrapper around the Workers Cache API.

### Render

- `src/pages/index.astro`: the front page. `?phase=` forces a sky phase.
- `src/pages/yesterday.astro`: yesterday's stored day, while it is still kept.
- `src/pages/today.json.ts`: the same data as JSON, with CORS open.
- `src/pages/feed.xml.ts` and `src/lib/feed.ts`: the Atom feed of today and yesterday, from the stored days (`getDays`) without the live feeds.
- `src/pages/about.astro` and `src/pages/404.astro`: plain pages.
- `src/pages/sitemap.xml.ts`, `src/pages/robots.txt.ts` and `src/pages/manifest.webmanifest.ts`: the last two are prerendered at build time.
- `src/layouts/Base.astro`: the document shell. It paints the first sky on the server and adds the sky boot script. `src/layouts/Plain.astro` wraps the plain pages.
- `src/components/{Masthead,Dune,Cue,Quote,Foot}.astro`: page parts with no script.
- `src/lib/format.ts`: the text of times, dates, and the weather, UV, aurora, warning and sun lines.
- `src/lib/moon-times.ts`: moonrise and moonset for the almanac, worked out when the day is built.
- `src/lib/planets.ts`: planet positions, with Astronomy Engine. `planetNights` finds each planet's window for a night when the day is built; `planetsTonight` trims the stored window to now on each request.
- `src/lib/iss.ts`: space station passes, with satellite.js. `issPasses` finds the visible passes when the day is built; `issLines` drops the ones already over on each request.
- `src/lib/occasions.ts`: Dutch holidays and sky events for the line under the date, worked out when the day is built.
- `src/lib/sky-events.ts`: full moons, meteor showers, solstices and eclipses, with Astronomy Engine.
- `src/lib/games.ts`: the configured games, sorted by name.
- `src/lib/image-sources.ts`: the `src` and `srcset` for a picture, for hosts that resize.

### Browser

- `src/components/boot.ts`: the inline sky script. It moves the sky, the sun, the moon and the planets with the browser clock.
- `src/components/sky.ts`: the sky colour table and body positions. The server and the boot script both use them.
- `src/lib/moon.ts`: the moon, the bright star and the planets' altitude, cheap enough for the browser.
- `src/components/Pictures.astro` and `src/components/pictures.ts`: the picture strip. The script adds the arrows, dots and the full-size viewer. `src/components/viewer.ts` holds its arithmetic: slide index, zoom, framing and swipes.
- `src/lib/backdrop.ts`: finds a picture's plain backdrop, so the viewer can crop it.
- `src/components/Quiz.svelte` and `src/components/quiz.ts`: the quiz island and its saved answers.
- `src/components/Games.svelte` and `src/components/games.svelte.ts`: the games island, its played marks and streaks.
- `src/components/locked.ts`: `lockedWrite`, so two tabs don't overwrite each other's progress.

### Tests and previews

- `src/lib/fixtures.ts`: canned answers for every upstream host. [Fixtures](#fixtures) explains them.
- `src/lib/preview-fixtures.ts`: serves those answers inside a pull request preview build.

## Request path

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as index.astro
  participant T as today.ts
  participant C as DayCoordinator
  participant K as KV DAYS
  participant X as Cache API
  B->>P: GET /
  P->>T: getToday(now)
  par in parallel
    T->>C: day(now)
    C-->>T: stored day (or built now)
  and
    T->>K: agenda/v1, rain/v1
  and
    T->>X: weather, sea, recipes, Kp, warnings
  end
  T-->>P: Today
  P-->>B: HTML with the data and the sky script
```

1. `getToday` asks the coordinator for the day at `now`. Its name is `<configKey>/<date>`, so each
   configuration has one coordinator per local day.
2. The coordinator returns its stored day. With none stored, it adopts the KV mirror's copy after
   checking it. With no usable copy either, it builds the day before it answers.
3. A stored day that is still incomplete is served as it is. The coordinator refills it in the
   background, at most once every 10 minutes.
4. In parallel, `getToday` reads the KV feeds and the cached weather, sea, recipes, Kp forecast and warnings. Games come
   from the build-time configuration.
5. The page reads the moon times, the occasion line, the planet nights and the space station passes
   from the day, and trims the planet windows and passes to `now`. It runs no Astronomy Engine or
   orbit search: those cost up to seconds of CPU in a fresh isolate, and the Workers free plan
   allows 10 ms per request. The response carries a
   `Server-Timing` header with `do` (the coordinator) and `cache` (the live feeds).
6. When the day can't be read, `todayOrUnavailable` returns a 503 with `retry-after: 30`.

`/today.json` takes the same path. `/yesterday` calls `getYesterday`, which only reads a stored day
and never builds one.

## Cron path

1. At five past every hour, `scheduled` calls `refreshDay(now)`.
2. The coordinator for today's local date runs `refresh`. One build runs at a time; a second caller
   gets the same promise.
3. A day that is already complete is left as it is. Otherwise `buildDay` fetches only what the stored
   day lacks.
4. The coordinator saves the day and sets its expiry alarm, then writes the KV mirror.

The first run after local midnight builds the new day, with the space station's passes from local
midnight to the next dawn. The passes are fixed then: later runs don't work them out again. Later runs fill sources that failed, and pick up APOD once NASA publishes it. A picture source that answered with nothing usable for the day, such as an APOD video without a still, is not asked again. It stays off until the next day, also when a deploy or a configuration change later that day would have given it a picture.

## Where data is kept

| Store | Key | Kept for | Written by | Read by |
|---|---|---|---|---|
| Durable Object storage | `day` (with the day's space station passes), in the object named `<configKey>/<date>` | Until local midnight two days after `date`, by alarm. A day with every source failed: 1 minute | `DayCoordinator.save` | `DayCoordinator.read` |
| Durable Object storage | `issAt`, the last ARISS request, in the same object | Deleted with the day | `DayCoordinator.rebuild`, only when the build finds no edge cache | `DayCoordinator.rebuild`, to keep ARISS requests 2 hours apart |
| KV `DAYS` mirror | `day/v3/<configKey>/<date>` | Same expiry as the stored day. A day with every source failed is not mirrored | `DayCoordinator.save` | `DayCoordinator.read`, only when the object has no day stored |
| KV `DAYS` feed | `rain/v1` | Set by the job; ignored once 45 minutes old | A scheduled job outside this repository | `getToday`, edge copy up to 5 minutes old, when `radar = "knmi"` |
| KV `DAYS` feed | `agenda/v1` | Set by the job | A scheduled job outside this repository | `getToday`, edge copy up to 1 hour old, when `events = true` |
| Cache API | `<site url>/__cache/<configKey>/weather/v4/<date>` | Fresh 15 minutes, then served stale for 2 hours | `cached` in `readWeather` | Every page: the front page, and the sky's colour on the others |
| Cache API | `<site url>/__cache/<configKey>/sea` | Fresh 1 hour, then stale for 6 hours | `cached` in `getToday` | `getToday`, when `sea = true` |
| Cache API | `<site url>/__cache/<configKey>/recipes` | Fresh 3 hours, then stale for 6 hours | `cached` in `getToday` | `getToday` |
| Cache API | `<site url>/__cache/<configKey>/kp` | Fresh 3 hours, then stale for 6 hours | `cached` in `getToday` | `getToday`, unless the latitude never sees aurora |
| Cache API | `<site url>/__cache/<configKey>/warnings` | Fresh 10 minutes, then stale for 1 hour. A warning past its end is dropped on read | `cached` in `getToday` | `getToday`, when `warnings = "nws"` |
| Cache API | `<site url>/__cache/<configKey>/iss-tle` | 2 hours, a failure too, never stale | `cached` in `fetchIss` | `buildDay`, while the day's `iss` is null |
| Browser `localStorage` | `today.games.v1` | Until the visitor clears it | The games island | The games island, the boot script, the end-of-paper line (CSS, through `data-whiteout`) |
| Browser `localStorage` | `today.quiz.v1` | Until the visitor clears it | The quiz island | The quiz island, the end-of-paper line (CSS, through `data-quiz-done`) |
| Browser `localStorage` | `today.sunrise.v1` | Until the visitor clears it | The boot script | The boot script |

Notes on the table:

- A failed fetch through `cached` is kept for 1 minute and never served stale, so a source that is
  down is not asked on every view. The exception is `iss-tle`: a failure is kept 2 hours like an
  answer, so a day whose orbit fetch failed asks ARISS at most 12 times a day.
- `configKey` is a hash of the location only (latitude, longitude, time zone), so a change to the
  content settings keeps the stored day and its quiz. The Hague maps to the key its days had before
  that change, in `scripts/site-config.mjs`. A preview build appends its own suffix.
- The KV feed formats are in [configuration](configuration.md#kv-feeds). A change to them breaks
  the jobs that write them.
- `/today.json` may be cached by browsers and proxies for 5 minutes, or 1 minute when every source
  failed. `/feed.xml` for 5 minutes. Headers for static files are in `public/_headers`.
- [Privacy](privacy.md) says what the `localStorage` keys mean to visitors.

## Fixtures

The e2e tests and pull request previews never call a live source. Both answer from
`src/lib/fixtures.ts`, which keys canned answers by upstream host and moves dated answers to today.

- **e2e:** the build sets `FIXTURE_ORIGIN` to the fixture server, `e2e/fixture-server.mjs`. Vite
  turns it into the constant `__FIXTURE_ORIGIN__`. `upstreamFetch` then fetches
  `https://<host>/<path>` from `<FIXTURE_ORIGIN>/<host>/<path>`. A build without it, as in
  production, has no rewrite at all. `playwright.config.ts` also sets `FIXTURE_NOW`, which becomes
  `__FIXTURE_NOW__`: every request renders at that instant through `now()` in `src/lib/day.ts`, and
  the fixture server dates its answers from it, so no e2e test depends on the real date.
  `e2e/seed-yesterday.mjs` stores a day for `/yesterday`.
- **Previews:** a `PREVIEW` build sets `__PREVIEW__`, and `upstreamFetch` answers from
  `src/lib/preview-fixtures.ts` inside the Worker.

[DEVELOPMENT.md](../DEVELOPMENT.md#browser-tests) has the commands. [AGENTS.md](../AGENTS.md) has the
rules for a new source's fixture and for the fixed e2e clock.

## The boot script

`Base.astro` ships the sky script inline, so the sky is right before first paint. `boot.ts` sends
the `boot` function to the browser with `toString()`, so the browser gets that function's source and
nothing from its module. Helpers it calls come in through `INLINED` and the `cfg` argument.
[AGENTS.md](../AGENTS.md) has the rule for adding one.
