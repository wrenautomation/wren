---
title: "Three homes: Lambda for bursts, EC2 box for state, Cloudflare edge"
status: current
date: 2026-10-11
area: Runtime
replaces: []
replaced_by: []
covers: [deploy/scripts/deploy.sh, deploy/scripts/box-worker.sh]
verified: 7afacfa8b
sources: [designs/2026-10-11-deployment.md, designs/2026-11-09-own-runtime.md]
---
## Problem

Where each part runs, at near $0.

## Options

- ECS, Kubernetes, Fly, Vercel: none removes a problem we have.

## Choice

Lambda `wren-prod-worker`: bursty handlers, $0 idle. The box (EC2 t4g.small): Postgres, PgBouncer, the box worker and door, NATS, Listmonk. Cloudflare: portal, phone and sign-in Workers, LLM gateway, lander, media. A job that runs steadily or past 15 min goes to the box; a thin edge read to Cloudflare.

## When to switch

Box CPU or memory full: a bigger box (t4g.medium RI from 2027-01-01) before a second one.
