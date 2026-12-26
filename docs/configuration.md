# Configure your own daily page

Edit `site.toml` to choose your page's location, units, picture sources and games.
The default is The Hague. TOML is the only supported format.
All settings appear in the built website. Keep API keys out of this file.

## Start with a city

Copy an example to `site.toml`:

```sh
cp examples/utrecht.toml site.toml
```

`examples/evanston.toml` describes Evanston, Illinois, with the `America/Chicago` time zone and Fahrenheit display.
Both examples omit Hague events, tides and sea conditions. Utrecht enables Buienradar; Evanston uses Open-Meteo rain forecasts.
Replace the example `site.url` with the HTTPS origin where you will serve the page.

For a temporary build, select the file without replacing the default:

```sh
SITE_CONFIG=examples/utrecht.toml pnpm build
```

Configuration is read at build time. Restart the background dev server after an edit:

```sh
pnpm exec astro dev stop
just dev
```

Use `SITE_CONFIG=examples/utrecht.toml just dev` to preview that example.
The build rejects missing settings, unknown keys and unsupported values with the setting's name.

## Settings

The examples contain every required section. Keep those sections when editing a profile.

| Section | Settings |
|---|---|
| `[site]` | `title`, `url`, `description`. `url` must be an HTTPS origin without a path, query or fragment; a trailing slash is removed. |
| `[location]` | `name`, `latitude`, `longitude`, `timezone`, `country`. Use an IANA time zone such as `Europe/Amsterdam`, and a two-letter uppercase country code. |
| `[units]` | `temperature`: `celsius` or `fahrenheit`; `wind`: `kmh` or `mph`. |
| `[content]` | `pictures`, `tides`, `sea`, `events`, `radar`, `holidays`; see the source limits below. `warnings`: `nws` for US National Weather Service warnings, or `none`; leave it out for `nws` in the US and `none` elsewhere. `featured`, `didYouKnow` and `onThisDay` show or hide Wikipedia's featured article, Did you know and On this day: each `true` or `false`. Did you know appears from 00:30 UTC, after Wikipedia changes its hooks. |
| `[[games]]` | One table per game: `id` alone for a game from the [shared list](../src/data/games.toml), or `id`, `name`, `url` and `blurb` for one of your own. Game URLs must use HTTPS. |

Latitude must fall between −55° and 55°. The sky calculations require daily dawn and dusk throughout the year.
Longitude must fall between −180° and 180°. The page and its sourced facts remain in English.
The location controls the calendar day, clock, weather, sun, moon, planets and sky events.
Changing the latitude, longitude or time zone starts a separate cache of daily content.
Other changes keep the day's quiz and pictures. A section or picture source you turn on fills in within the hour, and one you turn off disappears at once.
Browser progress stays on its original origin; changing domains does not transfer it.

### Pictures and local sources

Set `content.pictures` to any subset of these sources, in your preferred order:

