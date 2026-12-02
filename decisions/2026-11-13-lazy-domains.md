---
title: "esbuild code splitting: a Lambda turn loads only its domain"
status: current
date: 2026-11-13
area: Runtime
replaces: []
replaced_by: []
covers: [apps/worker/src/lambda.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

Module load was ~2.8 s of each Lambda cold start (one 29.5 MB bundle).

## Options

- B1: lazy domains by code splitting (picked).
- B2: minify: slower, V8 compiles eagerly.
- B3: more memory: twice the GB-seconds.
- B4: provisioned concurrency: costs money.

## Choice

The box sends `{rt, domain}`; Lambda loads that domain on first use and keeps it. A miss loads every domain. Init 2.9-4.1 s → 2.6-3.0 s. Node compile cache (C1) not built.

## When to switch

Portal writes on Lambda show a slow p90: build the compile cache.
