---
title: "Queue partition: headed Claude sessions pull runs no host pool claims"
status: current
date: 2026-12-03
area: Runtime
replaces: []
replaced_by: []
extends: [2026-11-30-host-agent]
covers: [packages/runtime/src/pg/pull.ts, deploy/mac/host-agent.json, apps/worker/src/rt.ts]
verified: 08be767c6
sources: [designs/2026-12-03-headed-take.md, "William, 2026-12-03: a separate partition that headed workers poll, no dedicated pool; the headed queue only holds work he must steer"]
---
## Problem

Some careers runs stop on what no script solves. A Claude session must drive the page while William watches, but the host agent retries anything it can claim.

## Options

- Take by id, the Claude session holds the run: races the host, a dead session costs a strike, needs a new route and token.
- Host holds the run, Claude feeds it data: no race, but Claude never drives the page.
- Headed partition (picked).

## Choice

Two pulled services. `CareersAgentTask` has a host pool (one Chrome, one `claude`) and is `LOCKED` by site profile: an unattended Claude tries first. Its `needs-human` goes to `CareersHeaded`, which no host pool lists. A Claude session that William opens claims it with `max: 1` over the normal pull path and holds the [lease](../how-it-works/leases-and-fencing.md). `/rt/release` hands it back with no failure counted; a dead session's lease lapses the same way.

## When to switch

More than one person takes headed runs, or a take needs a scoped token: give `CareersHeaded` its own grant.
