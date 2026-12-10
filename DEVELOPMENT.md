# Development

## Set up

Install Node 22.23.4 or later (CI uses 26), [pnpm](https://pnpm.io/installation) and
[just](https://just.systems/man/en/packages.html). Use the pnpm version pinned by
`packageManager` in `package.json`.

```sh
pnpm install
pnpm exec prek install
just check
```

`pnpm exec prek install` sets up the git hooks, including the commit-message and sign-off checks.

`just dev` starts the dev server in the background. Use `pnpm exec astro dev status` to check it,
`pnpm exec astro dev logs` to read its output and `pnpm exec astro dev stop` to end it.
Restart it after you edit `site.toml`: settings are read at build time.

For the NASA slide in local runs, put a line `NASA_API_KEY=<your key>` in `.dev.vars`.
Without a key the strip has no NASA slide. The tests don't need it.

## Check

`just check` runs CI's lint, types (`astro check` and `svelte-check`), unit tests, build, licence check
and production dependency audit. `just fmt` fixes and formats. `just hooks` runs the git hooks over the
whole repo. Checks and builds generate Cloudflare runtime and binding types from `wrangler.jsonc`.
`just` lists every recipe.

[Architecture](docs/architecture.md) maps the modules, the request and cron paths, and every cache and store.

## Browser tests

Install Chromium once with `pnpm exec playwright install chromium`. Then:

- `just e2e` runs the browser tests against a production build: the default suite and a separate APOD
  suite with a fixture key, so no real NASA key is needed. They include axe scans of the today,
  yesterday, about and 404 pages, and a print-layout check.
- `just city-profiles` runs the city checks once for each `examples/*.toml`, as CI does.

The Worker reads every source from a local fixture server
([`e2e/fixture-server.mjs`](e2e/fixture-server.mjs)), so the tests run offline with repeatable content.
[Architecture](docs/architecture.md#fixtures) says how the build points the Worker at it.

## Maintainer tasks

Read [release preparation](docs/releasing.md) before a deployment or release tag.
Forks deploy as [configuration and deployment](docs/configuration.md#deploy-a-fork) describes.

### NASA key

The production job stores the NASA key as a Worker secret on every deploy, from `NASA_API_KEY` in the
`production` environment.
NASA leads the picture strip when available. If its API returns a placeholder or fails, the
Worker reads the same day's image, credit and description from NASA's official APOD feed.

### Pull request previews

Each ready pull request deploys `duinlab-today-pr-<number>` to workers.dev and posts its address on the
pull request. Each commit gets a fresh preview cache. The same fixtures as the e2e tests
([`src/lib/fixtures.ts`](src/lib/fixtures.ts)) answer every source, so the preview Worker never calls a live
API and shows a full paper on any day. Visitors' browsers still load the pictures from their hosts.
`env.preview` in `wrangler.jsonc` has no cron and no custom domain.

Its first deploy creates its own KV namespace, `duinlab-today-pr-<number>-days`. When the pull request
closes or turns draft, `.github/workflows/preview-retire.yml` deletes the Worker and the namespace, and
a daily sweep removes any it missed.

Previews need `CLOUDFLARE_API_TOKEN` (Workers Scripts and Workers KV Storage, edit) and
`CLOUDFLARE_ACCOUNT_ID` in the `preview` environment. Pull requests from forks and bots get none.
To build one locally, run `PREVIEW=local CLOUDFLARE_ENV=preview pnpm run build`, then
`pnpm exec wrangler dev`.

### Social card

The social card `public/og.png` is rendered from `docs/og-card.html`. Keep its text inside the centred
630 px column, because some link previews crop to it. After editing, run `just og-card`.
