---
title: "Setup records: one agent setup per product, gated by app grants"
status: replaced
date: 2026-11-04
area: UI
replaces: []
replaced_by: [2026-11-30-one-agent-setup]
covers: [packages/agent/src/setups.ts]
verified: 7afacfa8b
sources: [designs/2026-11-04-multi-user-runtime.md]
---
## Problem

Sell tools as separate products without code per offer.

## Options

- A: each setup names a portal app; access is the existing grants (picked).
- B: a policy engine (Cedar, OpenFGA): a second access model.
- C: per-user skill filters: prompt and cache vary per user.

## Choice

A setup is data: app, cwd, model, tools, skills, MCP config, env names. The page picked the setup by its product (Research → Birdwatch, Variants → Vireo). A purchase is a grant; a trial a grant with `until` or `usesLeft`.

## When to switch

Three chat lists, and a chat stopped at the page edge.
