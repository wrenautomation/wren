---
title: "Host admission: CPU load gate with hysteresis before the probe"
status: current
date: 2026-12-02
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/host/admission.ts, packages/runtime/src/host/agent.ts]
verified: 49e9804c2
sources: [designs/2026-12-02-queue-feed.md]
---
## Problem

A slow `autobrowse load` probe on a busy Mac stalled the careers queue for 40 minutes, with no reason shown.

## Options

- A: a long-lived probe child: needs a supervisor.
- B: import autobrowse's `loadNow()`: runtime depends on autobrowse.
- C: reimplement in wren: two copies of the logic.
- D: CPU check first, CLI probe below it (picked).

## Choice

[Admission control](../how-it-works/admission-control.md) with hysteresis: pause browser and Claude pool claims above 2.0 load per core; resume below 1.6. Small Node pools still claim, also when the probe fails. `admit()` stays pure and reports a `why`. Hold reasons and the queue go to feed files the hub reads.

## When to switch

Probes still time out with the `load --json` fast path in place (autobrowse 9d156ed): move the probe in-process.
