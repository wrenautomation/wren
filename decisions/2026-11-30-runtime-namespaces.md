---
title: "Namespaces: `rt.services` maps each service to a door grant"
status: current
date: 2026-11-30
area: Runtime
replaces: []
replaced_by: []
covers: [packages/runtime/src/pg/namespaces.ts, deploy/scripts/box-front-door.sh]
verified: 7afacfa8b
sources: [designs/2026-11-30-shared-job-runtime.md]
---
## Problem

careers runs on wren's runtime but must stay apart in code, data and credentials.

## Options

- A: name prefix + door grant: a misnamed service leaks.
- B: `namespace` column on each table: every writer stamps it.
- C: `rt.services` (service PK, namespace), set by the operator (picked).
- D: a schema per namespace: one claim and relay per schema.

## Choice

One runtime, not two queues. The door checks the token's grant against `rt.services`; a service with no row is refused (fail closed). Names stay global. careers owns its own schema and login. Runtime in its own repo and database: not now, wren writes business rows and queues runs in one transaction.

## When to switch

A third namespace: revisit the runtime's own repo.
