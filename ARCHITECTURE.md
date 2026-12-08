# wren architecture

The system and prod: campaigns, channels and client products, on one TypeScript monorepo and its own durable runtime.

- **Runtime:** `@wren/runtime`, tables `rt.*` in Postgres; the box worker (dispatcher, door) on EC2; turns on Lambda.
- **Edges:** Cloudflare Workers (portal, phone, sign-in, LLM gateway); the door `api.wrenautomation.com` behind Caddy.
- **Hosts beside it:** the autobrowse desk and the host agent on the Mac pull work over the door; probers and SearXNG on two VPSs.

Each card in `decisions/` is one hard-to-change choice (an ADR). This page is the Q&A index; each answer links the current card. Hosts and runbooks: `docs/operations.md`.

<!-- sets: architecture-record-questions architecture-record-realtime-ui -->

## Runtime

- **AQ-1 Topology** Modular monolith [monolith](decisions/2026-09-17-modular-monolith.md) in three homes: Lambda for turns; the EC2 box for Postgres, worker, door (API gateway); Cloudflare for the edge [homes](decisions/2026-10-11-three-homes.md). Chromium in a render Lambda [render](decisions/2026-11-09-render-lambda.md); one Mac host agent [host agent](decisions/2026-11-30-host-agent.md).
- **AQ-2 Ownership and dependencies** Owns campaigns, channels, client data and the job runtime. Uses autobrowse's desk and npm pieces [pieces](decisions/2026-10-20-autobrowse-pieces.md), engine packages pinned exact, Wren's vault keys [mirror](decisions/2026-10-19-vault-key-mirror.md) and credvault's key gate [egress](decisions/2026-11-08-egress-allowlist.md).
- **AQ-3 Invariants** Database per client [tenancy](decisions/2026-09-29-database-per-client.md). Client keys never journaled [keys](decisions/2026-10-07-vendor-key-resolver.md). At-least-once, deduped by key [at least once](decisions/2026-11-04-at-least-once.md). Webhook wake plus reconciliation poll [push](decisions/2026-10-11-push-wakes-poll-nets.md). Agent shells: no secrets, egress allowlist [egress](decisions/2026-11-08-egress-allowlist.md). Labels never change approvals [decide](decisions/2026-10-16-decide-seam.md).
- **AQ-4 Durable execution** Own runtime: a Postgres journal replayed per turn, Restate's SDK shape [runtime](decisions/2026-11-09-own-runtime.md). The box loads and finishes each Lambda turn [remote turn](decisions/2026-11-09-box-loads-turn.md); a turn loads only its domain [lazy](decisions/2026-11-13-lazy-domains.md). PgBouncer pools connections [homes](decisions/2026-10-11-three-homes.md).
- **AQ-5 Queues and claims** Competing consumers on `rt.invocations` in Postgres [queue](decisions/2026-11-27-orchestrator-on-rt.md). Lanes: box 6, portal reads 8 [reads](decisions/2026-11-13-portal-reads-on-box.md), Lambda 5 with a bulkhead lane for waited rows [priority](decisions/2026-11-09-caller-waits-first.md). A send may carry `?priority=` and claim takes due rows highest first [lanes](how-it-works/dispatcher-lanes.md). Macs pull granted services [pull](decisions/2026-11-09-desk-pulls-from-door.md), [namespaces](decisions/2026-11-30-runtime-namespaces.md). The Mac host agent admits by semaphores and gates; the hub sets its pause and memory cap [controls](decisions/2026-12-03-host-controls.md); the load limit moves on load crossings [auto load](decisions/2026-12-04-auto-load.md). Runs a person must steer wait in a partition no host pool claims [headed](decisions/2026-12-03-headed-partition.md). Row triggers wake loops [wakes](decisions/2026-11-01-row-trigger-wakes.md).
- **AQ-6 Ordering and mutual exclusion** Handler kind (service, exclusive, shared, workflow) sets the lock: one exclusive run per object key [runtime](decisions/2026-11-09-own-runtime.md). Scheduler: one pass at a time, a `pg_try_advisory_xact_lock` mutex [queue](decisions/2026-11-27-orchestrator-on-rt.md).
- **AQ-7 Leases and dead-worker recovery** Lease of 60 s per claim, renewed every 20 s; the attempt number fences writes (`rt.fence`). A lapsed lease is reclaimed and replays [runtime](decisions/2026-11-09-own-runtime.md). Deploy handover by `rt.box_builds` [handover](decisions/2026-11-09-box-builds-handover.md). Stuck loops: `LoopRevive` [watchdog](decisions/2026-10-16-loop-watchdog.md).
- **AQ-8 Dead letters** Backoff 500 ms × 2, cap 60 s, 70 tries; then a paused dead-letter row for `wren dlq` [DLQ](decisions/2026-10-11-dead-letter-rows.md). One unknown failure N times parks the subject [subjects](decisions/2026-12-01-subject-dead-letters.md). CDC wakes filing [CDC](decisions/2026-11-28-cdc-outbox-fanout.md).
- **AQ-9 Idempotent retries** Journaled steps; `Idempotency-Key` on door calls [door](decisions/2026-11-09-door-call-shape.md). Outside sends are at least once, with the receiver's key where it takes one [at least once](decisions/2026-11-04-at-least-once.md).

