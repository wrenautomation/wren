# wren timeline

<!-- timeline: made by record.mjs --write; do not edit -->

Each choice as problem → card, oldest first, by area. Indented: a later card that replaces or extends the one above. The why and the options are in each card; the front page is [ARCHITECTURE.md](ARCHITECTURE.md).

## Data

- **2026-09-29** Hold many businesses' data with no chance one client's query reads another's.
  → [Tenancy: one Postgres database and one login per client](decisions/2026-09-29-database-per-client.md)
- **2026-09-30** Know who changed which row, when and from where, and see a later edit of the log.
  → [Audit log: row triggers write `audit_events`, chained into hash seals](decisions/2026-09-30-audit-log-seals.md)
- **2026-10-04** Read-decide-write transactions double-posted; one level everywhere breaks queue claims.
  → [Transaction isolation by job: Serializable decides, Read Committed claims](decisions/2026-10-04-isolation-by-job.md)
- **2026-10-07** Every draft, edit, approve or reject, with its reason, must be kept for review and export as training pairs.
  → [Training record: `draft_events` keeps every draft and decision whole](decisions/2026-10-07-draft-events.md)
- **2026-10-07** One store for every secret a client owns: vendor keys, mailbox refresh tokens.
  → [Envelope encryption: client secrets sealed in Postgres, only the worker opens](decisions/2026-10-07-sealed-key-store.md)
- **2026-10-07** Three template systems; edits from the portal and from Claude had no one store.
  → [Templates: Postgres rows are the live copy, files are defaults](decisions/2026-10-07-templates-db-live.md)
- **2026-10-09** Owners need their own fields on records and their own facts in copy, as GHL offers.
  → [Custom fields: owner-defined fields per record type, plus business facts](decisions/2026-10-09-custom-fields.md)
- **2026-10-11** Time-travel queries: any table as it was on any day, and keep every row, without a warehouse service.
  → [DuckLake on S3: nightly snapshots of every database, all history kept](decisions/2026-10-11-ducklake-history.md)
- **2026-10-14** A workspace picker and a client flip were buggy. Admins need to see and test any client's view.
  → [View as: impersonate any client, person or role; Look or Act](decisions/2026-10-14-view-as.md)
- **2026-10-18** Offers, terms, funnels and deals need versions and per-person journeys in the same transaction as their events.
  → [Pipeline schema: append-only offer, funnel and journey versions per workspace](decisions/2026-10-18-pipeline-journeys.md)
- **2026-10-20** The same Reddit reply was stored twice under two spellings of its id.
  → [Canonical platform objects: one row per post, every spelling an alias](decisions/2026-10-20-platform-objects.md)
- **2026-10-23** Each platform review was one text field in code: no history, no ticket ids, Wren only.
  → [Platform app reviews: catalog in code, state and event log in Postgres](decisions/2026-10-23-access-reviews.md)
- **2026-11-02** A campaign (one offer, audience, CTA ladder) must be a primitive that targets channels and counts results.
  → [Campaigns: a group on the metro map; each act stamps its campaign](decisions/2026-11-02-campaigns-on-map.md)
- **2026-11-08** One folder tree across Weaver chats and runs and Vireo subjects.
  → [Folder tree in wren Postgres; items linked by (kind, ref)](decisions/2026-11-08-folder-tree.md)
- **2026-11-12** The portal must list and walk Canon's 10.6k files; git stays the one truth.
  → [Canon index on prod: GitHub push webhook drives a diff sync](decisions/2026-11-12-canon-references.md)
- **2026-11-12** Find posts that beat their creator's usual draw; the feed and score stand on where creators live.
  → [Creator index: tracked creators and daily counts in wren Postgres](decisions/2026-11-12-eden-method.md)
- **2026-11-13** A video needs one row from idea to upload, before any footage exists.
  → [Studio: `video_projects` is the spine; script variants live in Vireo](decisions/2026-11-13-studio-suite.md)

