---
title: "Campaigns: a group on the metro map; each act stamps its campaign"
status: current
date: 2026-11-02
area: Data
replaces: []
replaced_by: []
covers: [packages/pipeline/src/metro-campaigns.ts, packages/pipeline/src/campaign-numbers.ts]
verified: 7afacfa8b
sources: [designs/2026-11-02-campaigns.md]
---
## Problem

A campaign (one offer, audience, CTA ladder) must be a primitive that targets channels and counts results.

## Options

- A: a group on the metro map with campaign fields (picked).
- B: a versioned `campaign_versions` row: two homes for one idea.
- C: one map per campaign: no single business view.

## Choice

The map draws, versions, diffs and merges campaigns. A loop pass walks live campaigns in order, the default last; each act carries the campaign id.

## When to switch

Not recorded.
