# wren architecture

The system and prod: campaigns, channels and client products, on one TypeScript monorepo and its own durable runtime.

- **Runtime:** `@wren/runtime`, tables `rt.*` in Postgres; the box worker (dispatcher, door) on EC2; turns on Lambda.
- **Edges:** Cloudflare Workers (portal, phone, sign-in, LLM gateway); the door `api.wrenautomation.com` behind Caddy.
- **Hosts beside it:** the autobrowse desk and the host agent on the Mac pull work over the door; probers and SearXNG on two VPSs.

Each card in `decisions/` is one hard-to-change choice (an ADR). This page is the Q&A index; each answer links the current card. Hosts and runbooks: `docs/operations.md`.

<!-- sets: architecture-record-questions architecture-record-realtime-ui -->

## Runtime

- **AQ-1 Topology** Lambda `wren-prod-worker` for turns, the EC2 box for Postgres, the box worker and the door, Cloudflare for the edge [homes](decisions/2026-10-11-three-homes.md). Chromium in a render Lambda [render](decisions/2026-11-09-render-lambda.md). Mac jobs run under one host agent [host agent](decisions/2026-11-30-host-agent.md). One monorepo, one deploy [monolith](decisions/2026-09-17-modular-monolith.md).
- **AQ-2 Ownership and dependencies** Owns campaigns, channels, client data and the job runtime. Calls autobrowse's desk for browsers and Wren's vault keys; imports its non-browser vendor code from npm [pieces](decisions/2026-10-20-autobrowse-pieces.md), [mirror](decisions/2026-10-19-vault-key-mirror.md). Models and reads from engine's `@wrenautomation/*`, pinned exact. Key stand-ins from credvault's gate [egress](decisions/2026-11-08-egress-allowlist.md).
- **AQ-3 Invariants** One client's data never reaches another [tenancy](decisions/2026-09-29-database-per-client.md). A client's key is never journaled, never sent to the desk, never swapped for Wren's [keys](decisions/2026-10-07-vendor-key-resolver.md). A send with an unknown outcome is never resent blind [at least once](decisions/2026-11-04-at-least-once.md). A push is a hint; the platform read is the truth [push](decisions/2026-10-11-push-wakes-poll-nets.md). Agent shells read no secret and reach only listed hosts [egress](decisions/2026-11-08-egress-allowlist.md). A machine label never changes what a person approved [decide](decisions/2026-10-16-decide-seam.md).
- **AQ-4 Durable execution** Own runtime: a Postgres journal replayed per turn, Restate's SDK shape [runtime](decisions/2026-11-09-own-runtime.md). The box loads and finishes each Lambda turn [remote turn](decisions/2026-11-09-box-loads-turn.md); a turn loads only its domain [lazy](decisions/2026-11-13-lazy-domains.md).
- **AQ-5 Queues and claims** `rt.invocations` is the one queue; lanes by service and route: box, Lambda, read, pull [queue](decisions/2026-11-27-orchestrator-on-rt.md), [reads](decisions/2026-11-13-portal-reads-on-box.md). Waited rows first on Lambda [priority](decisions/2026-11-09-caller-waits-first.md). Mac workers pull over the door [pull](decisions/2026-11-09-desk-pulls-from-door.md); a namespace's grant limits what a token claims [namespaces](decisions/2026-11-30-runtime-namespaces.md). Loops wake on row triggers [wakes](decisions/2026-11-01-row-trigger-wakes.md).
- **AQ-6 Ordering and mutual exclusion** One exclusive run per object key; shared handlers skip the lock [runtime](decisions/2026-11-09-own-runtime.md). The scheduler runs under an advisory transaction lock [queue](decisions/2026-11-27-orchestrator-on-rt.md).
- **AQ-7 Leases and dead-worker recovery** A claim holds a lease; each write is fenced by `rt.fence`; a lapsed lease is claimed again and replays [runtime](decisions/2026-11-09-own-runtime.md). A new deploy's slot takes new rows by `rt.box_builds` [handover](decisions/2026-11-09-box-builds-handover.md). Stuck loops: bounded waits and `LoopRevive` [watchdog](decisions/2026-10-16-loop-watchdog.md).
- **AQ-8 Dead letters** A run out of retries pauses and is filed as a `dead_letters` row; `wren dlq` acts on it [DLQ](decisions/2026-10-11-dead-letter-rows.md). The same unknown failure N times on one subject parks the subject [subjects](decisions/2026-12-01-subject-dead-letters.md). Filing is woken by the event feed [CDC](decisions/2026-11-28-cdc-outbox-fanout.md).
- **AQ-9 Idempotent retries** Journaled steps; `Idempotency-Key` on door calls [door](decisions/2026-11-09-door-call-shape.md). Outside sends are at least once, with the receiver's key where it takes one [at least once](decisions/2026-11-04-at-least-once.md).

## Data