## Outside

- **2026-09-21** Post, list and read metrics on LinkedIn and YouTube where each platform's API covers only part of the job.
  → [Facade: one `ContentChannel` port per platform, API first, browser fallback](decisions/2026-09-21-content-port.md)
- **2026-10-04** Nine fleet inboxes sit on a vendor's Workspace tenants, where Gmail domain-wide delegation cannot reach.
  → [Routed transport: Gmail API or SMTP/IMAP per sender, from the roster](decisions/2026-10-04-routed-mail-transport.md)
- **2026-10-06** A client wants the portal on its own host, with no cert or proxy code of ours.
  → [Custom domains: Cloudflare for SaaS certs; sign-in handoff by one-time code](decisions/2026-10-06-custom-domains.md)
- **2026-10-06** Lambdas lost key-rotation state per cold start and held no Gemini or OpenRouter keys.
  → [Cloudflare Worker + Durable Object: one LLM gateway over free keys](decisions/2026-10-06-free-key-gateway.md) (replaced)
  - **2026-10-27** replaces: Every production LLM call must land, capped at $200 a month.
    → [AI SDK: prod calls Claude direct; the gateway keeps free models](decisions/2026-10-27-claude-direct.md)
- **2026-10-06** Cal.com sat between a lead and a call: a webhook, dropped UTM fields, its branding.
  → [Booking: own calendar on Postgres slots plus Google Calendar events](decisions/2026-10-06-own-calendar.md)
- **2026-10-06** Market voice agents add latency, and buying one (Retell, Vapi) ties the call loop to a vendor.
  → [Voice agent: own call loop behind one interface; vendors are adapters](decisions/2026-10-06-voice-agent.md)
- **2026-10-07** A client's tools must hear Wren's events, and workflows must call any API mid-run.
  → [Standard Webhooks: signed client deliveries, durable retries over 21 hours](decisions/2026-10-07-webhooks-out.md)
- **2026-10-11** Loops polled every 2–5 min; most passes found nothing (5,263 empty inbox passes a day).
  → [Push plus poll net: events wake loops; slow polls catch misses](decisions/2026-10-11-push-wakes-poll-nets.md)
- **2026-10-12** Comments and DMs on social platforms should reach the inbox in seconds, but fewer than half the platforms push.
  → [Webhook door: one per vendor; idle-tab watchers fake the rest](decisions/2026-10-12-social-push-door.md)
- **2026-10-15** Two timer loops read our own posts one at a time: X hit its cap, LinkedIn returned 429s.
  → [Batched social reads: one listing per pass, not per-post reads](decisions/2026-10-15-fetch-budget.md)
- **2026-10-15** Bill Wren's clients by wire into Wise, not Stripe, with no invoice typed by hand.
  → [Bank-transfer billing: Wise statements polled, matched by invoice reference](decisions/2026-10-15-wise-billing.md)
- **2026-10-16** Label drafts and items by model, keep every answer and every human call, and distill from the pairs later.
  → [Classifier seam: `decide()` logs every machine label beside the human call](decisions/2026-10-16-decide-seam.md)
- **2026-10-18** Bot walls (Cloudflare, Akamai, DataDome) block company pages in the crawl.
  → [Escalation ladder: blocked sites retry plain\u2192impersonate\u2192render in a batch pass](decisions/2026-10-18-fetch-ladder.md)
- **2026-10-20** wren held its own copies of vendor code (OAuth, Gmail, IMAP) that autobrowse also had.
  → [npm library: autobrowse pieces for OAuth, Gmail and IMAP; service for browsers](decisions/2026-10-20-autobrowse-pieces.md)
- **2026-10-21** Contracts need tamper evidence and an audit certificate that hold under ESIGN and UETA.
  → [E-sign: self-hosted Documenso seals PDFs; the typed-name flow stays](decisions/2026-10-21-documenso-esign.md)
