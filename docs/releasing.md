# Releasing

This repository deploys from `main`. Forks can use the manual deployment steps in [configuration and deployment](configuration.md).
A release tag records a reviewed version. It doesn't deploy it.

## Day storage

Each day lives in a SQLite Durable Object with a KV mirror, and both expire after two days in the
configured time zone. SQLite Durable Objects are
[supported on the Workers Free plan](https://developers.cloudflare.com/durable-objects/platform/pricing/);
no paid plan is needed.

## Configuration changes

Settings in `site.toml` apply at build time. Restart development servers after you edit them.
For a fork, follow [configuration and deployment](configuration.md) before running any Wrangler deployment or secret command.
Each deployment needs its own Worker, KV namespace and domain settings.

Only a new latitude, longitude or time zone gives a separate daily cache. Content, branding, display units and games don't regenerate the quiz.
Before a release, check a changed profile's local date, clock, weather and omitted sections on `/` and `/today.json`.

## Prepare and publish

1. Review the whole release and run `just check`, `just e2e`, and the production dependency audit.
   Run builds and browser tests sequentially: both write `dist/`.
2. Merge the reviewed release PR and wait for main's checks and production deployment. Verify
   pictures, almanac Close, quiz review, yesterday's paper and `/today.json` on production.
3. Prepare the long-form release notes in `docs/releases/`, following `docs/releases/0.1.0.md`. The GitHub
   release itself carries that version's `CHANGELOG.md` section, not this file.
4. Run `just release X.Y.Z`: it cuts `[Unreleased]` in `CHANGELOG.md` into `[X.Y.Z]` and sets
   `package.json`'s version in one commit. After the last review pass, run `just review-stamp`: it records a
   hash of every file in `.github/release-review`. Merge both commits, then run `just release X.Y.Z` again on
   up-to-date `main` to sign and push the tag `vX.Y.Z`. The tag step refuses a `main` that changed after the stamp. The release workflow publishes the GitHub release with that
   version's changelog section. Signing needs a key listed in `.github/allowed_signers`.

The release ships a website, so it attaches no build. From v0.3.0 on it attaches a CycloneDX SBOM of the locked
runtime dependencies, `duinlab-today-ts-X.Y.Z.cdx.json`, with a signed provenance attestation in
`duinlab-today-ts-X.Y.Z.cdx.json.intoto.jsonl`. To check the SBOM, download both files and run this, with your release's version in place of 0.3.0:

```sh
gh attestation verify duinlab-today-ts-0.3.0.cdx.json \
  --repo simonvanlierde/duinlab-today \
  --bundle duinlab-today-ts-0.3.0.cdx.json.intoto.jsonl \
  --signer-workflow simonvanlierde/duinlab-today/.github/workflows/release.yml
```

## Check a release tag

Each tag from v0.2.0 on is signed with an SSH key listed in `.github/allowed_signers`; v0.1.0 is not.
To check one, point Git at that file and verify the tag:

```sh
git -c gpg.ssh.allowedSignersFile=.github/allowed_signers verify-tag v0.2.0
```

## Rebuild a release

Two builds of one commit give the same `dist/` byte for byte when they run at the same path with
the same `ASTRO_KEY`. Astro writes the project's absolute path into the server bundle. Without
`ASTRO_KEY` it also draws a new random key for server islands, which this site doesn't use.
This shows the build is repeatable; it doesn't compare it with the deployed Worker.

```sh
pnpm install --frozen-lockfile
export ASTRO_KEY="$(pnpm exec astro create-key | sed -n 's/^ASTRO_KEY=//p')"
test -n "$ASTRO_KEY" && pnpm run build
first=$(mktemp -d) && cp -r dist/. "$first"
rm -rf dist && pnpm run build && diff -r "$first" dist && echo identical
```