## Data

- **AQ-10 Store of record** Postgres on the box: main plus a database per client [tenancy](decisions/2026-09-29-database-per-client.md). Rows for [templates](decisions/2026-10-07-templates-db-live.md), [drafts](decisions/2026-10-07-draft-events.md), [platform posts](decisions/2026-10-20-platform-objects.md), [journeys](decisions/2026-10-18-pipeline-journeys.md), [campaigns](decisions/2026-11-02-campaigns-on-map.md) and [folders](decisions/2026-11-08-folder-tree.md). History in DuckLake on S3, nightly [lake](decisions/2026-10-11-ducklake-history.md).
- **AQ-11 Tenant isolation** Database per client; each login opens only its own [tenancy](decisions/2026-09-29-database-per-client.md). Audit log on every write except sealed values [audit](decisions/2026-09-30-audit-log-seals.md). Isolation level per transaction [isolation](decisions/2026-10-04-isolation-by-job.md). Scoped grants inside a client [grants](decisions/2026-10-06-scoped-grants.md). careers: a runtime namespace [namespaces](decisions/2026-11-30-runtime-namespaces.md).
- **AQ-12 Format changes** Drizzle migrations, forward only, on main and every client database [tenancy](decisions/2026-09-29-database-per-client.md); each package owns its schema [monolith](decisions/2026-09-17-modular-monolith.md). Custom fields need no migration [fields](decisions/2026-10-09-custom-fields.md). `rt` has its own versions [runtime](decisions/2026-11-09-own-runtime.md).
- **AQ-20 Partitioning** Work by object key (one exclusive run per key) and by lane [runtime](decisions/2026-11-09-own-runtime.md), [priority](decisions/2026-11-09-caller-waits-first.md). Data by client: one database each [tenancy](decisions/2026-09-29-database-per-client.md). History by date in DuckLake [lake](decisions/2026-10-11-ducklake-history.md).

## Outside

