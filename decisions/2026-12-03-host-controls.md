---
title: "Control file: the hub sets the host's pause and memory cap"
status: current
date: 2026-12-03
area: Runtime
replaces: []
replaced_by: []
extends: [2026-11-30-host-agent]
covers: [packages/runtime/src/host/controls.ts, packages/runtime/src/host/agent.ts]
verified: 49e9804c2
sources: [designs/2026-12-02-queue-feed.md, "William, 2026-12-03: a global pause and a 2 GB soft memory limit for the queue, set in the hub"]
---
## Problem

The queue had no way to stop or shrink it to free the Mac, short of stopping the launchd job.

## Options

- Control file the hub writes, the agent watches (picked).
- Door flag per host: a round trip and a table for a local switch.
- `launchctl bootout`: no soft mode, no memory cap, the hub cannot show it.

## Choice

`controls.json` beside the agent's state, out of the feeds folder. The pause beats every [admission](../how-it-works/admission-control.md) gate: soft lets runs finish, hard stops them and releases each row with no failure counted. The memory cap is one more semaphore in MB, soft only. The feed echoes the controls, so the hub draws from one source.

## When to switch

A second host joins, or the pause must reach a host from away: move it to the door.
