# wren architecture

The system and prod: campaigns, channels and client products, on one TypeScript monorepo and its own durable runtime.

- **Runtime:** `@wren/runtime`, tables `rt.*` in Postgres; the box worker (dispatcher, door) on EC2; turns on Lambda.
- **Edges:** Cloudflare Workers (portal, phone, sign-in, LLM gateway); the door `api.wrenautomation.com` behind Caddy.
- **Hosts beside it:** the autobrowse desk and the host agent on the Mac pull work over the door; probers and SearXNG on two VPSs.

Each card in `decisions/` is one hard-to-change choice (an ADR). This page is the Q&A index; each answer links the current card. Hosts and runbooks: `docs/operations.md`.

<!-- sets: architecture-record-questions architecture-record-realtime-ui -->

## Runtime

- **AQ-1 Topology** Lambda `wren-prod-worker` for turns, the EC2 box for Postgres, the box worker and the door, Cloudflare for the edge [homes](decisions/2026-10-11-three-homes.md). Chromium in a render Lambda [render](decisions/2026-11-09-render-lambda.md). Mac jobs run under one host agent [host agent](decisions/2026-11-30-host-agent.md). One monorepo, one deploy [monolith](decisions/2026-09-17-modular-monolith.md).
- **AQ-2 Ownership and dependencies** GAP: batch pending.
- **AQ-3 Invariants** GAP: batch pending.
- **AQ-4 Durable execution** Own runtime: a Postgres journal replayed per turn, Restate's SDK shape [runtime](decisions/2026-11-09-own-runtime.md). The box loads and finishes each Lambda turn [remote turn](decisions/2026-11-09-box-loads-turn.md); a turn loads only its domain [lazy](decisions/2026-11-13-lazy-domains.md).
- **AQ-5 Queues and claims** `rt.invocations` is the one queue; lanes by service and route: box, Lambda, read, pull [queue](decisions/2026-11-27-orchestrator-on-rt.md), [reads](decisions/2026-11-13-portal-reads-on-box.md). Waited rows first on Lambda [priority](decisions/2026-11-09-caller-waits-first.md). Mac workers pull over the door [pull](decisions/2026-11-09-desk-pulls-from-door.md); a namespace's grant limits what a token claims [namespaces](decisions/2026-11-30-runtime-namespaces.md). Loops wake on row triggers [wakes](decisions/2026-11-01-row-trigger-wakes.md).
- **AQ-6 Ordering and mutual exclusion** One exclusive run per object key; shared handlers skip the lock [runtime](decisions/2026-11-09-own-runtime.md). The scheduler runs under an advisory transaction lock [queue](decisions/2026-11-27-orchestrator-on-rt.md).
- **AQ-7 Leases and dead-worker recovery** A claim holds a lease; each write is fenced by `rt.fence`; a lapsed lease is claimed again and replays [runtime](decisions/2026-11-09-own-runtime.md). A new deploy's slot takes new rows by `rt.box_builds` [handover](decisions/2026-11-09-box-builds-handover.md). Stuck loops: bounded waits and `LoopRevive` [watchdog](decisions/2026-10-16-loop-watchdog.md).
- **AQ-8 Dead letters** A run out of retries pauses and is filed as a `dead_letters` row; `wren dlq` acts on it [DLQ](decisions/2026-10-11-dead-letter-rows.md). The same unknown failure N times on one subject parks the subject [subjects](decisions/2026-12-01-subject-dead-letters.md). Filing is woken by the event feed [CDC](decisions/2026-11-28-cdc-outbox-fanout.md).
- **AQ-9 Idempotent retries** Journaled steps; `Idempotency-Key` on door calls [door](decisions/2026-11-09-door-call-shape.md). Outside sends are at least once, with the receiver's key where it takes one [at least once](decisions/2026-11-04-at-least-once.md).

## Data

