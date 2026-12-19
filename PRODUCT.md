# Product

What the paper is for and the constraints that shape it. The code, README and
[configuration](docs/configuration.md) hold the current sources, sections and settings.

## Platform

Web: one Astro site on one Cloudflare Worker, with Svelte islands for the interactive parts. No
other backend.

## Users

Household readers come first, on phone and desktop. One maintains the page; the other needs no
technical context. Visitors, and people making their own version for their city, should find it
makes sense the first time they open it.

## Product Purpose

A daily morning paper for curious people: today's pictures, a few sourced facts, a word, a short
quiz, the sky and weather, and the daily web games they play. It succeeds when they open it most
mornings and it replaces a bookmarks folder and a dozen open tabs.

## Positioning

Hand-picked and sourced, never generated. Every fact and picture comes from a named source and
links back to it, so the reader can check it and the source gets its credit. `/today.json` serves
the same day to other uses, such as an email digest.

## Product Principles

- **A paper, not a feed.** It is finite: one edition a day, the same for everyone, and it ends.
  No news section, because news is endless and attention-grabbing, which is what this paper is not.
- **Sourced facts only.** A missing item stays missing: never yesterday's, never made up.
- **Nothing personal leaves the browser.** No accounts and nothing about visitors stored on the
  server. Checkmarks, streaks and quiz answers live in the browser, and the page still works when
  storage doesn't.
- **Resilient by section.** A source that fails drops its own section or slide, never the page.
- **Readable without JavaScript.** Everything reads without it, the quiz included. Script only adds
  what moves or remembers: the moving sky, the picture viewer, the almanac selection, and game and quiz progress.
- **Phone and desktop are equal.** The reading and pictures lead on both; no mobile afterthought.
- **Pictures are shown whole and credited**, and can be looked at closely without losing your place.
- **Games stay on their own sites.** The page can't see if a game was finished, so opening one counts.
- **Local is welcome, never required.** City-specific feeds switch on per configuration; another
  city still gets a complete paper.

## Brand

- Domain `today.duinlab.nl`. "Duin" is Dutch for dune: a loose nod is welcome, a beach theme is not.
- Voice: warm and wry. Friendly with a little dry humour, never cute.
- It must not feel like a news site (busy, attention-grabbing), a SaaS dashboard (cards, KPIs,
  cold) or a dry academic page. Some play is fine.
- There are no brand assets. The daily pictures and their credits are the imagery.

## Open questions

- A shared view of each other's progress would need state on the server, which breaks "nothing
  personal leaves the browser". Not now.