- **AQ-13 Outside services** Facade per platform: the API when a token exists, else a Playwright browser fallback [content](decisions/2026-09-21-content-port.md). Claude direct [LLM](decisions/2026-10-27-claude-direct.md). Webhook wake plus reconciliation poll [push](decisions/2026-10-11-push-wakes-poll-nets.md), [social](decisions/2026-10-12-social-push-door.md), [inbound (planned)](decisions/2026-12-02-inbound-events.md). More: [pieces](decisions/2026-10-20-autobrowse-pieces.md), [fetch ladder](decisions/2026-10-18-fetch-ladder.md), [mail](decisions/2026-10-04-routed-mail-transport.md), [mail access](decisions/2026-10-07-mail-trusted-app.md), [Wise](decisions/2026-10-15-wise-billing.md), [e-sign](decisions/2026-10-21-documenso-esign.md), [newsletter](decisions/2026-10-21-listmonk-postback.md), [calendar](decisions/2026-10-06-own-calendar.md), [webhooks](decisions/2026-10-07-webhooks-out.md), [probe](decisions/2026-11-30-username-probe.md).
- **AQ-14 Caps** Daily caps: code defaults, `limits` rows override [limits](decisions/2026-10-26-limits-in-postgres.md). Mac host budget: Chromes, `claude` runs, free memory [host agent](decisions/2026-11-30-host-agent.md).
- **AQ-15 Secrets** One SSM SecureString read at cold start (`docs/operations.md`). Client keys sealed in `client_secrets`, opened only by the worker [key store](decisions/2026-10-07-sealed-key-store.md). Vault keys mirrored without secrets [mirror](decisions/2026-10-19-vault-key-mirror.md); one-time login links [links](decisions/2026-10-06-credential-links.md).
- **AQ-16 Human approval** Approval gate at the act: a risky act waits for a yes in the portal [gate](decisions/2026-11-11-gate-at-the-act.md); agent writes undo per line [change log](decisions/2026-11-11-agent-change-log.md). Also held: [browser publishes](decisions/2026-09-21-content-port.md), [replies](decisions/2026-10-12-social-push-door.md), [admin-only scopes](decisions/2026-10-06-scoped-grants.md), [webhook publishes](decisions/2026-10-07-webhooks-out.md), [Wise credits](decisions/2026-10-15-wise-billing.md), [decide](decisions/2026-10-16-decide-seam.md).

## Run and change

- **AQ-17 Release** `push.sh` serializes pushes [push](decisions/2026-10-17-one-push-path.md). Gated deploy: gates, migrations, box slot, Lambda version, Workers last [deploy](decisions/2026-10-22-gated-deploy.md). Rollback: a new push; migrations never reverse; a failed box build hands back [slots](decisions/2026-11-09-box-builds-handover.md). Also: [self-hosted runners](decisions/2026-11-10-work-box-runners.md), [Renovate on own pins](decisions/2026-11-30-renovate-own-pins.md).
- **AQ-18 Settings** Prod env in SSM, read at cold start; a change needs a deploy (`docs/operations.md`). Caps: `limits` rows beat code defaults [limits](decisions/2026-10-26-limits-in-postgres.md). Flags: ordered rules, first match wins, `killed` beats all [flags](decisions/2026-10-06-own-feature-flags.md).
- **AQ-19 Observability** `wren jobs list|trace` over `rt.events` and the journal [queue](decisions/2026-11-27-orchestrator-on-rt.md); a live feed through NATS [CDC](decisions/2026-11-28-cdc-outbox-fanout.md). Front door health and slot failover [door](decisions/2026-11-09-caddy-front-door.md).
- **R-8 Test gates** Lint, guards, schema, unit (all but UI) and integration hold the deploy; UI tests report [gates](decisions/2026-11-16-tests-rearmed.md). Turbo remote cache and a template database skip repeated work [cache](decisions/2026-10-17-turbo-cache-and-template-db.md).
- **R-9 Load** k6 thresholds on a throwaway prod-shaped stack, one verdict per run [k6](decisions/2026-10-11-k6-throwaway-stack.md).
- **R-10 Dev loop** The portal Worker in Vite on prod reads; writes fail closed [dev](decisions/2026-10-21-dev-on-prod-data.md).
- **R-11 Code boundaries** Four package layers, imports point down only, kept by a lint guard [layers](decisions/2026-10-24-layer-guard.md).

## Portal live updates

Two streams: topic hints to open tabs, and the agent chat between a tab and the `claude` CLI.

