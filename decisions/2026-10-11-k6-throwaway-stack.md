---
title: "k6 thresholds on a throwaway prod-shaped stack: one command, one verdict"
status: current
date: 2026-10-11
area: Run
replaces: []
replaced_by: []
covers: [scripts/loadtest.mjs, loadtest/scenarios/portal-reads.js]
verified: 7afacfa8b
sources: [designs/2026-10-11-load-testing.md]
---
## Problem

Find what is slow at load with clear pass criteria, not by guessing.

## Options

- k6 (picked): thresholds as code, exit code as verdict, one binary.
- Locust, Artillery, Gatling, JMeter: slower generators (Locust, Artillery), a JVM (Gatling) or XML plans (JMeter).

## Choice

`pnpm loadtest <scenario>`: Postgres in Docker, every migration, a seed shaped like prod, the worker from source with an empty env, so nothing reaches prod. The verdict is one line per threshold, CPU per process and the top statements by database time. `--stress` climbs users to the last stair that held.

## When to switch

Not recorded.
