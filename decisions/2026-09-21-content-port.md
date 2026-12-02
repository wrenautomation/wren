---
title: "Facade: one `ContentChannel` port per platform, API first, browser fallback"
status: current
date: 2026-09-21
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/core/src/index.ts]
verified: 7afacfa8b
sources: [designs/2026-09-21-content-channels.md]
---
## Problem

Post, list and read metrics on LinkedIn and YouTube where each platform's API covers only part of the job.

## Options

Not recorded.

## Choice

One port (`publish`, `list`, `metrics`, `comments`, `reply`). autobrowse serves each site under its official REST shape (`sites`): a facade: the API when it holds a token, else a Playwright fallback. Callers never know which; each row stores `fetchedWith` (`api|browser`). A publish is `irreversible`: autobrowse's gate holds a browser post for a yes. Replaces the 09-17 spec's "nothing touches linkedin.com from code".

## When to switch

Not recorded.
