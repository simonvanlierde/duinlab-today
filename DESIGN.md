---
name: "duinlab-today"
description: "A daily paper for The Hague with pictures, sourced facts, weather, a quiz and web games, under a sky that follows the real sun."
colors:
  ink: 'light-dark(#1d1a26, #f1eef8)'
  mute: 'light-dark(#585164, #c4c5de)'
  lit: 'light-dark(#c2410c, #ff9f5a)'
  lit-text: 'light-dark(#9a3412, #ffc493)'
  sky-text: '#fff'
typography:
  body:
    # Literata Georgia and Literata Noto are metric-matched fallbacks, defined in src/styles/global.css
    fontFamily: 'Literata, Literata Georgia, Literata Noto, Georgia, serif'
    fontSize: '1rem'
    lineHeight: 1.55
  label:
    fontFamily: 'Barlow Semi Condensed, Arial Narrow, sans-serif'
    fontSize: '0.8125rem'
    fontWeight: 600
    letterSpacing: '0.14em'
---

# Design System: duinlab-today

## Overview

A finite morning paper for a household in The Hague, open to anyone. Keep its living
sky, dune horizon, sourced images and quiet editorial rules. The paper is Read; the image
itself is Experience, with the controls supporting it. [PRODUCT.md](PRODUCT.md) holds product constraints.
The tokens above are the `--ink`, `--mute`, `--lit` and `--lit-text` variables in `src/styles/global.css`, which stay the source.

## Colors

The sky's four stops and ground come from sun altitude in sky.ts; do not freeze them into a
single palette. Ground determines light/dark ink. Orange (`lit`) means played games; quiz answers use
ink. White occasion text keeps the same readable foreground role as the date. Rules are ink
mixed at 16%; secondary ground is ink mixed at 5%. Keep source credits legible in both grounds.

## Typography

Self-host Literata regular/italic for reading, Barlow Semi Condensed 500/600 for labels,
controls, credits and numerals. Use tabular numerals for weather, times and counts. Body text
stays 1rem when compacting the desktop. Source credits wrap with long names. Keep explicit spaces
at Astro inline boundaries: they are content, and margins don't replace them.

## Layout

The paper leads on phones: pictures, facts/word/quiz, games, article, history and quote. At 1100px
it becomes pictures/article/history, reading/quote, and a game rail. Recipes and local events follow, paired from
900px. The container tops out at 1344px, with 16px gutters and 24px from 700px.

At 640px and below, use tighter
section spacing and a 40px horizon band; game hit areas stay 44px. Typical content fits at
1280×600, while unusually long daily content can scroll. Do not clip reading to force a fit.

## Elevation & Depth

The paper stays flat with editorial rules. The almanac floats above a dimmed sky. The viewer
uses the page's own ground and a sky-toned backdrop. No cards, frosted glass or decorative depth.

## Shapes

Round sky bodies and game marks reflect their subjects. Picture selectors are 8px circles
inside 44px buttons. Keep the artwork rectangular, uncropped and contained; the viewer may crop
only plain studio backdrop, and one control brings back the whole picture.

## Components

The 6:5 picture frame stays put between slides and gets shorter on low screens.
The caption links the title to the source page. Keep separate links for licences, not museum home
pages. Browsing controls sit directly below the current caption. Source notes appear only in the viewer.
Touch browsing uses swipe or dots, and the dots wrap
when they run out of room. Fine-pointer arrows appear from 480px. The image
link hints on hover/focus and opens originals in a viewer, with preview fallback and source links.
The viewer grows out of the opened picture, shows the preview at once and swaps in the original
when it arrives. A small subject on a plain backdrop opens framed. A click or tap zooms at that
point, a mouse drag pans, and a swipe down closes.
The picture count sits between the browsing buttons. On wide screens all controls sit beside the image.
Every page uses the same fixed dune shape and horizon insets.
NASA leads when available. If its API returns a logo placeholder, the official APOD feed supplies the image.

The almanac places the selected object's real, live node first, followed by Sun and moon,
Planets tonight and At Scheveningen groups. Restore original group order on the next selection.
Planet names and observing windows align without turning facts into cards.

Games mark on opening, with browser-local streaks and no undo. About explains this directly.
The quiz's existing dawn glow, score, review and end-of-paper line are the quiet completion
moment; keep them as they are. Reduced-motion preferences stop animation.

## Do's and Don'ts

Preserve source credits, all the games, keyboard focus restoration, no-JavaScript reading and
missing-source resilience. Validate day-specific feeds; never replace a missing daily item with
yesterday's. Do not invent alt descriptions, hide facts, add accounts, or create a component
library for a few similar selectors.
