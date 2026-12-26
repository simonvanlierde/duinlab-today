# Adding a source

A new picture source or game is a small pull request. Open an issue first only for something larger,
such as a new section on the page ([CONTRIBUTING](../.github/CONTRIBUTING.md#scope-and-response)).

## A picture source

A picture source is an open-access collection with a search API that needs no key. Each day it
returns one picture, the same for every visitor.

1. **List it** in [`src/lib/picture-sources.ts`](../src/lib/picture-sources.ts) under a short id,
   with the name the About page shows and the host the privacy line names. Settings a person
   can choose, such as Wellcome's `subjects`, go in `options` with their default.
   Add the ID and any settings to [`site.schema.json`](../site.schema.json) for editor completion.
2. **Write the adapter** in `src/lib/sources/pictures/<id>.ts`. Use
   [`cleveland.ts`](../src/lib/sources/pictures/cleveland.ts) as the model:
   - `parse<Id>` turns one search result into a `Picture`, or null when the work isn't public
     domain or openly licensed, or lacks an image, a title or a page. Pass the fields to
     `artwork()`, which writes the alt text from the title and artist when the source has none.
   - Pass an optional plain-text `explanation` from the source or a `descriptionUrl` for a separate
     catalogue note. Use `licenseUrl` for a distinct licence link. The title already links to `pageUrl`.
   - `fetch<Id>(date)` asks for the result count and passes it to `dayPick()` in
     [`kit.ts`](../src/lib/sources/pictures/kit.ts) with a function that fetches a few results from
     a given start. `dayPick()` picks the day's start, and tries up to two other starts when a window
     holds nothing usable. Return `firstPicture()` over each window, so one unusable work doesn't
     empty the day. Throw when the source fails, such as when a window's answer lacks its result
     list or no object request in it answered. An adapter that fetches objects one by one calls the
     window's `failed()` for each object that didn't answer. `dayPick()` returns `NONE` only when
     every request in every window answered with nothing usable, and the day doesn't ask that
     source again until tomorrow.
     Wrap it in `safe()`: a failing source must not affect the others.
   - Give the picture's `width` and `height` when the API has them. Otherwise the Worker reads
     them from the image header.
   - A IIIF or Wikimedia image URL gets a smaller copy for phones from `imageSources()` in
     [`src/lib/image-sources.ts`](../src/lib/image-sources.ts). If the host may refuse other
     sizes, add it to `UNVERIFIED` there so the page keeps the stored URL.
3. **Register the adapter** in `SOURCES` in [`src/lib/sources/picture.ts`](../src/lib/sources/picture.ts).
   The type check fails until a listed source has one.
4. **Record a fixture.** Save a trimmed search response to `test/unit/fixtures/<id>-search.json`.
   Answer its API host from it in [`src/lib/fixtures.ts`](../src/lib/fixtures.ts), so e2e tests
   and pull request previews run without the network. Add its image host to
   [`e2e/fixture-pictures.ts`](../e2e/fixture-pictures.ts), and add the ID to `content.pictures` in
   [`e2e/site.toml`](../e2e/site.toml) so the e2e suite shows it.
5. **Test the parser** in `test/unit/sources.test.ts`, imported from its adapter: a good result, and one it must refuse.
6. **Document it** in the sources table in [configuration.md](configuration.md#pictures-and-local-sources).
   If `site.toml` enables it, also add it to the README's source list and the privacy statement's
   list of sites the browser contacts.

`just check` and `just e2e` must pass. Say in the pull request whether you could reach the API
from a Cloudflare Worker: some museums block Cloudflare's network.

## A game

Games are links to daily puzzles on other sites. Add a `[[games]]` table with `id`, `name`,
`url` and `blurb` to [`src/data/games.toml`](../src/data/games.toml), in alphabetical order by `id`.
Any configuration can then list it by `id` alone. The game must be free to play in a browser,
with a new puzzle each day. Keep the blurb to one short sentence that says what you do.

For a game only your own page shows, put the same four fields in your `site.toml` instead
([configuration](configuration.md#games)).

## Other sources

Each section's adapter is in [`src/lib/sources/`](../src/lib/sources/): weather, tides, the quiz,
the word, recipes and events. [`src/lib/build.ts`](../src/lib/build.ts) fetches the day's sections
once per day, and [`src/lib/today.ts`](../src/lib/today.ts) adds the ones that change during the
day. A venue in The Hague whose agenda page lists schema.org `Event` JSON-LD is one entry in `VENUES` in
[`events.ts`](../src/lib/sources/events.ts), its host in `SITE_NAMES` there, and a fixture. A new section changes the page layout as well, so open an issue to agree on it first.
