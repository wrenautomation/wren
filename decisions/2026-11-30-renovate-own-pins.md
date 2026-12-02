---
title: "Renovate: our own npm pins bump, test and merge themselves"
status: current
date: 2026-11-30
area: Run
replaces: []
replaced_by: []
covers: [renovate.json, .github/workflows/renovate.yml]
verified: 7afacfa8b
sources: [designs/2026-11-30-own-package-bumps.md]
---
## Problem

Exact pins of our own packages drifted: nobody bumped them.

## Options

- 1: Renovate in our own Actions, branch automerge when green (picked for wren).
- 2: 1, plus publish on every green main push (picked for autobrowse).
- 3: link sibling repos: CI and the box cannot see them.
- 4: a bump script run by hand: the cause of the drift.

## Choice

Hourly self-hosted Renovate bumps only `@william_jin/*`, exact, on a `renovate/*` branch; engine packages share one branch. A GitHub App signs the pushes so CI runs. Green: the bot merges into `main`, and `main` deploys. Red: the branch waits.

## When to switch

Not recorded.
