---
title: "Storybook drafts: real portal pages in the new shell before release"
status: current
date: 2026-11-26
area: UI
replaces: []
replaced_by: []
covers: [apps/portal/.storybook/main.ts, apps/portal/web/src/redesign/shell.stories.tsx, apps/portal/web/src/redesign/anton.stories.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-26-redesign.md]
---
## Problem

Move to v116's shape without clients seeing half-done work.

## Options

- A: real page stories in the new shell on MSW (picked).
- B: static copies of v116: a second UI system.
- C: change the portal in place: clients see drafts.

## Choice

A `Redesign` Storybook root renders the real pages with the raycast look; new shapes go behind a prop. The portal migrates by strangler fig, place by place, after William approves.

## When to switch

Not recorded.
