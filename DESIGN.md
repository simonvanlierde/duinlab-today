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

These are the principles behind the design, not a spec. The code holds the current sizes,
breakpoints and wording. Change those freely when the result reads better; change a principle here
when it no longer holds.

## Overview

A finite morning paper for a household in The Hague, open to anyone. The paper is for reading; the
pictures are the experience, and the controls serve them. [PRODUCT.md](PRODUCT.md) holds the
product constraints.

## Colour

The sky follows the real sun, so its colours come from the sun's altitude, never from a fixed
palette. The ground decides between light and dark ink. Orange (`lit`) marks what you've played.
Text on the sky and source credits stay legible in every phase; the contrast test checks this.

## Typography

Literata for reading, Barlow Semi Condensed for labels, controls, credits and numerals, both
self-hosted. Numbers that line up (weather, times, counts) use tabular numerals. Body text stays
at a comfortable reading size on every screen.

## Layout

Phones come first, with the pictures leading. Wider screens add columns rather than stretch them.
Typical content fits a laptop screen without scrolling, but never clip reading to force a fit.

## Depth and shape

The paper is flat, with editorial rules between sections: no cards, frosted glass or decorative
depth. Only the almanac and the picture viewer float above it. Shapes follow their subjects:
round sky bodies, rectangular artwork.

## Pictures

Show artwork whole: rectangular, uncropped, with its credit and licence linked. The viewer is
for looking closely, and any crop it makes can be undone in one step. Browsing should work by
touch, mouse and keyboard.

## Do's and don'ts

- Credit every source, and link licences, not home pages.
- Keep every page readable without JavaScript, and keep a section working when its source fails.
- Never show yesterday's item in place of a missing one, and never invent alt text.
- Touch targets are at least 44px. Keyboard focus returns where it was. Reduced motion stops animation.
- Games stay local to the browser: no accounts, no undo.
- Keep the paper finite and quiet: it ends, and it says so.
