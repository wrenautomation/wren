---
title: "Spec as artifact: design artifacts own values; gate diffs computed styles"
status: current
date: 2026-10-21
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/.storybook/match.mjs, packages/ui/match/parts.ts, scripts/gates.sh]
verified: 7afacfa8b
sources: [designs/2026-10-20-design-language.md, designs/2026-10-21-artifact-match.md]
---
## Problem

Builders kept old token values and wrote CSS by eye, so the UI drifted from the design.

## Options

Not recorded.

## Choice

Two artifacts are the source of truth (Design Language, Studio and Marketing); the repo holds a copy of each. Tokens and part CSS port their values as is. The match check opens the artifact and the story in Playwright and compares `getComputedStyle` for a fixed property list, never pixels. It runs in `gates.sh ui` and CI. From 11-28, colour and material come from the style set's v116/v119.

## When to switch

Not recorded.
