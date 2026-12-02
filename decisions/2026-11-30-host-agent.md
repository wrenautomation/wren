---
title: "Host agent: claims runs only under the Mac's Chrome, claude, memory caps"
status: current
date: 2026-11-30
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/host/admission.ts, packages/runtime/src/host/agent.ts]
verified: 7afacfa8b
sources: [designs/2026-11-30-shared-job-runtime.md, designs/2026-11-27-central-queue.md]
---
## Problem

Mac jobs started Chromes and `claude` runs with no shared limit on a 16 GB Mac.

## Options

- At claim, live count + reservations (picked).
- At claim, declared use only: misses the desk and explore Chromes.
- At every Chrome launch inside autobrowse: misses bare Playwright.

## Choice

One agent per machine (the kubelet's job). Admission control: claims only when Chromes ≤ 3, `claude` runs under cap and free memory ≥ 25%. One run per posting per stage. Kills orphans. A lost lease on Mac sleep re-claims with no failure counted.

## When to switch

More hosts join: each runs its own agent with its own budget.