- **2026-10-21** A newsletter needs lists and a send queue, but every send must pass Wren's consent gate and unsubscribe links.
  → [Newsletter: Listmonk queues, then posts each message to Wren to send](decisions/2026-10-21-listmonk-postback.md)
- **2026-10-22** Wren recorded only its own acts. Connections, posts and comments made by hand on a site never reached it.
  → [Drift reconcile: the site is the truth; backfill what wren lacks](decisions/2026-10-22-drift-reconcile.md)
- **2026-10-26** Daily limits lived in env: a deploy per change, no audit, no per-client value.
  → [Caps in Postgres: code defaults, `limits` rows override, audited](decisions/2026-10-26-limits-in-postgres.md)
- **2026-10-27** A fixed 72-hour cutoff dropped a viral post the day it still paid; an offline Mac cost ten-minute waits.
  → [Post age: per-platform half-life with momentum, not a fixed window](decisions/2026-10-27-soft-cutoff-and-desk-gate.md)
- **2026-10-29** A failed like or follow left the post unmarked, so each pass retried it: one target got 21 sends.
  → [Failed social acts park per post; a per-pass breaker holds the act](decisions/2026-10-29-act-parking.md)
- **2026-11-30** Find a person's accounts on 45 long-tail sites from one username.
  → [Maigret in a box container: username probe, box IP then residential](decisions/2026-11-30-username-probe.md)
- **2026-12-02** The next rebuild of social intake must lose no event and reply fast without burning rate limits.
  → [Planned: inbox table: every push lands as an `inbound_events` row first](decisions/2026-12-02-inbound-events.md)

## Run

- **2026-10-06** Flags, experiments and surveys, at $0 on the stack we have.
  → [Feature flags in Postgres: ordered rules, kill switch, lander edge copy](decisions/2026-10-06-own-feature-flags.md)
- **2026-10-11** Find what is slow at load with clear pass criteria, not by guessing.
  → [k6 thresholds on a throwaway prod-shaped stack: one command, one verdict](decisions/2026-10-11-k6-throwaway-stack.md)
- **2026-10-17** Several sessions share one checkout and all push to `main`.
  → [Serialized push: `push.sh` merges, pushes, then waits on CI and deploy](decisions/2026-10-17-one-push-path.md)
- **2026-10-17** Integration took 12–25 min, mostly work it had already done.
  → [Turbo remote cache + Postgres template DB: CI reruns only changed work](decisions/2026-10-17-turbo-cache-and-template-db.md)
- **2026-10-21** UI bugs show on messy prod data, not on fixtures.
  → [Dev server on prod reads: real Worker in Vite, writes fail closed](decisions/2026-10-21-dev-on-prod-data.md)
- **2026-10-22** A green push to `main` must reach prod with no half-live state.
  → [Gated deploy: upload early, gates, migrate, new box slot, Workers last](decisions/2026-10-22-gated-deploy.md)
- **2026-10-24** Duplication and drift: one change needed many edits, and layers were checked by eye.
  → [Lint-enforced boundaries: four package layers, imports point down only](decisions/2026-10-24-layer-guard.md)
- **2026-10-27** Integration passed in 1 of 50 runs on `main`; it held nothing, so breaks went unseen.
  → [Deploy gate: integration shards must pass before deploy](decisions/2026-10-27-integration-holds-deploy.md) (replaced)
  - **2026-10-27** replaces: Tests must not slow the redesign.
    → [Deploy gate: only lint, guards and schema; tests report](decisions/2026-10-27-tests-report-only.md) (replaced)
    - **2026-11-16** replaces: 9,293 tests that held nothing; tests had to earn their upkeep before they gate again.
      → [Deploy gate: trimmed tests rearmed, one layer at a time](decisions/2026-11-16-tests-rearmed.md)
- **2026-11-02** Posting, outbound and multi-channel content code was spread across core and many packages.
  → [Starling: marketing code as one product folder of packages](decisions/2026-11-02-starling.md)
