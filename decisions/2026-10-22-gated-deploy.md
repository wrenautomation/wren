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

Not recorded.

## Choice

Builds and not-live uploads run beside the gates. Nothing touches the box, the database or traffic until the gates pass. Then migrations, the box worker's new blue-green slot, a new Lambda version, and last the Cloudflare Workers, within seconds. The old slot drains: rows finish on the build they started on. Undo is a new push; a failed box build hands back to the live slot.

## When to switch

Not recorded.
