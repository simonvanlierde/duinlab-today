# Editing duinlab-today

[DEVELOPMENT.md](DEVELOPMENT.md) has the setup, checks and test commands. Start the dev server in the
background with `just dev`; `pnpm exec astro dev stop`, `status` and `logs` manage it.

Rules the code doesn't show:

- **e2e never calls a live source.** The Worker reads every source from `e2e/fixture-server.mjs`
  through `FIXTURE_ORIGIN`. A failing section in e2e is a real bug, not a flaky upstream. A new source
  needs its fixture there and in `src/lib/fixtures.ts`.
- **The sky e2e depends on today's date.** The sun, moon and planets sit at their real positions, so a
  body can move somewhere new and turn every branch red at once. Reproduce the failure locally and
  check main's last run before you rerun. New sky tests pin the browser clock with `pinSky()` from `e2e/sky.ts`.
- **The sky boot script is serialized.** `src/components/boot.ts` ships `boot` to the browser with
  `toString()`, so it can't see module-level names. Pass a helper through `INLINED` and call it as
  `cfg.<name>`; pass data through the `cfg` object and its `Cfg` type. A direct reference type-checks
  and passes the unit tests, but is undefined in the browser.
- **The KV feeds come from outside this repository.** Scheduled jobs write `agenda/v1` and `rain/v1`
  to the `DAYS` namespace. Their formats are in
  [docs/configuration.md](docs/configuration.md#kv-feeds); a change to them breaks those jobs.