- **2026-11-10** A private repo pays for hosted CI minutes past 2,000 a month; CI ran ~31 times a day.
  → [Self-hosted GitHub runners: persistent services on a free Oracle arm64 box](decisions/2026-11-10-work-box-runners.md)
- **2026-11-30** Exact pins of our own packages drifted: nobody bumped them.
  → [Renovate: our own npm pins bump, test and merge themselves](decisions/2026-11-30-renovate-own-pins.md)

## Runtime

- **2026-09-17** One language front and back, many products, one deploy, without a call graph that tangles.
  → [Modular monolith: one TypeScript monorepo, package layers point down](decisions/2026-09-17-modular-monolith.md)
- **2026-09-17** Automations need durable steps, retries, timers and one writer per key.
  → [Restate Cloud: durable handlers, journaled steps, Virtual Objects per key](decisions/2026-09-17-restate-cloud.md) (replaced)
  - **2026-10-05** replaces: The Restate Cloud free tier was ~60x too small; paid plans start at $75+/month.
    → [Self-hosted Restate: one node on the Postgres box behind Caddy](decisions/2026-10-05-restate-self-host.md) (replaced)
    - **2026-11-09** replaces: One store for workflow state and data, compute inside the free Lambda tier, fewer servers, no handler rewrite.
      → [Own durable runtime: Postgres journal, dispatcher pushes turns to Lambda](decisions/2026-11-09-own-runtime.md)
- **2026-10-11** A handler past its retries paused silently; the only sign was an hourly Discord line.
  → [Dead-letter queue: each run out of retries is a row with actions](decisions/2026-10-11-dead-letter-rows.md)
  - **2026-12-01** extends: Each run counted alone, so a posting that failed on every new run never reached the DLQ.
    → [Subject dead letters: same unknown failure N times on one thing](decisions/2026-12-01-subject-dead-letters.md)
- **2026-10-11** Whether to add Kafka or another event broker.
  → [No broker: the Restate journal is the log, the spine the bus](decisions/2026-10-11-no-broker.md) (replaced)
  - **2026-11-28** replaces: Consumers (dead-letter wake, `wren jobs watch`, other repos) need a live feed of run changes with no dual write.
    → [Transactional outbox + CDC: `rt.events` streams to NATS JetStream](decisions/2026-11-28-cdc-outbox-fanout.md)
- **2026-10-11** Save repeat reads without a value that lives only in a cache.
  → [Redis read-through cache on the box; Postgres stays the truth](decisions/2026-10-11-redis-cache.md) (dropped)
- **2026-10-11** Where each part runs, at near $0.
  → [Three homes: Lambda for bursts, EC2 box for state, Cloudflare edge](decisions/2026-10-11-three-homes.md)
- **2026-10-16** A loop waited forever on a paused child call, holding its key lock; nothing noticed for hours.
  → [Loop watchdog: bounded waits, one reviver restarts dead loop chains](decisions/2026-10-16-loop-watchdog.md)
- **2026-10-16** A send whose outcome is unknown must not pause the runtime or reach a person twice.
  → [Send ledger: an unsure send is parked, never sent twice](decisions/2026-10-16-maybe-sent.md) (replaced)
  - **2026-11-04** replaces: Every send and every inbound event must arrive; a parked unsure send needed a person.
    → [At-least-once delivery: an unsure send retries once, receiver keys dedupe](decisions/2026-11-04-at-least-once.md)
- **2026-11-01** 23k Lambda calls a day, mostly empty passes; per-workspace loops cost ~900 calls a day per client.
  → [Postgres row triggers wake loops; one loop object per workspace](decisions/2026-11-01-row-trigger-wakes.md)
- **2026-11-04** Loop names did not say what they did, and essential loops stayed on by accident.
  → [Loops: subject-act names; each in run, stopped or deleted by decision](decisions/2026-11-04-loops.md)
- **2026-11-09** A box slot must learn it was superseded without Restate's admin API.
  → [Deploy handover: `rt.box_builds`, newest started build takes new rows](decisions/2026-11-09-box-builds-handover.md)
