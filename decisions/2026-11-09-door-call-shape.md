---
title: "HTTP RPC door: keep Restate's call shape, plain paths elsewhere"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/door.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

The door spoke Restate's ingress paths, which name a product no longer run.

## Options

- A: keep all paths: `/restate/` paths name a product we no longer run.
- B: keep `POST /<Service>/<key>/<handler>`, add `/health` and `/calls/{id}/output` (picked).
- C: own REST `/v1/calls`: breaks every caller and the conformance suite.
- D: Connect/gRPC: new toolchain, no plain HTTP for Workers and curl.

## Choice

Callers (portal and phone Workers, CLI, desk) keep the official Restate client. `Idempotency-Key` header dedupes. Old `/restate/` paths stay for the client.

## When to switch

The conformance suite stops passing on the Restate client: move to C.
