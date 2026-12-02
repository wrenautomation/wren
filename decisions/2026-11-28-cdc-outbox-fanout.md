---
title: "Transactional outbox + CDC: `rt.events` streams to NATS JetStream"
status: current
date: 2026-11-28
area: Runtime
replaces: [2026-10-11-no-broker]
replaced_by: []
covers: [packages/runtime/src/pg/events.ts, packages/runtime/src/pg/relay.ts, deploy/scripts/box-nats.sh]
verified: 7afacfa8b
sources: [designs/2026-11-27-central-queue.md]
---
## Problem

Consumers (dead-letter wake, `wren jobs watch`, other repos) need a live feed of run changes with no dual write.

## Options

- Sequin: needs Redis and its own database, ~500 MB.
- Debezium Server: JVM, 300-500 MB heap.
- Trigger + `pg_notify`: lost with no listener; not CDC.
- Own Node reader on `pgoutput` inside the box worker (picked).

## Choice

Two triggers on `rt.invocations` write `rt.events` in the same transaction. The relay publishes each insert (msg id = seq) before acking its LSN: at least once. One reader holds the slot; a new box slot waits as standby. A lost slot backfills from the table. `max_slot_wal_keep_size=2GB`. NATS on loopback, stream 14 days or 1 GiB. The broker only signals; nothing claims from it.

## When to switch

An outside consumer needs ordered replay past 14 days: read `rt.events` directly.
