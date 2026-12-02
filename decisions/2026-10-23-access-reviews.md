---
title: "Platform app reviews: catalog in code, state and event log in Postgres"
status: current
date: 2026-10-23
area: Data
replaces: []
replaced_by: []
covers: [packages/starling/inbound/src/connect/app-reviews.ts, packages/starling/inbound/src/connect/review-log.ts, apps/cli/src/app-reviews.ts]
verified: 7afacfa8b
sources: [designs/2026-10-23-access-reviews.md, designs/2026-10-09-app-reviews.md]
---
## Problem

Each platform review was one text field in code: no history, no ticket ids, Wren only.

## Options

Not recorded.

## Choice

What a review kind needs is a catalog in code, shared by every tenant. State lives in `access_reviews` (one row per client and kind) and `access_review_events` (append-only steps). One write path, `logReview`: a step sets the state and the next recheck.

## When to switch

Not recorded.
