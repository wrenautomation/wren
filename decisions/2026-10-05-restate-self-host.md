---
title: "Self-hosted Restate: one node on the Postgres box behind Caddy"
status: replaced
date: 2026-10-05
area: Runtime
replaces: [2026-09-17-restate-cloud]
replaced_by: [2026-11-09-own-runtime]
covers: [deploy/scripts/box-front-door.sh]
verified: 7afacfa8b
sources: [designs/2026-10-05-restate-self-host.md, designs/2026-11-04-at-least-once.md]
---
## Problem

The Restate Cloud free tier was ~60x too small; paid plans start at $75+/month.

## Options

- A: one self-hosted Restate node on the Postgres box (picked): +$12/month, no per-action bill.
- B: a Restate Cloud paid plan: $75+/month, still metered per action.
- C: an own runtime on Postgres: no extra process, but a runtime to build (it replaced this on 11-09).

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

`restate-server` in Docker on the Postgres box (t4g.medium, +$12/month), RocksDB on the EBS volume, ingress through Caddy with a bearer, admin on loopback. The box role invokes Lambda; the desk serves through a Cloudflare Tunnel. Hourly data snapshots (11-04).

## When to switch

Replaced 11-09: two stores (Restate's log and Postgres) cannot commit a step and its writes together; Redis and browserless also on the box; Lambda mostly idle.
