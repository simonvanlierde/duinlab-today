# duinlab-today

[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/17132/badge)](https://www.bestpractices.dev/projects/17132)
[![ts](https://github.com/simonvanlierde/duinlab-today/actions/workflows/ts.yml/badge.svg)](https://github.com/simonvanlierde/duinlab-today/actions/workflows/ts.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/simonvanlierde/duinlab-today/badge)](https://scorecard.dev/viewer/?uri=github.com/simonvanlierde/duinlab-today)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![release](https://img.shields.io/github/v/release/simonvanlierde/duinlab-today)](https://github.com/simonvanlierde/duinlab-today/releases/latest)

[Today's paper](https://today.duinlab.nl) brings together pictures, sourced facts, weather in
The Hague, a three-question quiz and daily web games. The sky follows the real sun, minute by minute.
Opening a game marks it as played. Marks and streaks stay in your browser.

Tap a picture to enlarge it, zoom in or browse the day's images. Captions and source links stay in view.
The viewer uses the original image when available and the preview if it fails.
Open “About this picture” in the viewer for a source note or catalogue details when available.
Without JavaScript, pictures link directly to their images and the title links to the source page.

Tap the sun, moon, a planet or the bright star to open the almanac: sun and moon times, planets, space station passes, tides and sea
conditions. It opens the selected object's details first; without JavaScript, it shows the full overview.
Moonrise and moonset follow the configured local day; the almanac says when either does not occur that day.
After the quiz, open "Review answers" to revisit your choices. Answers sync across tabs in the same
browser; the first saved answer is kept.

## Make your own version

Edit [`site.toml`](site.toml), or start from the [Utrecht](examples/utrecht.toml) or
[Evanston, Illinois](examples/evanston.toml) example. The configuration covers the location,
time zone, units, picture sources, Wikipedia sections and daily games. The build stops with an error
when a local section is on for a place that doesn't support it, such as tides outside The Hague.
New picture sources and games are welcome: [adding a source](docs/adding-a-source.md) says how.
See [configuration and fork deployment](docs/configuration.md) before deploying to your own Cloudflare account.

## How it works

```mermaid
flowchart LR
  cron(["Cron, hourly at :05"]) --> build
  subgraph worker["Cloudflare Worker"]
    build["refreshDay<br/>fetch the sources,<br/>keep what the day had"]
    page["Astro page<br/>and /today.json"]
  end
  sources[("Wikipedia, Wiktionary,<br/>picture sources,<br/>Open Trivia DB, Wikiquote,<br/>ZenQuotes, Rijkswaterstaat,<br/>Paard, De Regentes, ARISS")] --> build
  build --> owner[("Per-day Durable Object")]
  owner --> page
  owner -- "public day mirror" --> kv[("Workers KV")]
  kv -- "weekly agenda" --> page
  live[("Open-Meteo, Buienradar,<br/>recipe feeds, NOAA SWPC,<br/>National Weather Service")] -- "Cache API,<br/>10 min to 3 h,<br/>stale while revalidating" --> page
  page -- "HTML with the data in it" --> browser["Browser: sky script,<br/>games and quiz islands"]
  browser <--> ls[("localStorage:<br/>ticks, streaks, quiz")]
```

One Worker serves everything ([`src/worker.ts`](src/worker.ts)).

- **The day** (pictures, facts, featured article, word, quote, quiz, tides, events and space
  station passes) is built at
  five past every hour. A per-day Durable Object stores one shared copy, mirrored in Workers KV.
  Both retain two days in the configured time zone. Later runs retry incomplete days and keep
  existing content, so the quiz and pictures stay the same. Each artwork source picks by date.
  A request with no stored day builds it through the same coordinator
  ([`src/lib/day-coordinator.ts`](src/lib/day-coordinator.ts)). An incomplete day is served while missing sources retry in the background.
- **Weather, sea, recipes, the Kp forecast and weather warnings** change during the day, so each
  request reads them through the Workers cache: 10 minutes for the warnings, 15 for the weather, an
  hour for the sea, 3 hours for the recipes and the Kp forecast. An entry past that is still served
  while the request refreshes it in the background (`waitUntil`): for 1 hour more for the warnings,
  2 for the weather, 6 for the sea, the recipes and the Kp forecast. Older than that, the request fetches it itself.
- **Planets and sky events** are worked out with Astronomy Engine once, when the day is built:
  moonrise and moonset, each planet's observing window for last night and tonight, and the sky
  events in the line under the date. Each request only trims the planet windows to the current time. The browser gets
  each planet's position for the day and works out altitude itself, like the moon and the bright star.
- **The page** is rendered on the server and reads in full without JavaScript. A browser script
  moves the sky with the clock. Svelte components save game and quiz progress in `localStorage`;
  progress never goes to the server. Cloudflare keeps request logs.
- **`/today.json`** returns the same data for scripts (see [Data](#data)). Browsers and
  proxies may cache it for 5 minutes.

## Development

With Node, pnpm and just installed:

```sh
pnpm install
pnpm exec prek install
just check
```

[DEVELOPMENT.md](DEVELOPMENT.md) says which versions to install and how to run and test the code.
[Architecture](docs/architecture.md) maps the modules, the request and cron paths, and where data is kept.
[CONTRIBUTING](.github/CONTRIBUTING.md) says how to propose a change.

## Data

`/today.json` holds the same data as the page, for scripts such as an email digest. The
types in [`src/lib/types.ts`](src/lib/types.ts) describe every field. The top-level keys
are:

| Key | Type | When its source fails |
|---|---|---|
| `date` | the configured local day, `YYYY-MM-DD` | always present |
| `generatedAt` | ISO instant (UTC) of the last build or rebuild, which runs while a section is missing | always present |
| `changedAt` | ISO instant (UTC) of the last build or rebuild that changed the content | absent on a day stored before it was added |
| `sun` | worked out locally: dawn, sunrise, sunset and dusk | always present |
| `moon` | worked out locally; `moon.rise` and `moon.set` are `null` on a day without one | `null` when its calculation failed |
| `occasion` | the line under the date (`text`, and `sky` for a sky event) | `null` when nothing falls in the next 10 days |
| `planets` | the night ending this morning, then tonight: `dusk`, `dawn` and each planet above 5 degrees | `[]` when the calculation failed; a night's `planets` is `[]` when none is up |
| `iss` | the space station's visible passes from midnight to the next dawn, and the `epoch` of the orbit they come from; `passes` is `[]` when none is visible | `null` when the orbit fetch failed or the orbit data is over 3 days old |
| `games` | the daily games | always present |
| `word`, `quote`, `quiz`, `weather` | objects | `null` |
| `onThisDay`, `featured`, `tides`, `sea` | objects | `null`, also when the configuration leaves the section out |
| `events` | the week's shows and events (`items`) | without the shows of a venue whose page failed; `null` when nothing could be read, also when the configuration leaves the section out |
| `didYouKnow` | a list of facts | `[]`, also when the configuration leaves it out |
| `pictures` | one per enabled source, in configured order | `[]` |
| `noPicture` | the picture sources that answered with nothing usable today, such as an APOD video without a still; they are not asked again that day | absent when there are none, and on a day stored before it was added |
| `recipes` | up to nine recipes (`title`, `url`, `source`), three per site | `[]` |
| `aurora` | tonight's forecast `kp`, only when it reaches the level the configured latitude needs | `null`, also on a quiet night |
| `warnings` | active weather warnings (`severity`, `event`, `from`, `until`), most severe first; `until` is `null` when the alert names no end | `[]`, also when none is active or `content.warnings` is `none` |

Pictures may include an optional `explanation`, `descriptionUrl` or `licenseUrl` from the source.
A Wikiquote `quote` has a `license`, and its `text` keeps a poem's line breaks as `\n`.

`/feed.xml` is an Atom feed with one entry for today and one for yesterday, while it is still kept.

[Interface](docs/interface.md) lists the URL parameter and the data endpoints.

Sun times carry the configured time zone’s offset. `weather.rainNext2h[].time` is `HH:MM` on the
local clock, and `mm` is mm per hour: 5-minute steps from KNMI's radar nowcast (`rain/v1` in KV)
or Buienradar's radar, or 15-minute steps from Open-Meteo when both are unavailable (`weather.rainCredit` says which, `weather.rainStepMin` the step in minutes).
`weather.rainChanceHourly` is Open-Meteo's chance of rain per hour, from the hour of the fetch (`weather.fetchedAt`) to local midnight: `start` is an
ISO instant (UTC) and `percent` runs from 0 to 100. Unlike `rainNext2h`, it keeps hours that have passed since the fetch. It is `[]` when Open-Meteo leaves it out.
`weather.today.uvMax` is the day's highest UV index, or `null` when Open-Meteo leaves it out.
The JSON API keeps metric weather values (including Celsius and km/h) regardless of display units.
Elapsed intervals are removed on each request, so the remaining forecast can cover less than two hours.
An empty list means no usable rain forecast. New fields may
appear at any time. A commit that renames or removes a field says so in its message.
When every source fails, the endpoint still answers 200, with a short cache time. When the
Worker itself fails, it answers 503 with `{"error": ...}`.

## Sources

Wikipedia (On this day, Did you know, the featured article), Wiktionary (word of the day),
the picture sources `site.toml` enables (NASA APOD, The Met, the Wikipedia picture of the day, the
Cleveland Museum of Art and the Wellcome Collection; [all sources](docs/configuration.md#pictures-and-local-sources)), Open Trivia DB (CC BY-SA 4.0),
Wikiquote (quote of the day, CC BY-SA 4.0) with ZenQuotes as the fallback, Rijkswaterstaat (tide times at Scheveningen), Paard, De Regentes, Amare and DenHaag.com (this week's shows and events; the last two through a weekly job that writes `agenda/v1` to KV), Open-Meteo (weather, air quality, pollen and the sea off Scheveningen), KNMI (`radar_forecast/2.0` via a scheduled job that writes `rain/v1` to KV) and Buienradar (fallback rain radar),
NOAA's Space Weather Prediction Center (the Kp forecast for the aurora line), the US National Weather Service (warnings, for US places),
ARISS (the space station's orbit), Astronomy Engine (planets, full moons, eclipses; an npm package, not a feed), and the
recipe feeds of the Guardian, BBC Good Food and
Love and Lemons. Each item on the page links to its source.

## Privacy, accessibility and security

The [privacy statement](docs/privacy.md) lists what the site keeps and which sites your browser contacts. The [accessibility statement](docs/accessibility.md) lists what is checked and what is known to fail.
The [assurance case](docs/assurance-case.md) says why the site is safe to run and visit; report a problem as [SECURITY.md](.github/SECURITY.md) describes.

[GOVERNANCE.md](GOVERNANCE.md) says who decides and who has access. The [roadmap](docs/roadmap.md) lists what comes next.

## Licence

MIT, see [LICENSE](LICENSE). Content from the sources keeps its own licence.
