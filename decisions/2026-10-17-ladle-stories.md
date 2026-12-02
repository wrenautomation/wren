---
title: "Ladle: a lightweight story workbench for `@wren/ui`"
status: replaced
date: 2026-10-17
area: UI
replaces: []
replaced_by: [2026-10-17-stories-as-tests]
covers: [packages/ui/package.json]
verified: 7afacfa8b
sources: [designs/2026-10-17-ui-workbench-and-fast-ci.md]
---
## Problem

A small UI change cost a whole-monorepo loop.

## Options

- Ladle: Vite-native, MIT, light (picked).
- Storybook: heavier, and no addons were needed.

## Choice

Stories per part in Component Story Format; an agent tunes one part in about 3 files.

## When to switch

Ladle went stale (5.1.1 last, pinned to Vite 6; the portal is on Vite 8).
