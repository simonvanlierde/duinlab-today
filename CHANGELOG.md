# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

Before you upgrade:

- **Breaking:** A job that writes `rain/v1` to KV must add `lat` and `lon`, the coordinates the nowcast is for. The Worker now drops a feed without them, or one more than 0.005 degrees from the configured place, and falls back to Buienradar.
- **Breaking:** Add `content.featured`, `content.didYouKnow` and `content.onThisDay` to an existing `site.toml`.
- Every configuration's daily store moves to a new name, now worked out from the place alone. After the deploy the day in progress is built again with a new quiz, and `/yesterday` stays empty until the next day. Deploy late in the evening in the configured time zone to keep that window short.
- A deployment older than 0.1.0 must upgrade through 0.2.0 first, or it loses its published day.
- Build with Node 26 or later: `engines` in `package.json` now asks for 26, up from 22.23.4.
- A script that reads `/today.json` must allow `moon` to be `null`. The [Data](README.md#data) table lists the new keys.

### Added

- Three new picture sources: `cleveland` (Cleveland Museum of Art), `smk` (SMK, the National Gallery of Denmark) and `wellcome` (Wellcome Collection). Wellcome pictures come only from the subjects in `[content.wellcome]`, botany, plants, birds and animals by default. The Hague's page shows the Cleveland and Wellcome pictures.
- [Adding a source](docs/adding-a-source.md) explains how to add a picture source or a game.
- `content.featured`, `content.didYouKnow` and `content.onThisDay` choose which of Wikipedia's sections the page shows.
- A `[[games]]` table with only an `id` takes the game from the shared list in `src/data/games.toml`.
- `weather.rainStepMin` in `/today.json` gives the minutes per `rainNext2h` step: 5 for radar, 15 for Open-Meteo.
- `/today.json` has the day's astronomy: `moon.rise` and `moon.set`, `occasion` (the line under the date) and `planets` (the bright planets over last night and tonight).
- The almanac lists tonight's visible space station passes, such as "ISS 06:39–06:46 tomorrow, from the south-west, very bright": only passes with the sky dark, the station in sunlight and at least 10 degrees up. `/today.json` has them as `iss`. The orbit comes from ARISS, at most once every 2 hours. When the orbit data is more than 3 days old, `iss` is `null` and the day asks again later.
- The front page and `/today.json` send a `Server-Timing` header with how long the day store (`do`) and the cached live feeds (`cache`) took.
- The footer and the About page link to how to make your own page and add a source.
- "About this picture" in the viewer shows a source note or catalogue details for any source that has them, not only NASA.
- `[pictureDescriptions]` in `site.toml` adds a context link to one picture, keyed by its source-page URL.
- An editor schema, `site.schema.json`, offers the settings and source IDs as completions in `site.toml` and the examples.
- Three lines under the weather that show only when they apply: the UV index until sunset when it reaches 6 or more, "Aurora possible tonight" when NOAA's Kp forecast for the night reaches the level your latitude needs, and an active weather warning from the US National Weather Service. `/today.json` adds `weather.today.uvMax`, `aurora` and `warnings`.
- When it rains and the nowcast shows it stopping, the rain line says when: "Rain now, dry from 08:40", or "Rain now, dry 08:05 to 08:20" when it rains again after that. Dry means at least 15 minutes without rain.
- When the nowcast is dry, or dry from some time on, and Open-Meteo gives a later hour of the day a 60% chance of rain or more, the weather says "Rain likely from about 16:00". `/today.json` has the chance per hour as `weather.rainChanceHourly`.
- The Hague's events include Theater De Regentes, read once a day from its agenda like Paard's. When one venue's page fails, the other's shows stay and only the failed one is asked again. A show that DenHaag.com lists at either venue appears once.
- `content.warnings` chooses the warnings source: `nws` (the default in the US) or `none`. Europe has no warnings source yet: MeteoAlarm's terms ask that warnings be on average under 5 minutes and never over 10 minutes behind its own site, which a cached page can't promise.
- The quote is Wikiquote's quote of the day, credited with its licence (CC BY-SA 4.0). ZenQuotes fills in when Wikiquote has no quote for the date or its quote runs past 400 characters. In `/today.json` its `credit` links the quote's page and the new `quote.license` names the licence. The author shows without the disambiguator of their Wikiquote page title: "Mike Scott", not "Mike Scott (Scottish musician)".
- `/feed.xml`, an Atom feed with an entry for today and for yesterday: the date, the featured article, the word and the first picture. Both entries link to the front page. An entry's `updated` time is the last time the day's content changed, not the last retry; `/today.json` gives it as `changedAt`.
- Pull requests get a preview Worker that answers every source from the test fixtures, once the repository's `preview` environment holds the Cloudflare token and account ID ([pull request previews](DEVELOPMENT.md#pull-request-previews)).
- A release attaches a CycloneDX SBOM of the runtime dependencies, with a signed provenance bundle.
- [Interface](docs/interface.md) lists the URL parameter and the data endpoints.
- New docs: [Architecture](docs/architecture.md), [DEVELOPMENT.md](DEVELOPMENT.md), [Governance](GOVERNANCE.md), the [Roadmap](docs/roadmap.md) and the [Assurance case](docs/assurance-case.md).
- Once you've played every game and answered the quiz, the end of the page says "That's the paper." and gives tomorrow's sunrise. The line used to sit under the games.
- The picture viewer frames a small object on a plain museum backdrop so it fills the screen; "Whole picture" shows all of it. A click or tap zooms in where you point, a mouse drag pans, and a swipe down closes the viewer.

### Changed

- The Hague's page leaves out the featured article and On this day. On desktop the quote follows the quiz.
- `radar = "knmi"` works for any coordinates in the Netherlands, not only The Hague. The KNMI feed must name the same place ([KV feeds](docs/configuration.md#kv-feeds)).
- The recipe list shows the first five recipes; More recipes opens the rest.
- The privacy statement names the cookies other parties can still set (Cloudflare's `cf_clearance` security cookie and the picture hosts' own) and Cloudflare's error reports.
- The About, yesterday and missing pages share the front page's sky, greyed by cloud like it, and name the site above their title instead of in a separate bar. Their text starts under the title.
- Previous and Next under the pictures show from 480 px wide, so the dots keep their full 44 px on one line.
- A picture source skips works wider or taller than 3:1, such as handscrolls, and the strip shows an image only once when two sources return it.
- On wide screens the featured article follows the pictures in their column, so no empty band waits below the caption.
- The masthead leaves room above the date.
- The viewer grows out of the picture you open and shows the preview at once while the original loads.
- Only the location (latitude, longitude and time zone) decides where a day is stored. Turning a section or picture source on or off keeps the day's quiz: a section you turn on fills in within the hour.
- NASA's picture loads at 960 px instead of its original of several MB, with 640 and 1600 px copies for other screens; the viewer still opens the original. IIIF and Wikimedia pictures offer a smaller copy too, and pictures after the first load at low priority.
- Literata ships only the weights (400-600) and optical sizes (12-72) the page uses, about 55 KB less. Until it loads, the text shows in Georgia or Noto Serif scaled to Literata's size, so the swap doesn't move it.
- Icons and the web app manifest are cached for a day, and the social card for a year.
- Yesterday's page is laid out like today's: the same section labels and spacing, and from 1100 px the pictures, reading and quiz answers sit in three columns.
- A wrong quiz answer is struck through, but its "not this" label no longer is.
- On touch screens "Look closer" no longer covers the picture.
- Only the picture in view can take keyboard focus or be read out; the other slides join in as you browse. Each slide is a group around a plain figure.
- On wide screens the viewer's Previous and Next sit under the caption instead of at the foot of the screen.
- Printing shows the pictures small beside their captions, without a grey fill around them, and keeps lists on one page. Today's paper prints on at most three A4 pages.
- With a planet selected, the almanac no longer repeats its name under the heading.
- The moon times, the line under the date and the planet windows are worked out once when the day is built, not on every page view. A page view now uses under a millisecond of CPU for the sky instead of about 6 ms, or over 100 ms in a fresh Worker. Cloudflare's free plan allows 10 ms of CPU per request, so a fresh Worker went over it.
- The Worker logs each problem as one object with `msg`, `source`, `date` and `error`, so Workers Logs can filter by source or date, and it sends traces. Besides a failed source, the logs now name a source that answered with nothing (`source empty`), one cut off by its time limit (`source late`), a failed day part (`astronomy failed`) and a failed KV or cache read.
- A retry that finds nothing new no longer writes the day to KV, which the free plan allows 1,000 times a day.

### Removed

- The Hague and Utrecht configurations no longer show a Rijksmuseum picture. The source stays available as `rijks` in `content.pictures`.
- The Hague configuration no longer shows an Art Institute of Chicago picture, because its API blocks requests from Cloudflare's network. The source stays available as `aic` in `content.pictures`, and the Utrecht example now lists `cleveland`, `smk` and `wellcome` instead.
- The viewer's "Open original" link. Without JavaScript, a picture still links to its image.

### Fixed

- Did you know no longer shows the previous day's hooks after midnight: Wikipedia's feed only changes them a few minutes after 00:00 UTC, so the hooks appear from 00:30 UTC.
- The quote is the day's own: a quote ZenQuotes dates to another day is skipped, so the quote can be missing until ZenQuotes moves to the new date.
- Rain from Open-Meteo, used when there is no radar, no longer shows 15 minutes late: Open-Meteo stamps each quarter hour with its end, and the page read the stamp as its start.
- The Wikipedia picture's credit names the photographer instead of repeating a long note to reusers from its Commons page.
- Recipe and Did you know links with a query string keep their `&` instead of a literal `&amp;`.
- A day on which every source failed is no longer copied to the KV mirror, so after its one-minute retry the page rebuilds it instead of showing the empty day for up to ten minutes.
- A quiz finished in a tab left open past midnight counts for the day it belongs to, not the next one.
- A game opened in a tab left open past midnight counts for the new day, and unreadable saved game progress is replaced on the next save instead of switching progress off for good.
- A day stored before a configuration change shows its pictures in the new `content.pictures` order and leaves out tides and events once they are turned off.
- The `/today.json` docs describe `generatedAt` as the time of the last build or rebuild, which it always was, and `pictures` as one per configured source.
- A planet's name in the night sky is 13 px, up from 11 px, the size of the page's other labels.
- The occasion line under the date and the quiz's source credit are 44 px touch targets, up from 22 to 24 px. The text stays where it was.
- A solar eclipse that covers less than a tenth of the sun no longer gets an occasion line asking for eclipse glasses, such as the barely-there one in The Hague on 20 March 2034.
- An eclipse on a holiday joins the holiday's line instead of being left out, so the total lunar eclipse on New Year's Eve 2028 shows. The countdown before an eclipse names the eclipse, not the full moon or meteor peak on the same day.
- A museum picture source whose day's pick held no usable picture, such as five slim folio pages, left its picture out all day. It now tries up to two more sets of candidates for the day.
- "About this picture" for NASA's picture no longer starts with "Explanation:" or ends with the feed's trailers, such as tomorrow's picture or a gallery link.
- A failed moon, occasion or planet calculation now costs only that part of the day, not the whole page. `moon` in `/today.json` is null when its calculation failed.
- `moon.phase` in `/today.json` is taken at noon on the configured clock, not at 12:00 UTC, which far from Greenwich fell on another part of the day or the next day.
- A picture source that answered but had nothing usable for the day, such as a museum whose three picks held no public-domain image or an APOD video without a still, is no longer asked again every 10 minutes and logged each time. The day leaves that picture out, and `/today.json` lists the source in a new `noPicture` field. A source that failed is still retried.

### Security

- The build tools' transitive `ws` dependency is pinned to 8.23.0 for GHSA-37g9-w4hg-h9qr.
- A day read back from the KV mirror is rebuilt instead of shown when it is for another date, lacks a part the page reads, such as the sun times or the quiz's questions, or carries a link that isn't https ([assurance case](docs/assurance-case.md#trust-boundaries)).
- The `Permissions-Policy` header also turns off payments, USB and the Topics API.
- A production build no longer contains the test-only code that redirects upstream requests to a fixture server.
- The NASA API key goes in the `X-Api-Key` header instead of the URL, so Worker traces no longer record it.

## [0.2.0] - 2026-11-26

### Added

- One TOML file configures the city, time zone, weather units, pictures and games, with Utrecht and Evanston examples and fork deployment instructions.
- The picture viewer links directly to the original image. NASA pictures include an expandable explanation from their source.
- The almanac shows moonrise and moonset for the configured city, including days without either event.
- The rain forecast uses KNMI's two-hour radar nowcast in 5-minute steps, with Buienradar and Open-Meteo as fallbacks. A missing radar cell never shows as dry.
- A [privacy statement](docs/privacy.md) says what the page keeps and which sites your browser contacts. The About page links it.

### Changed

- Page labels, game controls and documentation use shorter, clearer wording.
- The picture viewer uses source originals when available and falls back to previews if they fail.
- Picture selectors sit below captions, and the almanac groups sun, moon, planets and sea details.
- Short desktop layouts use tighter spacing while keeping body text and game controls readable.
- On phones, games follow the picture, facts, word and quiz instead of the longer reading. On desktop, the full article spans both reading columns.
- Rain forecasts drop intervals that have passed, so `weather.rainNext2h` in `/today.json` can be shorter than two hours or empty.
- The web manifest, robots.txt and sitemap follow the configured site.
- The picture viewer fills the screen. On wide screens the caption and browse buttons sit beside the picture, which gets the full height.
- Raddle and Timdle are no longer in the games list.

### Fixed

- Yesterday's page description and the documented local time-zone contract match the configured city.
- Picture navigation keeps keyboard focus when a caption link or explanation is selected.
- NASA's official APOD feed recovers the day's astronomy picture when its API returns a placeholder or fails.
- The occasion line stays readable in daylight, and inline source credits keep their word spacing.
- Word definitions omit colour-swatch captions, and generic artwork descriptions use the title and artist.
- Picture swipes recover after a second finger or an interrupted gesture.
- The social card keeps its title and line inside the centred crop that some link previews apply.
- Zooming a picture moves keyboard focus to the image so arrow keys can pan it.
- Selecting the bright star opens its current name and altitude first in the almanac.
- Quiz tabs preserve saved answers and completed days while keeping answer feedback in place.
- Games and quiz saves preserve progress when tabs write at the same time, and remote updates keep keyboard focus visible.
- Daily weather summaries refresh after local midnight.
- Imported titles decode accented HTML entities, and about and yesterday pages include sharing cards.
- The moon keeps a full 44px tap target when it sits at the right edge of the sky.
- Keyboard focus on the sun, moon and planets stays visible against a pale daytime sky.
- Touch screens show the "Look closer" hint on pictures, which before appeared only on hover.
- If today's page can't load for a moment, the front page asks you to try again instead of showing a server error.

## [0.1.0] - 2026-11-10

### Added

- A daily paper for The Hague with sourced pictures, facts, a word, a quiz, recipes and local events.
- A larger picture viewer with zoom, swipe and keyboard navigation, captions and source links.
- A living sky and almanac with selected-object details, sun and moon times, planets, sea conditions and tides.
- Daily games with browser-local progress and streaks, quiz answer review, and yesterday's paper.

### Changed

- The almanac includes an explicit Close control, and sky controls have larger touch targets.
- Correct quiz answers use one review line; missed answers keep both the chosen and correct answer.
- About and yesterday's paper use the current sky colours, with compact dune headers and one author link in the footer.

### Fixed

- Concurrent requests share one durably stored daily quiz, and incomplete days remain readable during background retries.
- Featured-article excerpts keep an artist's initials with their surname.
- Failed picture sources remain eligible for recovery without replacing pictures already shown.
- Long-running game and quiz streaks retain their completed days.
- Malformed agenda and weather data cannot break healthy sections or omit required weather fields.
- Rain forecasts describe expected rain and the two-hour dry outlook without promising a dry spell.

[Unreleased]: https://github.com/simonvanlierde/duinlab-today/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/simonvanlierde/duinlab-today/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/simonvanlierde/duinlab-today/releases/tag/v0.1.0