- **AQ-10 Store of record** Postgres on the box: main for Wren, one database per client [tenancy](decisions/2026-09-29-database-per-client.md). Templates live as rows; files are defaults [templates](decisions/2026-10-07-templates-db-live.md). Drafts and decisions kept whole [training](decisions/2026-10-07-draft-events.md). One row per platform post [objects](decisions/2026-10-20-platform-objects.md). Funnels and journeys as append-only versions [pipeline](decisions/2026-10-18-pipeline-journeys.md); campaigns on the map [campaigns](decisions/2026-11-02-campaigns-on-map.md). Folders [folders](decisions/2026-11-08-folder-tree.md). History in DuckLake on S3, nightly [lake](decisions/2026-10-11-ducklake-history.md).
- **AQ-11 Tenant isolation** A database and a login per client; the login opens only its own database [tenancy](decisions/2026-09-29-database-per-client.md). Every write is in the audit log [audit](decisions/2026-09-30-audit-log-seals.md). Isolation level per transaction by its job [isolation](decisions/2026-10-04-isolation-by-job.md). careers is a runtime namespace [namespaces](decisions/2026-11-30-runtime-namespaces.md).
- **AQ-12 Format changes** Drizzle migrations in `packages/db/drizzle`, run on main and on every client database [tenancy](decisions/2026-09-29-database-per-client.md); each package owns its schema [monolith](decisions/2026-09-17-modular-monolith.md). Custom fields need no migration [fields](decisions/2026-10-09-custom-fields.md). The runtime's `rt` schema has its own versions [runtime](decisions/2026-11-09-own-runtime.md).

## Outside

- **AQ-13 Outside services** GAP: batch pending.
- **AQ-14 Caps** Daily caps: code defaults, `limits` rows override [limits](decisions/2026-10-26-limits-in-postgres.md). Mac host budget: Chromes, `claude` runs, free memory [host agent](decisions/2026-11-30-host-agent.md).
- **AQ-15 Secrets** Prod env in one SSM SecureString read at cold start (`docs/operations.md`). A client's keys sealed in `client_secrets`; only the worker opens them [key store](decisions/2026-10-07-sealed-key-store.md).
- **AQ-16 Human approval** GAP: batch pending.

## Run and change

- **AQ-17 Release** GAP: batch pending. CI runs on self-hosted runners [runners](decisions/2026-11-10-work-box-runners.md).
- **AQ-18 Settings** GAP: batch pending.
- **AQ-19 Observability** `wren jobs list|trace` over `rt.events` and the journal [queue](decisions/2026-11-27-orchestrator-on-rt.md); a live feed through NATS [CDC](decisions/2026-11-28-cdc-outbox-fanout.md). Front door health and slot failover [door](decisions/2026-11-09-caddy-front-door.md).

## Portal live updates

- **RQ-1 Source and format** GAP: batch pending.
- **RQ-2 Transport** GAP: batch pending.
- **RQ-3 Viewer** GAP: batch pending.
- **RQ-4 Idle cost** GAP: batch pending.
- **RQ-5 Lag** GAP: batch pending.
- **RQ-6 Input back** GAP: batch pending.
- **RQ-7 Who may connect** GAP: batch pending.
- **RQ-8 Viewer crash** GAP: batch pending.
- **RQ-9 Attention** GAP: batch pending.

## Timeline

<!-- timeline: made by record.mjs --write; do not edit -->

### Runtime

- 2026-09-17 [Restate Cloud: durable handlers, journaled steps, Virtual Objects per key](decisions/2026-09-17-restate-cloud.md) → 2026-10-05 [Self-hosted Restate: one node on the Postgres box behind Caddy](decisions/2026-10-05-restate-self-host.md) → 2026-11-09 [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](decisions/2026-11-09-own-runtime.md) (current)
- 2026-10-11 [No broker: the Restate journal is the log, the spine the bus](decisions/2026-10-11-no-broker.md) → 2026-11-28 [Transactional outbox + CDC: `rt.events` streams to NATS JetStream](decisions/2026-11-28-cdc-outbox-fanout.md) (current)
- 2026-10-16 [Send ledger: an unsure send is parked, never sent twice](decisions/2026-10-16-maybe-sent.md) → 2026-11-04 [At-least-once delivery: an unsure send retries once, receiver keys dedupe](decisions/2026-11-04-at-least-once.md) (current)

<!-- /timeline -->
