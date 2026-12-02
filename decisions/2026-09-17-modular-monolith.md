---
title: "Modular monolith: one TypeScript monorepo, package layers point down"
status: current
date: 2026-09-17
area: Runtime
replaces: []
replaced_by: []
covers: [scripts/layers-guard.mjs, pnpm-workspace.yaml, turbo.json]
verified: 7afacfa8b
sources: [designs/2026-09-17-platform-spec.md, designs/2026-10-11-dead-letters.md, designs/2026-10-24-code-quality-handoff.md]
---
## Problem

One language front and back, many products, one deploy, without a call graph that tangles.

## Options

- Microservices with gRPC: network hops and version skew for no gain at this size.
- One monorepo, many packages, one deploy (picked).

## Choice

pnpm workspaces + Turborepo, Node 24, TypeScript, exact pins. Package layers: a package imports its own layer or a lower one, never a higher one, never in a cycle; apps import anything. `layers-guard.mjs` fails a new package with no row. Each package owns its Drizzle schema. A service splits out only when it needs its own runtime (box, desk).

## When to switch

A part that needs its own release cadence or its own runtime: split it into its own repo (as vireo, aerie and engine did).
