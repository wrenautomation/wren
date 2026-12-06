---
title: Intra-turn dock reads after the words, rows resolve from skeletons
covers:
  - packages/ui/src/agent-peeks.tsx 643483f4ccb864fe1b75c064911bb6b98a2ccdbc
  - packages/ui/src/fixtures/films.ts c210d12b4e7cdb1ea950e739b1ff4438ff7c2e8c
  - packages/ui/src/fixtures/peeks.ts 58e9cbd82e48286f53011ce504862e838b073c2f
  - packages/ui/src/agent-peeks.stories.tsx 4a29ea3b2f7546dee99b8f8b10caefc2609b8f9d
---

## Precedent

PT-21, AG-18. Reference: demos.liubruce.me/intra-turn/app.html (William, 12-06): the read lags the typing, skeleton loaders hold each row, no dock while typing.

## States

| State | Shot |
|---|---|
| Typing: no dock | ~/Pictures/ui-proof/wren/intra-turn-films/read-lag/read-{site,export,trip,winback}.png, first row |
| Reading: skeleton rows (bars sized to the words, tiles shaped as the grid) | read-lag/read-*.png rows 2-3; read-lag/film-site-at6400-{390,1280}-{light,dark}.png |
| Resolved: each row blurs in, tiles stagger their wireframes | read-lag/read-*.png rows 3-5; read-lag/film-trip-at6500-*.png |
| After send | read-lag/film-site-at9500-*.png |

## Worst case

Winback: 7 rows read in 1.6 s (step capped at 1600 ms / rows). The tiles skeleton keeps the 2x2 or 3-column grid, so the resolve does not jump.

## Transitions

Beat sheets at 8 fps of each read window (read-lag/read-*.png). The skeleton grows in on the dock height ease; skeleton to row is a `Swap` (blur cross) inside `FitHeight`. No blank frame, no one-frame swap. Films: ~/Pictures/ui-proof/wren/intra-turn-films/films-v2/{site,winback,export,trip}.mp4 (22.0, 24.4, 25.0, 26.5 s). The trip take was spoiled once by a Storybook rebuild; shot again.

## Checks

box-fit: clip SPAN (skeleton bar: its shimmer moves inside overflow-hidden by design); clip INPUT (Base UI hidden number input); clip DIV "Ran a command" (mid height animation). tells: 1 FAIL on an old line (film cursor drop-shadow, stories:104), not this change. `peers check ui` passed.

## Review

No fresh-eye review: one new state (skeleton) on a part reviewed in intra-turn-films/review2.md; checked frame by frame instead.

## Not checked

Reduced motion on the skeleton swap (Swap falls back to a cross-fade); a live model behind the read.