| Source | Pictures |
|---|---|
| `apod` | NASA's Astronomy Picture of the Day |
| `met` | Public-domain highlights from The Metropolitan Museum of Art |
| `wikipedia` | Wikipedia's picture of the day |
| `aic` | Public-domain works from the Art Institute of Chicago (its API blocks Cloudflare's network, so it fails on the live site) |
| `rijks` | Public-domain paintings from the Rijksmuseum |
| `cleveland` | CC0 paintings from the Cleveland Museum of Art |
| `smk` | Public-domain paintings from SMK, the National Gallery of Denmark |
| `wellcome` | Openly licensed images from the Wellcome Collection, limited to the subjects you choose |

Use `pictures = []` to omit the picture strip.
The Hague leaves out `aic`, `rijks` and `smk`. To show one of them in your own paper, add it to `content.pictures`.
Each source picks one picture a day, the same for every visitor. A source skips a work much wider or taller than 3:1,
and the strip shows an image only once when two sources return it.

The [editor schema](../site.schema.json) offers source IDs and settings as completions in the
default file and examples. If you use another filename, add `#:schema ./site.schema.json`
as its first line and leave a blank line after it. Adjust the path relative to the file.
To add a context link for a particular picture, use its exact source-page URL as the key.
The link appears in “About this picture” in the viewer. The site does not fetch it or regenerate
the day's content when a link changes.

```toml
[pictureDescriptions]
"https://museum.example/works/42" = "https://museum.example/essays/42"
```

The Wellcome Collection is mostly medical history. Its pictures come only from the subjects in
`[content.wellcome]`, as the collection's catalogue names them; without that table they come from botany,
plants, birds and animals:

```toml
[content.wellcome]
subjects = ["Botany", "Plants", "Birds"]
```

To add a source of your own, see [Adding a source](adding-a-source.md).
`apod` is NASA's **Astronomy Picture of the Day**. It needs the `NASA_API_KEY` secret, even when the official APOD feed supplies the image.
A source that fails is omitted while the other sources continue.

`tides`, `sea` and `events` are boolean settings. Their current adapters describe Scheveningen and The Hague: `events` reads the agendas of Paard and De Regentes, and the `agenda/v1` feed.
They can be enabled only at the default Hague coordinates, country and time zone.
A different city must set all three to `false`; the page then omits those sections.
There is no generic local agenda or tide-station setting.

`radar` accepts:

- `knmi`: the KV nowcast feed, with Buienradar and Open-Meteo as fallbacks. It needs coordinates in the Netherlands and a separate job that writes `rain/v1` for those coordinates.
- `buienradar`: rain radar for coordinates in the Netherlands, with Open-Meteo as a fallback.
- `none`: Open-Meteo rain forecasts, without a separate radar feed.

All profiles use Open-Meteo for the weather at their configured coordinates.
`holidays` accepts `nl` for Dutch holidays when `country = "NL"`, or `none` to omit holidays.
These settings use the built-in sources. Custom feed URLs are not supported.

### KV feeds

Two outside jobs write JSON to the `DAYS` KV namespace. The Worker checks each one and drops what doesn't fit.

`rain/v1` is the KNMI nowcast, read when `radar = "knmi"`:

```json
{ "issuedAt": "2026-11-26T09:40:00Z", "lat": 52.08, "lon": 4.31, "steps": [{ "time": "10:45", "mm": 0.2 }] }
```

- `lat` and `lon` must match the configured coordinates to within 0.005 degrees, so a feed for another city is ignored.
- `issuedAt` is an ISO 8601 time. A feed more than 45 minutes old, or more than 5 minutes in the future, is ignored.
- Each `time` is `HH:MM` on the configured city's clock and marks the start of a 5-minute step. KNMI stamps each image with the end of its interval, so the job subtracts 5 minutes.
- The first step may start at most 5 minutes before `issuedAt` and at most 2 hours after it, compared on the city's clock. In the example, `issuedAt` is 10:40 in The Hague, so the first step is 10:45.
- Each `mm` is a number of 0 or more. A single missing or malformed step drops the whole feed, so missing radar never shows as dry.

A dropped feed falls back to Buienradar, then Open-Meteo, without a log line.

`agenda/v1` holds events, read when `events = true`:

```json
{ "items": [{ "venue": "Amare", "name": "A concert", "url": "https://example.org/a", "start": "2026-11-28", "time": "20:15", "end": null }] }
```

`start` is `YYYY-MM-DD` and `time` is `HH:MM` or `null`, both local. `url` must be https. Items outside the coming week, or with a missing field, are skipped one by one.
An item whose `venue` is Paard or De Regentes is skipped too, unless that venue's own page failed that day: the Worker reads both agendas itself.

### Games

Keep a game's `id` when changing its display name, description or URL. Browser progress uses that identifier.
Use unique lowercase IDs containing letters, digits or hyphens, starting with a letter. Reserved object names such as `constructor` are rejected.
Games appear alphabetically by name. To omit games, remove all `[[games]]` tables and put `games = []` before the first section.

A game from the [shared list](../src/data/games.toml) needs only its `id`. Give any other game all four fields:

```toml
[[games]]
id = "wordle"

[[games]]
id = "my-puzzle"
name = "My puzzle"
url = "https://puzzle.example.org/"
blurb = "One new grid a day."
```

A game others would enjoy too belongs in the shared list: [adding a source](adding-a-source.md#a-game) says how.

## Deploy a fork

Use your own Cloudflare account, Worker and storage. Do these steps in order.

1. Sign in to Cloudflare. `wrangler login` opens a browser; `wrangler whoami` shows the account it uses:

   ```sh
   pnpm exec wrangler login
   pnpm exec wrangler whoami
   ```

   If you have more than one account, set `CLOUDFLARE_ACCOUNT_ID` to the one you want.

2. Edit `wrangler.jsonc` before any deployment or secret command:

   - Replace `name` with a unique Worker name, such as `utrecht-daily-page`.
   - Remove the `routes` entry. It points at the original site's domain.
   - Keep `workers_dev: true`. It serves the Worker at `https://<name>.<your subdomain>.workers.dev`,
     and the production workflow checks the deployment at that address. If your account has no
     workers.dev subdomain yet, the first deployment asks you to register one.
   - Remove the `id` from the `DAYS` KV namespace, so the line reads `"kv_namespaces": [{ "binding": "DAYS" }]`.
     The first deployment then creates a namespace called `<name>-days` in your account.
   - Keep the `DAY_COORDINATOR` binding and the `v1` SQLite migration. The first deployment creates the Durable Objects.

   Never reuse the original Worker name, KV namespace or domain route.

3. Choose the rain radar. `radar = "knmi"` needs a scheduled job outside this repository that
   writes `rain/v1` to KV (see [KV feeds](#kv-feeds)), and that job needs its own KNMI API key.
   Without one, use `radar = "buienradar"` in the Netherlands or `radar = "none"` elsewhere.
   `events = true` also needs a job for part of its agenda, and works only at The Hague's coordinates.

4. Make it yours. These files name the original site and its maintainer, so a fork would show them as its own:

   - `src/components/Foot.astro`: the footer's author link and code links. `e2e/page.spec.ts` checks
     that author link, and production deploys only after e2e passes, so update the test with it.
   - `src/pages/about.astro`: the issue, code and privacy statement links.
   - `docs/privacy.md` and `docs/accessibility.md`: they name the person responsible and the domain.
     Write your own, or remove them and their links.
   - `docs/og-card.html`: the social card's title and place. Render `public/og.png` with `just og-card`.
   - `public/.well-known/security.txt`: the security contact, policy and canonical URLs.
   - `justfile`, recipe `repo-about`: the GitHub description and homepage.
   - `.github/workflows/ts.yml` and `.github/workflows/preview-retire.yml`: the `duinlab-today` Worker name
     in the preview steps (`SLUG` and the `duinlab-today-pr-` prefix).

5. Set `site.url` in `site.toml` to your `workers.dev` origin. Your subdomain is under Workers & Pages →
   Overview in the Cloudflare dashboard. If you have none yet, deploy once (step 6), set `site.url` to the
   address wrangler prints, and deploy again. A wrong `site.url` ends up in the outgoing User-Agent, the
   social image link, robots.txt and the sitemap.
   If you add a custom domain later, add the route in your own account and update `site.url` before you rebuild.

6. Build and deploy your edited `site.toml`:

   ```sh
   pnpm run deploy
   ```

   To deploy another profile, edit its settings and `site.url` first, then select it:

   ```sh
   SITE_CONFIG=examples/utrecht.toml pnpm run deploy
   ```

   Both commands build the selected configuration first.
   A separate `wrangler deploy` uses the existing build and does not read the TOML file again.

7. If `content.pictures` includes `apod`, store your NASA key as a secret of the deployed Worker:

   ```sh
   pnpm exec wrangler secret put NASA_API_KEY
   ```

   For local runs, put `NASA_API_KEY=<your key>` in the ignored `.dev.vars` file.
   Never put a key in TOML or commit `.dev.vars`.
   The other picture sources work without this key, and the next retry adds APOD to an incomplete day.

Editing the TOML file does not create Cloudflare resources or change account settings.

### Deploy from GitHub

The `production` job in `.github/workflows/ts.yml` deploys every push to `main`. It reads
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `NASA_API_KEY` from the `production` environment.
`just repo-settings` creates that environment for `main` only, with the branch rules and security settings.
It needs admin rights on the repository, and rulesets on a private repository need a paid GitHub plan.
Without the token, the job skips with a notice.
Pull request previews read the same two Cloudflare values from the `preview` environment
([pull request previews](../DEVELOPMENT.md#pull-request-previews)).
Commit your chosen profile as `site.toml`, or set `SITE_CONFIG` for the workflow's build step.

## Verify the deployment

Open the page and `/today.json` on your deployed origin.
Check the title, local clock and calendar date. Confirm the weather location and displayed units.
For Utrecht or Evanston, confirm that no Hague agenda, Scheveningen tide times or sea conditions appear.
With JavaScript disabled, the page should still show the same local content.

The JSON API keeps metric weather fields, including Celsius and km/h, even when the page displays Fahrenheit or mph.
Its `date` and bare rain clocks use the configured time zone. Sun timestamps carry that zone’s UTC offset.
See the [data contract](../README.md#data) for the remaining fields.
