---
title: "Storybook + Vitest browser: every story is a render, play, axe test"
status: current
date: 2026-10-17
area: UI
replaces: [2026-10-17-ladle-stories]
replaced_by: []
covers: [packages/ui/.storybook/main.ts, apps/portal/.storybook/main.ts]
verified: 7afacfa8b
sources: [designs/2026-10-17-storybook-visual-tests.md]
---
## Problem

Story tests must catch broken renders, interactions and contrast without a hosted service.

## Options

- Pixel baselines: Chromatic (paid, hosted), Lost Pixel (stale), Vitest `toMatchScreenshot` (picked, then dropped 10-18).

## Choice

Storybook 10 with `@storybook/addon-vitest`: each story renders in headless Chromium, runs its `play`, and fails on an axe error. Light at 390, dark at 1280. Screenshots off since 10-18 (364 baselines removed): they made more noise than they caught. Runs queue on the checks lock.

## When to switch

Bring screenshots back: `toMatchScreenshot` in `afterEach`, baselines from one OS image (Docker run, 3adccbca).