- **RQ-1 Source and format** Table triggers `pg_notify('wren_live')` after commit; the box LISTENs and posts topic slugs, never data [live topics](decisions/2026-11-08-live-topics.md). Chat: the CLI's stream-json frames, unmodified [relay](decisions/2026-11-04-claude-relay.md).
- **RQ-2 Transport** HMAC-signed webhook into a `LiveRoom` Durable Object; tabs hold a WebSocket to it [live topics](decisions/2026-11-08-live-topics.md). Chat: the tab's SDK `query()` connects to a local WebSocket relay [relay](decisions/2026-11-04-claude-relay.md).
- **RQ-3 Viewer** The portal, a React page on a Cloudflare Worker; `useCall({live})` refetches on a hint [live topics](decisions/2026-11-08-live-topics.md). Chat: assistant-ui thread in a docked shell panel [thread](decisions/2026-11-04-assistant-ui-thread.md), [panel](decisions/2026-11-04-docked-agent-panel.md).
- **RQ-4 Idle cost** Hibernating WebSockets: an idle tab costs nothing; no timers [live topics](decisions/2026-11-08-live-topics.md). The relay runs one `claude` child only while a chat is open [relay](decisions/2026-11-04-claude-relay.md).
- **RQ-5 Lag** Under 1 s. A hint carries no payload, so nothing queues; duplicates are harmless; a missed hint costs only delay [live topics](decisions/2026-11-08-live-topics.md).
- **RQ-6 Input back** Chat turns and permission answers go up the relay; the page cannot widen its setup [relay](decisions/2026-11-04-claude-relay.md). Approvals only from the portal [gate](decisions/2026-11-11-gate-at-the-act.md). Agent writes carry chat and turn ids [change log](decisions/2026-11-11-agent-change-log.md).
- **RQ-7 Who may connect** Topics: same origin, sign-in token in `Sec-WebSocket-Protocol`, never the demo [live topics](decisions/2026-11-08-live-topics.md). Relay: 127.0.0.1, Origin allow list, sign-in token checked by `can(run)` on every app the setup names [relay](decisions/2026-11-04-claude-relay.md), [anton](decisions/2026-11-30-one-agent-setup.md).
- **RQ-8 Viewer crash** Topics: a tab refetches on reconnect and on focus [live topics](decisions/2026-11-08-live-topics.md). Chat: the session is stored; reopening resumes it with history [relay](decisions/2026-11-04-claude-relay.md).
- **RQ-9 Attention** N/A: hints refresh data in place; a marked batch holds new data behind a Show bar instead of swapping it [live topics](decisions/2026-11-08-live-topics.md).

## UI

- **R-1 Component kit** shadcn/ui on Base UI with Tailwind v4, one shared part per job in `@wren/ui` [kit](decisions/2026-10-03-shadcn-on-base-ui.md). TanStack Router and Table, React Hook Form [libs](decisions/2026-10-16-tanstack-and-rhf.md).
- **R-2 Lists and records** Declarative records: `defineRecord` plus a SQL view; `serveRecords` builds every list, detail and export query [records](decisions/2026-10-03-declarative-records.md).
- **R-3 Design source of truth** The design artifacts; the gate compares computed styles with the artifact's [artifact](decisions/2026-10-21-artifact-spec.md). Raycast light is the base look; glass is Wren's own layer [look](decisions/2026-11-28-raycast-light-base.md).
- **R-4 Navigation** Places by object; products are grants over them [places](decisions/2026-11-04-lean-places.md). Wren's workspace: top-bar pills plus More [pills](decisions/2026-11-26-top-nav-pills.md), drafted as Storybook stories first [drafts](decisions/2026-11-26-redesign-drafts.md).
- **R-5 UI tests** Storybook stories run as Vitest browser tests: render, `play`, axe; no pixel compare [stories](decisions/2026-10-17-stories-as-tests.md).
- **R-6 Request budget** Static assets skip the Worker; one pulse a minute, only while the tab is visible [budget](decisions/2026-10-14-portal-request-budget.md). Speed: p50/p90/p99 per route from real calls [speed](decisions/2026-11-13-speed-from-traffic.md).
- **R-7 Explorer** One home path per item plus typed edges [paths](decisions/2026-11-12-home-paths-and-edges.md); an adapter per root runs where its data lives [adapters](decisions/2026-11-12-adapter-where-data-lives.md); Orrery lifts edges to open boxes [lift](decisions/2026-11-12-lift-in-orrery.md).