- **AQ-10 Store of record** Postgres on the box: main for Wren, one database per client [tenancy](decisions/2026-09-29-database-per-client.md). Templates live as rows; files are defaults [templates](decisions/2026-10-07-templates-db-live.md). Drafts and decisions kept whole [training](decisions/2026-10-07-draft-events.md). One row per platform post [objects](decisions/2026-10-20-platform-objects.md). Funnels and journeys as append-only versions [pipeline](decisions/2026-10-18-pipeline-journeys.md); campaigns on the map [campaigns](decisions/2026-11-02-campaigns-on-map.md). Folders [folders](decisions/2026-11-08-folder-tree.md). History in DuckLake on S3, nightly [lake](decisions/2026-10-11-ducklake-history.md).
- **AQ-11 Tenant isolation** A database and a login per client; the login opens only its own database [tenancy](decisions/2026-09-29-database-per-client.md). Every write is in the audit log [audit](decisions/2026-09-30-audit-log-seals.md). Isolation level per transaction by its job [isolation](decisions/2026-10-04-isolation-by-job.md). careers is a runtime namespace [namespaces](decisions/2026-11-30-runtime-namespaces.md). Inside a client, scoped grants by app, channel and record [grants](decisions/2026-10-06-scoped-grants.md).
- **AQ-12 Format changes** Drizzle migrations in `packages/db/drizzle`, run on main and on every client database [tenancy](decisions/2026-09-29-database-per-client.md); each package owns its schema [monolith](decisions/2026-09-17-modular-monolith.md). Custom fields need no migration [fields](decisions/2026-10-09-custom-fields.md). The runtime's `rt` schema has its own versions [runtime](decisions/2026-11-09-own-runtime.md).

## Outside

- **AQ-13 Outside services** Facade per platform: the API when a token is kept, a Playwright flow when not [content](decisions/2026-09-21-content-port.md). Non-browser vendor code from autobrowse pieces [pieces](decisions/2026-10-20-autobrowse-pieces.md). Claude direct for prod LLM calls; free models through the Worker gateway [LLM](decisions/2026-10-27-claude-direct.md). Blocked pages climb a fetch ladder in batch [ladder](decisions/2026-10-18-fetch-ladder.md). Pushes wake loops, slow polls are the net [push](decisions/2026-10-11-push-wakes-poll-nets.md), [social](decisions/2026-10-12-social-push-door.md); planned: each push a row first [inbound](decisions/2026-12-02-inbound-events.md). Mail by Gmail API or SMTP/IMAP per sender [mail](decisions/2026-10-04-routed-mail-transport.md). A client's mailbox through an admin-trusted app, polled [mail access](decisions/2026-10-07-mail-trusted-app.md). Wise polled read-only [Wise](decisions/2026-10-15-wise-billing.md). Self-hosted Documenso and Listmonk [e-sign](decisions/2026-10-21-documenso-esign.md), [newsletter](decisions/2026-10-21-listmonk-postback.md); own booking [calendar](decisions/2026-10-06-own-calendar.md). Client webhooks signed and retried [webhooks](decisions/2026-10-07-webhooks-out.md). Username probe on the box, residential per site [probe](decisions/2026-11-30-username-probe.md).
- **AQ-14 Caps** Daily caps: code defaults, `limits` rows override [limits](decisions/2026-10-26-limits-in-postgres.md). Mac host budget: Chromes, `claude` runs, free memory [host agent](decisions/2026-11-30-host-agent.md).
- **AQ-15 Secrets** Prod env in one SSM SecureString read at cold start (`docs/operations.md`). A client's keys sealed in `client_secrets`; only the worker opens them [key store](decisions/2026-10-07-sealed-key-store.md). Wren's vault keys mirrored with no secret [mirror](decisions/2026-10-19-vault-key-mirror.md). One-time links share a login [links](decisions/2026-10-06-credential-links.md).
- **AQ-16 Human approval** A browser publish is `irreversible`: autobrowse's gate holds it for a yes [content](decisions/2026-09-21-content-port.md). Replies wait in To approve, armed up to the last click [social](decisions/2026-10-12-social-push-door.md). `effect` and `money` stay with admins [grants](decisions/2026-10-06-scoped-grants.md). Publishing a workflow with Send webhook needs an admin and its id typed back [webhooks](decisions/2026-10-07-webhooks-out.md). An unmatched Wise credit waits for William [Wise](decisions/2026-10-15-wise-billing.md). A `decide` gate needs his yes [decide](decisions/2026-10-16-decide-seam.md).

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

### Outside

- 2026-10-06 [Cloudflare Worker + Durable Object: one LLM gateway over free keys](decisions/2026-10-06-free-key-gateway.md) → 2026-10-27 [AI SDK: prod calls Claude direct; the gateway keeps free models](decisions/2026-10-27-claude-direct.md) (current)

### Runtime

- 2026-09-17 [Restate Cloud: durable handlers, journaled steps, Virtual Objects per key](decisions/2026-09-17-restate-cloud.md) → 2026-10-05 [Self-hosted Restate: one node on the Postgres box behind Caddy](decisions/2026-10-05-restate-self-host.md) → 2026-11-09 [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](decisions/2026-11-09-own-runtime.md) (current)
- 2026-10-11 [No broker: the Restate journal is the log, the spine the bus](decisions/2026-10-11-no-broker.md) → 2026-11-28 [Transactional outbox + CDC: `rt.events` streams to NATS JetStream](decisions/2026-11-28-cdc-outbox-fanout.md) (current)
- 2026-10-16 [Send ledger: an unsure send is parked, never sent twice](decisions/2026-10-16-maybe-sent.md) → 2026-11-04 [At-least-once delivery: an unsure send retries once, receiver keys dedupe](decisions/2026-11-04-at-least-once.md) (current)

### Trust

- 2026-10-05 [RBAC: three fixed roles per side, one `can()` check per route](decisions/2026-10-05-fixed-roles.md) → 2026-10-06 [Scoped grants: roles are grant bundles over client, app, channel, record](decisions/2026-10-06-scoped-grants.md) (current)

<!-- /timeline -->
