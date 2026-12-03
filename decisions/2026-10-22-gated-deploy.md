---
title: "Gated deploy: upload early, gates, migrate, new box slot, Workers last"
status: current
date: 2026-10-22
area: Run
replaces: []
replaced_by: []
covers: [deploy/scripts/deploy.sh, deploy/scripts/ci-steps.sh, .github/workflows/ci.yml]
verified: 7afacfa8b
sources: [docs/operations.md]
---
## Problem

A green push to `main` must reach prod with no half-live state.

## Options

- A: a gated pipeline: uploads beside the gates, then migrations, a blue-green slot on the box, a new Lambda version, Workers last (picked): no half-live state.
- B: canary or rolling deploy with traffic shifting: smaller blast radius, but needs a load balancer and two live versions on one database.
- C: deploy each piece on its own as it builds: fast, but a window where the Worker, Lambda and schema disagree.

Backfilled 12-03 from the card's own constraints; the design docs kept no comparison.

## Choice

Builds and not-live uploads run beside the gates. Nothing touches the box, the database or traffic until the gates pass. Then migrations, the box worker's new blue-green slot, a new Lambda version, and last the Cloudflare Workers, within seconds. The old slot drains: rows finish on the build they started on. Undo is a new push; a failed box build hands back to the live slot.

## When to switch

Not recorded.
