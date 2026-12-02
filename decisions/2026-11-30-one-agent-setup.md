---
title: "One `anton` setup: skills route implicitly; the setup needs every app grant"
status: current
date: 2026-11-30
area: UI
replaces: [2026-11-04-setup-per-product]
replaced_by: []
covers: [packages/agent/src/setups.ts, packages/agent/src/relay.ts]
verified: 7afacfa8b
sources: [designs/2026-11-04-multi-user-runtime.md]
---
## Problem

The agent should be one thread across pages, picking skills the way Claude Code does.

## Options

- A: hide the picker, keep per-product setups: three threads.
- B: one `anton` setup with every skill (picked).

## Choice

`Setup.app` became `apps[]`; the relay and `wren agent` require a run grant on each. The page line and the words pick the skill; `/` picks one by hand. A client offer with fewer apps is a smaller setup beside `anton`.

## When to switch

Not recorded.