## Product

- **R-12 Portal writes** One write path: a request id per press, kept in session storage, is the runtime's idempotency key [writes](decisions/2026-10-15-one-write-path.md).
- **R-13 Impersonation** View as any client, person or role; Look reads only, Act logs the operator as actor [view as](decisions/2026-10-14-view-as.md).
- **R-14 Client hosts** Cloudflare for SaaS certs; sign-in moves to the client host by one-time code [domains](decisions/2026-10-06-custom-domains.md).
- **R-15 Platform reviews** Catalog in code; state and an append-only event log in Postgres [reviews](decisions/2026-10-23-access-reviews.md).
- **R-16 Social reads** One listing per platform per pass [budget](decisions/2026-10-15-fetch-budget.md); the site is the truth, and a reconcile backfills what wren lacks [drift](decisions/2026-10-22-drift-reconcile.md).
- **R-17 Social acts** Failed acts park per post, a per-pass breaker holds the act [parking](decisions/2026-10-29-act-parking.md). Post age fades on a per-platform half-life [age](decisions/2026-10-27-soft-cutoff-and-desk-gate.md).
- **R-18 Marketing code** Starling: one folder of packages, inbound and outbound on a shared channel base [starling](decisions/2026-11-02-starling.md).
- **R-19 Loops** Subject-act names; each loop is run, stopped or deleted by decision [loops](decisions/2026-11-04-loops.md).
- **R-20 Mac admission** A CPU load gate with hysteresis before the memory probe [admission](decisions/2026-12-02-queue-feed.md).
- **R-21 Maps and graphs** One ELK placer and one fold tree [metro](decisions/2026-10-23-metro-fold-tree.md); sigma.js for large webs [web](decisions/2026-11-05-research-web.md); artifacts load the app's renderer [engine](decisions/2026-10-23-artifact-engine.md).
- **R-22 Canon on prod** A push webhook drives a diff sync into the Postgres index [index](decisions/2026-11-12-canon-references.md); files in S3 by record id or content hash [files](https://github.com/wrenautomation/engine/blob/main/decisions/2026-11-12-canon-files-by-hash.md).
- **R-23 Video** `video_projects` is the spine; variants live in Vireo [studio](decisions/2026-11-13-studio-suite.md). Own frame runtime, HyperFrames for export [render](decisions/2026-11-10-video-editor-pick.md).
- **R-24 Creators** Tracked creators and daily counts in wren Postgres [creators](decisions/2026-11-12-eden-method.md).
- **R-25 Voice** Own call loop behind one interface; vendors are adapters [voice](decisions/2026-10-06-voice-agent.md).

## How it works

The mechanisms the cards name, explained step by step.

<!-- notes: made by record.mjs --write; do not edit -->

- [Admission control: the host agent's semaphores, load checks and pause over a pull queue](how-it-works/admission-control.md): The Mac's host agent claims a run only when it fits counting semaphores (Chromes, `claude` runs, queue MB) and passes three checks in order: William's pause, CPU load, the memory floor. Pull is the backpressure: no room, no claim.
- [Dispatcher lanes: box, read and Lambda lanes in one worker, Macs pull over the door](how-it-works/dispatcher-lanes.md): One box worker runs three claim loops (box lane 6, read lane 8, Lambda lane 5); Macs claim their services over the door. The Lambda lane keeps 2 of its 5 slots for rows a caller waits on.
- [Durable turns: journal replay per turn, side effects only inside ctx.run](how-it-works/durable-turns.md): A handler runs in turns. Each turn replays the stored journal through the handler, runs only the new steps, and ends with one outcome: done, failed, suspended or paused.
- [Leases and fencing: SKIP LOCKED claims, 60 s lease, renewal every 20 s, attempt as fence](how-it-works/leases-and-fencing.md): A worker claims due rows with `FOR UPDATE SKIP LOCKED`, holds each for a 60 s lease, renews it every 20 s, and every write checks the attempt number, so a worker that lost its lease cannot write.
- [Retries and dead letters: exponential backoff, 70 tries, then a paused row and a DLQ entry](how-it-works/retries-and-dead-letters.md): A failed turn retries at 500 ms × 2 up to 60 s, 70 tries, then pauses; `DeadLetterFile` files each paused run as a DLQ row. Opt-in strikes park a subject that fails the same way N runs in a row.

<!-- /notes -->

## Timeline

<!-- timeline: made by record.mjs --write; do not edit -->

Every choice as problem → card: [TIMELINE.md](TIMELINE.md).

### Outside

- 2026-10-06 [Cloudflare Worker + Durable Object: one LLM gateway over free keys](decisions/2026-10-06-free-key-gateway.md) → 2026-10-27 [AI SDK: prod calls Claude direct; the gateway keeps free models](decisions/2026-10-27-claude-direct.md) (current)

### Run

- 2026-10-27 [Deploy gate: integration shards must pass before deploy](decisions/2026-10-27-integration-holds-deploy.md) → 2026-10-27 [Deploy gate: only lint, guards and schema; tests report](decisions/2026-10-27-tests-report-only.md) → 2026-11-16 [Deploy gate: trimmed tests rearmed, one layer at a time](decisions/2026-11-16-tests-rearmed.md) (current)

### Runtime

- 2026-09-17 [Restate Cloud: durable handlers, journaled steps, Virtual Objects per key](decisions/2026-09-17-restate-cloud.md) → 2026-10-05 [Self-hosted Restate: one node on the Postgres box behind Caddy](decisions/2026-10-05-restate-self-host.md) → 2026-11-09 [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](decisions/2026-11-09-own-runtime.md) (current)
- 2026-10-11 [No broker: the Restate journal is the log, the spine the bus](decisions/2026-10-11-no-broker.md) → 2026-11-28 [Transactional outbox + CDC: `rt.events` streams to NATS JetStream](decisions/2026-11-28-cdc-outbox-fanout.md) (current)
- 2026-10-16 [Send ledger: an unsure send is parked, never sent twice](decisions/2026-10-16-maybe-sent.md) → 2026-11-04 [At-least-once delivery: an unsure send retries once, receiver keys dedupe](decisions/2026-11-04-at-least-once.md) (current)

### Trust

- 2026-10-05 [RBAC: three fixed roles per side, one `can()` check per route](decisions/2026-10-05-fixed-roles.md) → 2026-10-06 [Scoped grants: roles are grant bundles over client, app, channel, record](decisions/2026-10-06-scoped-grants.md) (current)

### UI

- 2026-10-17 [Ladle: a lightweight story workbench for `@wren/ui`](decisions/2026-10-17-ladle-stories.md) → 2026-10-17 [Storybook + Vitest browser: every story is a render, play, axe test](decisions/2026-10-17-stories-as-tests.md) (current)
- 2026-11-04 [Setup records: one agent setup per product, gated by app grants](decisions/2026-11-04-setup-per-product.md) → 2026-11-30 [One `anton` setup: skills route implicitly; the setup needs every app grant](decisions/2026-11-30-one-agent-setup.md) (current)
- 2026-11-26 [Theme tokens: Raycast light as an opt-in look for Wren's workspace](decisions/2026-11-26-raycast-showcase-look.md) → 2026-11-28 [Theme tokens: Raycast light is the base; glass is Wren's layer](decisions/2026-11-28-raycast-light-base.md) (current)

<!-- /timeline -->