- **2026-11-09** Lambda's own Postgres trips through PgBouncer added ~30 ms to every turn.
  → [Remote turn: the box loads and finishes, Lambda runs only code](decisions/2026-11-09-box-loads-turn.md)
- **2026-11-09** One public way in once Restate's ingress was gone, with no lost or doubled call during a deploy.
  → [Caddy front door: TLS, bearer check, failover between worker slots](decisions/2026-11-09-caddy-front-door.md)
- **2026-11-09** Portal calls shared 6 Lambda slots with loop bursts: 41 to 208 throttles a day.
  → [Lambda lane priority: rows a caller waits on take all slots](decisions/2026-11-09-caller-waits-first.md)
- **2026-11-09** Restate pushed desk calls to the Mac through a tunnel; the Restate server had to go.
  → [Pull workers: the desk long-polls the door to claim calls](decisions/2026-11-09-desk-pulls-from-door.md)
- **2026-11-09** The door spoke Restate's ingress paths, which name a product no longer run.
  → [HTTP RPC door: keep Restate's call shape, plain paths elsewhere](decisions/2026-11-09-door-call-shape.md)
- **2026-11-09** browserless shared the Postgres box's RAM (1.8 GB cap) and had 0 sessions in 21 days.
  → [Render Lambda: headless Chromium for page reads and slide paints](decisions/2026-11-09-render-lambda.md)
- **2026-11-13** Module load was ~2.8 s of each Lambda cold start (one 29.5 MB bundle).
  → [esbuild code splitting: a Lambda turn loads only its domain](decisions/2026-11-13-lazy-domains.md)
- **2026-11-13** Lambda cold starts (p50 3.9 s) made the portal's p90 3.5 s.
  → [Read lane: portal reads run on the box, never cold](decisions/2026-11-13-portal-reads-on-box.md)
- **2026-11-27** Six control planes (rt, unit holds, profile reserves, launchd, toggle.sh, SQLite runner); stopping one job took 4 tools.
  → [Central job queue: `rt.invocations` is the queue, schedules and pauses on it](decisions/2026-11-27-orchestrator-on-rt.md)
- **2026-11-30** Mac jobs started Chromes and `claude` runs with no shared limit on a 16 GB Mac.
  → [Host agent: claims runs only under the Mac's Chrome, claude, memory caps](decisions/2026-11-30-host-agent.md)
  - **2026-12-03** extends: Some careers runs stop on what no script solves. A Claude session must drive the page while William watches, but the host agent retries anything it can claim.
    → [Queue partition: headed Claude sessions pull runs no host pool claims](decisions/2026-12-03-headed-partition.md)
  - **2026-12-03** extends: The queue had no way to stop or shrink it to free the Mac, short of stopping the launchd job.
    → [Control file: the hub sets the host's pause and memory cap](decisions/2026-12-03-host-controls.md)
- **2026-11-30** careers runs on wren's runtime but must stay apart in code, data and credentials.
  → [Namespaces: `rt.services` maps each service to a door grant](decisions/2026-11-30-runtime-namespaces.md)
- **2026-12-02** A slow `autobrowse load` probe on a busy Mac stalled the careers queue for 40 minutes, with no reason shown.
  → [Host admission: CPU load gate with hysteresis before the probe](decisions/2026-12-02-queue-feed.md)
  - **2026-12-04** extends: The CPU gate's line was fixed at 30. William wants it to drop to 25 when the Mac runs hot and come back after, without him.
    → [Auto load: the CPU gate's line drops from 30 to 25 on load crossings](decisions/2026-12-04-auto-load.md)

## Trust

- **2026-10-05** One `operator` flag and ~60 scattered checks; clients need people with less than full access.
  → [RBAC: three fixed roles per side, one `can()` check per route](decisions/2026-10-05-fixed-roles.md) (replaced)
  - **2026-10-06** replaces: An agency needs "a YouTube editor who reads every channel" and "LinkedIn until Friday": scopes and times, not new roles.
    → [Scoped grants: roles are grant bundles over client, app, channel, record](decisions/2026-10-06-scoped-grants.md)
- **2026-10-06** Get a stored login onto the phone (or to an outsider) with no server able to read it.
  → [Zero-knowledge share: one-time credential links, key in the URL fragment](decisions/2026-10-06-credential-links.md)
- **2026-10-07** Read and send a client's mail without a yearly CASA review and without a key that opens every mailbox.
  → [OAuth per mailbox: admin-trusted app, not domain-wide delegation](decisions/2026-10-07-mail-trusted-app.md)
- **2026-10-07** Clients saved their own Exa, YouTube, X, model and Telnyx keys, but every call still ran on Wren's.
  → [Key resolver: each vendor call runs on the client's key or Wren's](decisions/2026-10-07-vendor-key-resolver.md)
- **2026-10-19** The Accounts page must list Wren's API keys (kept in autobrowse) beside each client's, with no autobrowse call on page load.
  → [Read-model mirror: autobrowse's vault keys copied hourly into `vault_keys`](decisions/2026-10-19-vault-key-mirror.md)
- **2026-11-08** Agents read untrusted pages, hold data and can send; open-web readers can reach this Mac's own ports.
  → [Default-deny egress: Wrenfile compiles to smokescreen proxies and agent sandboxes](decisions/2026-11-08-egress-allowlist.md)
- **2026-11-11** Show what the agent changed in a chat, and undo it, without code per command.
  → [Audit tagging: agent writes carry chat and turn ids for undo](decisions/2026-11-11-agent-change-log.md)
- **2026-11-11** An agent must not send, spend, delete or publish past a client's autonomy setting.
  → [Policy at the act: risky agent commands stop for a person's yes](decisions/2026-11-11-gate-at-the-act.md)

## UI

- **2026-10-03** Each new page meant new list, filter and detail code per product.
  → [Declarative records: `defineRecord` + one SQL view draws every list](decisions/2026-10-03-declarative-records.md)
- **2026-10-03** `@wren/ui` was 5,800 lines of hand-written React and CSS with no charts, sortable tables or forms.
  → [shadcn/ui on Base UI + Tailwind v4: the shared component kit](decisions/2026-10-03-shadcn-on-base-ui.md)
- **2026-10-14** The portal Worker hit 97% of Cloudflare's free 100k requests a day; past the cap, clients get errors.
  → [Request budget: static assets bypass the Worker; one visible-tab pulse](decisions/2026-10-14-portal-request-budget.md)
- **2026-10-15** A write's state lived in the component that sent it. Unmount, hide or reload lost the outcome; a held-open request was the only report.
  → [One write path: per-press request id as idempotency key](decisions/2026-10-15-one-write-path.md)
- **2026-10-16** Routing, lists and forms were hand-rolled in each page.
  → [TanStack Router/Table + React Hook Form: one shared piece each](decisions/2026-10-16-tanstack-and-rhf.md)
- **2026-10-17** A small UI change cost a whole-monorepo loop.
  → [Ladle: a lightweight story workbench for `@wren/ui`](decisions/2026-10-17-ladle-stories.md) (replaced)
  - **2026-10-17** replaces: Story tests must catch broken renders, interactions and contrast without a hosted service.
    → [Storybook + Vitest browser: every story is a render, play, axe test](decisions/2026-10-17-stories-as-tests.md)
- **2026-10-21** Builders kept old token values and wrote CSS by eye, so the UI drifted from the design.
  → [Spec as artifact: design artifacts own values; gate diffs computed styles](decisions/2026-10-21-artifact-spec.md)
- **2026-10-23** Each design artifact carried a hand-ported copy of the metro renderer, and the copies drifted.
  → [Design artifacts load the app's renderer as one built bundle](decisions/2026-10-23-artifact-engine.md)
- **2026-10-23** Fixed Parts, Groups and Stations levels were an arbitrary limit, and two placers drifted.
  → [Metro map: one ELK layered placer and one fold tree](decisions/2026-10-23-metro-fold-tree.md)
- **2026-11-04** Use a vetted chat UI for the thread's states and stream, styled to wren.
  → [assistant-ui external store: the chat thread, approvals and streaming](decisions/2026-11-04-assistant-ui-thread.md)
- **2026-11-04** Run Claude Code in a wren page, multi-turn, on William's plan, never billing the API key.
  → [WebSocket relay: page SDK `query()` drives the unmodified `claude` CLI](decisions/2026-11-04-claude-relay.md)
- **2026-11-04** The agent must see the page it talks about and keep its chat across pages.
  → [Shell slot: one agent panel docked right, alive across pages](decisions/2026-11-04-docked-agent-panel.md)
- **2026-11-04** About 35 apps in 3 areas, most unused: the portal is where a person sees, approves and annotates.
  → [Information architecture: a few lean places by object, products as grants](decisions/2026-11-04-lean-places.md)
- **2026-11-04** Sell tools as separate products without code per offer.
  → [Setup records: one agent setup per product, gated by app grants](decisions/2026-11-04-setup-per-product.md) (replaced)
  - **2026-11-30** replaces: The agent should be one thread across pages, picking skills the way Claude Code does.
    → [One `anton` setup: skills route implicitly; the setup needs every app grant](decisions/2026-11-30-one-agent-setup.md)
- **2026-11-05** Every research run and source on one canvas; React Flow ran at 8 FPS at 5k nodes.
  → [Research web on sigma.js and graphology, beside React Flow](decisions/2026-11-05-research-web.md)
- **2026-11-08** A write anywhere must reach every open tab within a second, with no polling.
  → [Durable Object fan-out: signed webhook in, WebSocket topic hints out](decisions/2026-11-08-live-topics.md)
- **2026-11-10** Pick the video base we edit with and sell: free to sell, ours, fast with Vireo.
  → [Video render: own React frame runtime, HyperFrames engine for export](decisions/2026-11-10-video-editor-pick.md)
- **2026-11-12** Weaver's data is on the Mac; Canon and Vireo are on the server; folders mix both.
  → [Adapter per root, run where its data lives; cross-host routes hand off](decisions/2026-11-12-adapter-where-data-lives.md)
- **2026-11-12** Browse Canon, Weaver, Vireo and the map as one tree while items have many parents.
  → [Tree plus typed edges: one home path per item, links as relations](decisions/2026-11-12-home-paths-and-edges.md)
- **2026-11-12** A link into a closed box must draw to that box, in the metro map, Explorer and later maps.
  → [Pure fold functions: Orrery lifts edges to the nearest open box](decisions/2026-11-12-lift-in-orrery.md)
- **2026-11-13** Find slow portal routes from the numbers people feel.
  → [RUM-style latency: p50/p90/p99 per route from real calls](decisions/2026-11-13-speed-from-traffic.md)
- **2026-11-26** Move Wren's own workspace to the v116 look without touching clients.
  → [Theme tokens: Raycast light as an opt-in look for Wren's workspace](decisions/2026-11-26-raycast-showcase-look.md) (replaced)
  - **2026-11-28** replaces: One look for every workspace, two modes, no look zoo.
    → [Theme tokens: Raycast light is the base; glass is Wren's layer](decisions/2026-11-28-raycast-light-base.md)
- **2026-11-26** Move to v116's shape without clients seeing half-done work.
  → [Storybook drafts: real portal pages in the new shell before release](decisions/2026-11-26-redesign-drafts.md)
- **2026-11-26** Fit up to 11 places in v116's top bar with no side nav.
  → [Shell nav: top-bar pills for fixed places, the rest under More](decisions/2026-11-26-top-nav-pills.md)

<!-- /timeline -->
