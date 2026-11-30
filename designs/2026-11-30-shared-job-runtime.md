# Shared job runtime: namespaces, careers, one Mac host agent (WA-1467)

2026-11-30. Status: design agreed 11-30; build in phases. Nothing is turned on. Builds on `2026-11-27-central-queue.md` (WA-1465): the runtime tables, pauses, schedules, events and the Mac command runner. Diagram: `2026-11-30-shared-job-runtime.excalidraw` (devboard project "Shared job runtime"). Rule ids JS-n: Canon `rules/system-design/system-design-job-systems.md`.

## Goal

One job runtime runs every job William owns, split into namespaces. `wren` is one namespace. `careers` (the internship pipeline) is a second, apart from wren in code and data. One host agent per machine starts that machine's job processes. It starts a run only when the machine's Chrome count, its `claude` runs and its free memory are under their caps. It counts every Chrome that runs on its own profile dir, also the ones it did not start (the desk, explore sessions). William's everyday Chrome has no profile flag and is not counted; the memory floor covers it.

| Term | Means | Kafka / Kubernetes word |
|---|---|---|
| namespace | a product boundary: the services listed under it in `rt.services`, a door grant, its own repo and schema | namespace + ACL |
| topic | one service, e.g. `CareersApply`; one kind of job | topic |
| grant | a door token and the services it may claim, send, renew and finish | ACL |
| host | a machine that runs jobs; the Mac is one host today | node |
| pool | the most runs of one topic at once on one host | consumer group size |
| host budget | the host's caps: Chromes, `claude` runs, a free-memory floor | node allocatable |
| host agent | the process that claims runs only when they fit the budget | kubelet |

Wren terms: the box worker, door, scheduler, relay and command runner are in `2026-11-27-central-queue.md`. The desk is autobrowse's call worker on the Mac.

## Problem

The careers pipeline (`~/Documents/personal_portfolio/scripts/internships`, audit 11-30) runs as 7 launchd jobs: poll, prepare, draft, mail, apply-0..2. All are off since 11-27, and apply since 10-29.

- **No cap across jobs.** 3 apply loops, prepare, mail (an Outlook Chrome every 3 min), draft (`claude -p`), the desk and wren's command runner all start processes with no shared limit. Measured 11-30: Chrome 2.6 GB, `claude` 1.8 GB, 34 to 40% free (`kern.memorystatus_level`) on a 16 GB Mac.
- **Two copies of the code.** `install.sh` copies it to `~/.local/share/internships-poll`. An edit does nothing until a reinstall.
- **No pause, trace or retry control.** Each launchd job is a loop with its own lock, watchdog and shard (`APPLY_SHARD=k/3`).
- **The Sheet is the queue.** Its Status column is the state machine, and workers poll it. It was a stopgap for audit.
- **Browsers the desk cannot see.** `flows/mailcode.mjs` opens profile `microsoft@uw` with raw Playwright. Its file lock is shared by mail and apply only; the desk cannot see it. `prepare.mjs` launches bare headless Chromes.
- **It borrows wren's credentials.** The Sheet token comes from wren's service account (`sa-token.mjs`, `~/.config/wren/wren-sender.json`).

Apply success and the résumé variants pass belong to the application system session (handed off 11-30). This design gives them a sound place to run.

## Requirements

### Functional

1. William can run every careers job (scan, prepare, draft, apply, mail, sheet sync) on a schedule or by hand, through the same runtime as wren's jobs, and pause, resume, trace and list them per namespace and per topic.
2. The agent starts no run that would take the Mac over its Chrome cap or its `claude` cap, or while free memory is under the floor.
3. William can see every posting, every application and every run's result in the Google Sheet, and steer by editing his own columns (`go`, answers, drafts, manual applications).

Also:

4. Careers code, data and credentials never touch wren's, and the reverse holds too. The shared parts are the runtime (`rt` tables, door, scheduler, pauses, the `jobs` CLI) and the Postgres server.
5. Every careers model call goes through the shared LLM package `@william_jin/models`, in headless Claude mode (`claudeCode`, `@william_jin/models/command`).
6. One copy of each repo's code. The host agent runs it in place.

### Non-functional

| # | Requirement | Number | Source |
|---|---|---|---|
| N1 | Memory | No run starts while `kern.memorystatus_level` is under 25%. Running jobs finish. | guess: 34 to 40% today leaves room for 2 or 3 more Chromes |
| N2 | Chrome cap | Chromes on a profile dir (jobs, desk, explore) plus Chromes reserved for claimed runs ≤ 3 when the agent claims | guess; 0 counted on 11-30 with all jobs off; tune after a week of logs |
| N3 | Start delay | A due run with a free slot starts within 30 s | the scheduler pass is 30 s; the claim long-poll wakes on `NOTIFY rt_wake` (`pull.ts`) |
| N4 | Durability | No run is lost to a Mac sleep, an agent crash or a lost lease. Apply submits at most once; when a rerun cannot tell, the posting goes to `needs-human`. | JS-17, JS-18 |
| N5 | Isolation | A careers token gets 403 on any service outside namespace `careers` in `rt.services`, and the reverse. The `careers` login can read no `rt` or `public` table. | — |
| N6 | Scale | Careers adds about 1,500 runs a day to wren's ~1,100 | careers: apply ~260 a day (10-22..10-29 peak week), prepare about as many, scan 96, sheet-sync 288, mail 288; wren: `rt.invocations` rows in the 24 h to 11-30 |

N2 is checked when the agent claims, so a desk or explore Chrome that opens after the check can take the Mac to 4 for a while. N1 covers that gap. Desk and explore Chromes count, so they starve the agent: with 2 explore sessions open, apply (peak 2) waits. That is the intent: William's own work comes first. N6 is far under what one Postgres does (Core Concepts, "Numbers to Know"). No broker or shard is added (JS-6).

### Out of scope

- A queue UI: the Sheet is the view for now (William, 11-30).
- The apply success rate and the résumé variants: the application system session.
- Putting the desk's calls under the host agent: phase 4. Until then the agent counts desk Chromes but does not schedule them.
- A second host, and moving the runtime to its own repo or box: see Option 7.
- Turning anything on: only after this is built and proven.

## Core entities

| Entity | Where | Notes |
|---|---|---|
| namespace | `rt.services` (service name PK, namespace), written by the operator only | Option 2. A service with no row is refused at the door. |
| topic | a service in `rt.services` and `rt.handlers` | names are global and have no `/`. Careers names keep the `Careers` word for the reader; the row, not the name, sets the namespace: `CareersScan`, `CareersPrepare`, `CareersDraft`, `CareersApply`, `CareersMail`, `CareersSheetSync` |
| grant | door config: name, token (SSM), service patterns, pulled services | `wren`: namespace `wren`; `careers`: namespace `careers` (send only); `mac`: claim `CommandRun` and namespace `careers` |
| job spec (the task, JS-7) | a file in the owning repo: `deploy/mac/commands.json` (wren), `jobs.json` (careers) | `commands.json` shape plus `uses: {chrome, claude}`, the run's peak. A run names the job only; a write to prod never picks a command. |
| schedule | `rt.schedules` | names are global: careers ones start `careers-`. The target service's namespace decides which grant may change it. |
| run | `rt.invocations` | opaque byte payload |
| lease | `rt.invocations.attempt`, `lease_until` | the attempt is the fence (JS-14); the agent passes it to the child as `JOB_ATTEMPT` |
| pause | `rt.pauses`, moved from `public.job_pauses` with its columns (`job`, `why`, `held_by`, `until`, `released_at`, `released_by`) | names `careers` (every service of that namespace in `rt.services`) or `CareersApply` (one topic); wren's per-unit `unit_holds` stay wren's |
| host budget, pools | the agent's config file on each host | it describes one machine |
| careers data | schema `careers`, login `careers` | see Option 3 for the tables and what each may hold |

Two state machines, two owners. **Execution** (pending, running, done) is the runtime's, in `rt`. **Domain** (a posting is `todo`, `ready`, `needs-answer`, `submitting`, `applied`, `interview`) is careers', in `careers`. Neither copies the other. They join by run id.

## API

Door routes (`/rt/*`) are as today. The grant, never the body, decides what a caller may touch.

| Call | Changes |
|---|---|
| any route | Caddy accepts each grant's token and sets a header that names the grant. The door keeps the services in that grant. Loopback `:8090` (no bearer, box callers only) is grant `wren`. |
| `POST /rt/register {services}` | a service with no `rt.services` row, in another namespace, or not pulled by the grant → 403. Register never writes `rt.services`. Replaces the fixed `PULLED` list (`apps/worker/src/rt.ts:81`). |
| `POST /rt/claim {services, max}` | claims due runs of services in the grant's namespace. A paused careers service is skipped in the claim query, so its rows stay `pending`. |
| `POST /rt/renew`, `POST /rt/finish` | a run outside the grant → 403. The agent treats 403 like 409: the run is lost, kill it. |
| `POST /<Service>/<handler>/send` | queues a run, returns its id at once (JS-9) |
| `jobs service add <Service> --namespace <ns>` | writes an `rt.services` row. Operator only; no door route. A move to another namespace is the same command with `--move`. |
| `jobs ls / pause / resume / trace / watch / schedule / run` | `wren jobs` moved to the runtime package as a neutral `jobs` CLI (operator access to prod); `wren jobs` stays as an alias |

Careers reads and writes its own schema directly as login `careers`. It reaches `rt` only through the door.

## Data flow (one application)

`CareersScan` is the only writer of careers runs. Every 15 min it reads `careers.postings` and queues the next stage of each posting. Idem key = posting + stage + `rev`. `rev` rises on every state change of the posting, so a posting that goes back (apply → needs-answer → draft → apply) gets a new run each time. Scan owns apply's order (tier A first, then best pay: `run_at` = now + rank ms), its daily cap (`PER_DAY`) and its review gate (drafts that wait on William). A posting moves one stage per scan at most, so posting to applied takes about 45 min. That is fine for applications.

1. `CareersPrepare` reads the form *(outside: the ATS page, throwaway headless Chrome)* and writes the fields and the next state.
2. `CareersDraft` drafts missing answers *(outside: headless Claude)*.
3. `CareersApply` writes `submitting` with its run id and attempt, renews its lease, then submits *(outside: the ATS)*, then writes `applied` and the confirmation. A Greenhouse security code is read as in the deep dive "Greenhouse security code" *(outside: UW mail)*.
4. `CareersMail` reads Gmail by API *(outside: Gmail, Keychain `internships-gmail`, as `gmail.mjs` does)* and moves statuses. Today's 3-min Outlook scan (`mail.mjs:177`) goes away. Opening verification links (`mail.mjs:160-172`) moves into apply.
5. `CareersSheetSync` (every 5 min) writes `careers` → Sheet and reads William's columns back *(outside: Sheets API, careers' own service account)*.

Each outside step carries an idempotency key from the run id and the step (JS-18).

## High-level design

```
 prod box (EC2)                                   Mac (one host)
 ┌────────────────────────────────────┐          ┌──────────────────────────────────────────┐
 │ Postgres                           │          │ host agent (launchd, one process)         │
 │  rt.*  shared, blind to job type   │◄─claim──┤  budget: chrome 3 · claude 2 · free ≥25%  │
 │  public (wren)   careers schema    │  renew   │  pools: CommandRun 1                      │
 │ box worker: scheduler · dispatcher │  finish  │   CareersPrepare 1 · Apply 1 · Draft 1    │
 │   door /rt/* (grant → services)    │  (mac    │   Mail 1 · Scan 1 · SheetSync 1           │
 │   relay → NATS                     │   grant) │  runs argv from each repo, in place       │
 └────────────────────────────────────┘          │ desk (autobrowse): own pull until phase 4 │
            ▲  careers login (own schema only)    └──────────────────────────────────────────┘
            └──────── careers runs ──────────────► Google Sheet (mirror + William's columns)
```

The host agent grows from `scripts/command-run.mjs`, which claims, renews, kills process groups, retries and keeps a log per job for one topic with a fixed `MAX = 2`. The claim loop is rewritten:

- **Grant.** One `mac` grant token claims `CommandRun` and namespace `careers`. It never goes into a child's env: careers children get the `careers` token (send only), wren children get what they get today. Each repo's job-spec file lists its jobs.
- **Admission.** Before each claim the agent counts live Chromes on the Mac (autobrowse `profileRoots`, any owner) and adds each running agent job's declared `uses.chrome` minus the Chromes that job already has open. It counts `claude` by declared `uses.claude` only: William's own Claude Code sessions are not jobs. Memory comes from autobrowse `memoryNow` (`kern.memorystatus_level`). autobrowse must export `profileRoots` and `memoryNow`.
- **One resource class per claim.** The agent claims Chrome topics in one call with `max` = free Chrome slots, then `claude` topics, then the rest, in series. Two long polls never race for one slot. `CommandRun` reserves 1 Chrome until its job is known (capture uses one).
- **Slot index.** A run gets `JOB_SLOT=<n>`, a free slot in its pool. Apply's slot n uses profile dir `profiles-w<n>`.
- **Attempt.** A run gets `JOB_ATTEMPT`, its claim's attempt number.
- **Exit and restart.** It writes each child's process group id to a state file. At start, before its first claim, it kills any group left from a crash. On SIGTERM it kills its groups with SIGKILL after 10 s, and the timer holds the process open.
- **Install.** It moves from `wren/scripts` to the runtime package with its own install script. It runs in place from `~/Documents` with `/opt/homebrew/bin/node`, as `command-run` does today (launchd reads `~/Documents` for that binary; capture has run this way since 11-28).

## Options weighed

### 1. One queue or two (decided 11-30: one runtime, namespaces)

| | Namespaces on one runtime | Two queues, one host agent |
|---|---|---|
| Resource control | one agent | one agent |
| Pause, trace, schedules | built once | built twice |
| Coupling | shared runtime platform; code and data apart | fully apart |
| Agent | one protocol | two protocols |

This reverses call 2(b) of 11-27 (keep internships on launchd), on William's word of 11-30. The cost that call named holds: careers now needs prod and the internet to run (see the deep dive "the box is down").

### 2. How a namespace is kept apart in shared `rt` tables (decided 11-30: `rt.services`)

The `rt` tables hold a service name, a key, a status and an opaque payload. Nothing in them is wren-specific (`packages/runtime/src/pg/schema.ts`). Every key and index is the bare service name (`schema.ts:36-38`; `rt.schedules` key `name`).

| | A. Name prefix + door grant | B. `namespace` column on each table | C. `rt.services` table (chosen) | D. A schema per namespace |
|---|---|---|---|---|
| Change | door grants match `Careers*` | column on 5 tables; keys, the unique index, the schedule key and the events trigger all gain it | one table (service PK, namespace); door grants name a namespace; no other table changes | every query takes a schema name; one claim, scheduler and relay per schema |
| Namespace set by | the name | each writer, on each row | the operator, once per service | the schema |
| Enforced by | the door | the door; the database too only with row security | the door, from the table | the database |
| Names | global | may repeat across namespaces | global | may repeat |
| List, trace across namespaces | one query | one query | one join | a union |
| Fails if | someone names a careers service without the prefix: it silently becomes wren's | a writer stamps the wrong namespace | a service has no row: the door refuses it (fail closed) | — |

Priorities, in order: isolation, then one name per thing, then the cost of a later split. Only the door and the box write `rt`, and careers never reaches it directly, so the door's check is the isolation in A, B and C. C puts the namespace in data the operator owns: the door reads it, a name cannot leak a service into the wrong namespace, and an unlisted service fails closed. B moves the same fact onto every row and lets names repeat, so `jobs pause apply` needs a qualifier everywhere. D buys database-level isolation at the price of a claim, scheduler and relay per schema. Kafka keeps the same split: topics are global names, ACLs grant by resource. Cost of C: one lookup per door call (cached; the table changes only by operator command) and one seed step at deploy.

### 3. Where careers data lives (recommend: `careers` schema on prod)

| | `careers` schema on the prod Postgres | SQLite on the Mac |
|---|---|---|
| Durability | box backups | the Mac's disk only |
| Reach | any host; the Sheet sync can run on the box | the Mac only |
| Isolation | its own login, grants on its own schema only | complete |
| Precedent | Aerie: schema `aerie`, login `aerie`, made by `aerie/src/setup.ts` | `mail.db`, `runs.db` today |

The careers repo owns its migrations and a setup script like Aerie's: an admin login makes role `careers` and schema `careers` once, and grants nothing on `rt` or `public`.

| Table | Holds | Personal? |
|---|---|---|
| `postings` | company, title, URL, ATS, tier, pay, status, `rev`, form fields, holder run id and attempt | no |
| `applications` | posting, applied at, confirmation, résumé variant | no |
| `answers` | question, answer, source (William, draft) | some: William's own answers (work authorization, availability) |
| `drafts` | question, drafted text, review state | some |
| `mail_events` | message id, posting, kind, date | no; bodies stay in `mail.db` on the Mac |

Phone, address and the profile facts stay sealed on the Mac (`profile.mjs`, credvault). Careers jobs print ids and counts only, since the agent stores each job's stdout tail in `rt.invocations.result`.

### 4. Where the Chrome cap is enforced (recommend: at claim, from the live count)

| | At claim, live count + reservations | At claim, declared use only | At every Chrome launch, inside autobrowse |
|---|---|---|---|
| Counts | every Chrome on the Mac | the agent's runs only | every Chrome autobrowse launches |
| Change | the agent; autobrowse exports 2 functions | the agent only | autobrowse's launch asks the agent for a slot; bare Playwright (`mailcode`, `prepare`) is missed |
| Gap | a Chrome opened after the check (N1 covers it) | the desk, explore sessions, nested launches | bare Playwright |

### 5. Run size (recommend: one run per posting per stage)

| | One run per posting per stage | One run per batch pass (today's loops) |
|---|---|---|
| Retry, trace, dead letter | per application | per pass; one bad posting hides in a batch |
| Idempotency key | posting + stage + `rev` | one per item anyway |
| Order, daily cap | scan sets `run_at` by rank and stops at the cap | inside the loop |
| Cost | a node start and a Chrome start (a few s) per run | one start per pass |

At ~260 apply runs a day, the start cost is small.

### 6. The Sheet

Each column has one writer. The sync writes system columns (status, applied at, confirmation, notes) and reads William's columns: a new `go` column, the Answers tab, the Drafts tab, the Manual tab. Today `go` is a Status value (`apply.mjs:193`); the one-time import moves each `go` status to the `go` column. A system column edited by hand is overwritten at the next sync. The `careers` schema is the truth.

### 7. Runtime in its own repo and box (not now)

The ideal is a runtime repo and a runtime database that wren and careers both use. Not now: wren's handlers write business rows and queue runs in one transaction, which needs `rt` in wren's database, and a second box costs money. So the runtime is apart in names and grants, and shares the Postgres server. Revisit when a third namespace or a second host joins.

## Deep dives

**Mac sleeps or the agent dies mid-apply** (JS-12 to JS-14, JS-17). The lease lapses, and the run is claimed again with a new attempt. A crashed agent's children keep running, so the new agent kills the old process groups before it claims. A process frozen by sleep wakes with a stale attempt: its renew before submit fails, so it never clicks. Its `careers` writes carry its attempt, and a posting that holds a higher attempt rejects them.

**Apply runs twice** (JS-18, JS-19, JS-25). A rerun that finds `submitting` from an earlier attempt never submits blind. It looks for the application on the ATS. If it cannot tell, it moves the posting to `needs-human`. A duplicate application is worse than a manual check. Which ATSs show a past application, and whether that needs a sign-in, is checked per vendor in the phase 3 dry runs.

**Two holders of one Chrome profile** (JS-23 to JS-26). Apply's slot n maps to profile dir `profiles-w<n>`, and autobrowse's profile lock refuses a second holder and names it. Codes come from Gmail (next deep dive), so no job opens `microsoft@uw`. `mailcode.mjs` and its raw Playwright launch go away. Prepare's Chromes are throwaway profiles and need no lock.

**Greenhouse security code** (JS-23, JS-25, JS-26). During submit, Greenhouse may mail a code to the UW address. Today `mailcode.mjs` opens `microsoft@uw` with raw Playwright for each code. Facts, 11-30:

- UW mail forwards to the careers Gmail (Keychain `internships-gmail`) since 10-30. The headers (`Resent-From`, `X-MS-Exchange-ForwardingLoop`) show Exchange forwarding.
- The forward takes 7 to 40 s (`Received` hops on 8 forwarded mails).
- Apply has been off since 10-29, so no code was asked for since the forward began. Whether codes forward is untested.
- How long a code stays valid is not known. Check in the phase 3 dry runs.

| | a. Gmail API only | b. Gmail first, Outlook Chrome after 60 s | c. Shared Outlook Chrome only |
|---|---|---|---|
| Chromes per apply | 1 | 1; 2 on a fallback | 1, plus a share of 1 |
| Code delay | forward (7 to 40 s) + poll | the same; 60 s more on a fallback | none added |
| New parts | none: Gmail reads exist (`gmail.mjs`) | both paths | agent socket, refcount, idle close |
| Fails if | Exchange drops or delays the forward | rarely | `microsoft@uw` is signed out |

Decided 11-30: a. A phase 3 dry run proves one code arrives in Gmail. Build c only if it does not; b carries both paths for a rare case. Microsoft Graph and IMAP are out: both need an app consented in UW's Microsoft tenant (not checked).

The shared Outlook Chrome, kept as the design if a fails (c, or b's fallback):

1. **Owner.** The host agent, never an apply run. It launches `microsoft@uw` through autobrowse (profile lock, `AUTOBROWSE_JOB=outlook`) with a CDP port on 127.0.0.1. autobrowse can already attach to a CDP endpoint (tier `cdp`, `session.ts:375`); it must also return the endpoint of a Chrome it launched.
2. **Reservation at claim.** An apply job spec declares `uses: {chrome: 1, shared: ["outlook"]}`. Admission counts the Outlook Chrome once: while it runs, the live count holds it; while it does not, the agent reserves 1 for it as long as any running apply declares it. Two applies take 3 Chromes, not 4. The slot is held from claim to exit, so a desk Chrome cannot take it while a code waits.
3. **Acquire.** Apply connects to the agent's Unix socket (`~/.local/state/host-agent/agent.sock`, mode 0600) and sends `acquire outlook <run id>`. The agent launches the Chrome if it is down and returns the endpoint.
4. **Hold.** The open socket is the hold. A killed apply closes its socket, and the agent drops the hold. There is no release call to forget.
5. **Read.** Apply opens its own tab and finds the mail sent after its submit whose subject names its posting's company. It reads the code and closes the tab. It never takes "the latest code": two applies share one inbox. Path a uses the same match.
6. **Close.** At 0 holds, a 2-min idle timer closes the Chrome. No Outlook runs between codes.
7. **Sign-in wall.** A launch that lands on a Microsoft sign-in or MFA page returns `signed-out`. Apply moves the posting to `needs-human`, and the agent files an alert. Neither tries to sign in.
8. **Agent restart.** The agent kills the Outlook Chrome with its other groups. Apply's CDP link drops; apply acquires once more, then moves the posting to `needs-human`.

**A person pauses careers mid-run** (JS-27 to JS-31). `jobs pause careers` (or `CareersApply`) writes an `rt.pauses` row. The claim query skips held careers services, so queued runs stay `pending` and run on resume (mode hold, JS-28). Today a held pulled call ends at claim instead (`pull.ts:126-135`): that stays for the desk, whose pause names come from the call's input. Running applies finish. Cancel stays a separate flag.

**Memory under the floor** (N1). The agent stops claiming. Running jobs finish. Due runs wait in the table and start once memory frees up.

**The door or the box is down for an hour.** The agent cannot claim, so nothing new starts, and runs in flight lose their leases at the next failed renew. Careers waits. Accepted: offline work is the lowest priority (11-29).

**A careers bug floods the queue.** Scan's idem key stops duplicates. Pools cap what runs at once. `jobs pause careers` stops all of it.

## Rules check (Canon `system-design-job-systems`)

| Lines | Met by |
|---|---|
| JS-1 to JS-3 | runs only in `rt.invocations`. Careers cannot write a state and a run in one transaction across schemas; scan re-derives the next run from the posting state, and the key drops a repeat. |
| JS-6 | no new store: N6 is far under one Postgres |
| JS-7 to JS-11 | job specs vs runs; schedules insert runs; send returns an id; a service per kind of work; admission by declared and live resources |
| JS-12 to JS-16 | lease, renew, attempt fence (`JOB_ATTEMPT`, careers writes); the scheduler's advisory lock |
| JS-17 to JS-22 | key posting + stage + `rev`; `submitting` before submit; retry caps per job spec; dead letters in `rt` |
| JS-23 to JS-26 | slot = profile dir; autobrowse profile lock; codes from Gmail, so no job opens `microsoft@uw` |
| JS-27 to JS-31 | `rt.pauses`; careers held at claim, rows stay pending |
| JS-32 to JS-35 | plain rows: each careers run is one job, no journal (JS-35) |
| JS-36, JS-37 | schedule or parent on each run; `AUTOBROWSE_JOB` names the run on each launch |

No line is unmet. These parts do not exist yet and are built in the phases: `rt.services`, door grants, hold at claim, `rt.pauses`, the attempt fence, orphan reaping, the live-count admission, and the careers `submitting` mark.

## Phases

1. **Runtime.** `rt.services` (migration), seeded with every service in `rt.handlers` as `wren` in the same migration, before the door checks it; otherwise wren's own register gets 403 at deploy. Door grants (Caddy: one token per grant, a header naming it) name a namespace; `PULLED` becomes per grant. Hold at claim for careers services. `job_pauses` moves to `rt.pauses` (`ALTER TABLE … SET SCHEMA`), with a `public.job_pauses` view for the old slot during the deploy's hand-over, dropped one deploy later. The `jobs` commands move to the runtime package (`@wren/runtime/cli/jobs`: schedule, unschedule, run, trace, watch, services, and the list of schedules and claim-held names); `wren jobs` composes them and adds its own names (loops, units, launchd, desk calls). Tests: a `careers` token gets 403 on a wren service and the reverse; a service with no row gets 403; a held careers row stays `pending` and runs on resume; a held desk call still ends at claim.
2. **Host agent.** It moves out of `wren/scripts` and gains the `mac` grant, the live-count admission, pools, the memory floor, `JOB_SLOT`, `JOB_ATTEMPT` and orphan reaping. autobrowse exports `profileRoots` and `memoryNow`. `CommandRun` moves onto it first, pool 1 (today `MAX = 2`; its two daily jobs never overlap, and capture needs a Chrome). Tests: a fake Chrome count blocks a claim; a killed agent's child is reaped at restart.
3. **Careers repo.** `wren_automation/careers/`, one copy of the code. A standalone `jobs` bin on the runtime module, with its own login settings (database URL, door token by grant). Schema and login `careers` by its setup script. Its own Google service account. The Sheet data is imported once. Job specs and schedules for the six services. LLM calls go through `@william_jin/models` (headless). autobrowse: `@william_jin/autobrowse` pinned exact (Renovate bumps it), not `@wrenautomation/autobrowse ^0.7.0`; the flow runner takes `engine: "chrome"` (0.8.x refuses `channel`); Node 25 (`node:sqlite`). Each headless run joins the live-view hub (`watchRun`), so William can watch or film a run with no new viewer; the hub starts only when a person opens the run's row. `flows/mailcode.mjs` still drives raw Playwright and stays out of the hub until it moves onto autobrowse. Proof: dry runs (`--dry` exists in prepare and apply), with free memory logged at each claim. Then William's go.
4. **Desk under the agent.** The desk claims its slots from the agent's budget.

The 7 launchd plists and `toggle.sh` are removed in phase 3, once the agent runs careers.

## Risks

- **Apply's Chrome peak.** With codes from Gmail (decided), each apply takes 1 Chrome. With the shared Outlook Chrome (fallback), two applies take 3 (2 + 1 shared). Measured 11-30 (headless, physical footprint): Chrome plus one Greenhouse page 111 MB; a second tab (Workday) adds 130 MB; a second Chrome with the same Workday page is 146 MB. The page is the cost, not the browser, so tabs in one Chrome save about 20 to 35 MB each. That is why apply runs keep their own Chromes, and only Outlook, one profile read by many runs, is shared as tabs.
- **An agent restart kills in-flight runs in every namespace.** They rerun with a new attempt. Deploy the agent when no apply is running.
- **The Sheet's two-way sync loses an edit.** One writer per column. A conflict is logged, never merged.
- **The memory floor is wrong.** Log free memory at each claim for a week, then tune.
- **Per-run Chrome starts are slow on Workday.** Measure in the dry runs. If a start takes over 10 s, a pool may keep its Chrome warm across runs.
- **Prod's Postgres holds William's job answers.** Only the tables in Option 3. Profile facts stay sealed on the Mac.

## Decision log

- 2026-11-30: William: careers is its own system, apart from wren in concept, code and data. One runtime with namespaces, not two queues. Shared `rt` tables are fine, since they are blind to the job's type. Careers has its own tables. The Sheet stays the audit view; a queue UI waits. Headless Claude for all model calls, through the shared LLM interface. Prebuilt résumé variants stay (quality pass: application system session). Nothing turns on until the architecture is sound. Limits are per resource on the host and per topic.
- 2026-11-30: goldfish review: 36 findings (critic 15, reader 15, zoom-out 6), 27 applied, 9 rejected or merged (namespace column dropped with Option 2; Kafka column kept, since William frames this in those terms; the pause and CLI moves kept, as `ALTER … SET SCHEMA` plus a view, so careers needs no wren table). Open: Option 2 (prefix vs column), Option 3 (answers on prod), apply's Chrome peak.
- 2026-11-30: William: Option 3 yes (careers schema on prod, answers included). Apply's Chrome peak: measure in the dry runs and settle the cap there. Option 2: he leans to a column; open.
- 2026-11-30: William: Option 2 is C, `rt.services` (service PK, namespace), set by the operator; the door checks it against the token's grant; names stay global. Security codes: no long-running Outlook Chrome; an on-demand Outlook Chrome that runs share is fleshed out as option c. UW mail forwards to Gmail since 10-30, but code forwarding is untested (apply was off). Open: codes by Gmail (a) or the shared Chrome (c).
- 2026-11-30: William: "a. for sure namespaces and new tables ure. design is sound imo." Build in phases. Codes by Gmail (a). `rt.services` and the new tables, yes. Nothing turns on before the phase 3 dry runs and his go.
- 2026-11-30: Phase 1 build: the standalone `jobs` bin waits for phase 3. It needs its own login settings, and only careers needs it; until then `wren jobs` carries the runtime's commands. `public.job_pauses` view dropped in rt V16, one deploy after V15.
- 2026-11-30: Phase 2 build, changes to the plan above:
  - **Load probe is a CLI, not exports.** `autobrowse load --json` (autobrowse 3a15015) gives the browsers on any `--user-data-dir`, each with its job tag, plus `memoryNow`. The agent runs the CLI, so it pins no autobrowse version (its npm 0.8.4 is 415 commits behind).
  - **Claim caps, not one claim per resource class.** `/rt/claim` takes `caps: {service: n}` (c93fe3df5). A capped service claims in a lane of its own. The agent sums caps within the budget (first pool rotates per claim), so one long poll is safe. A pool capped to 0 while it has free slots makes the poll 5 s, not 25 s (N3).
  - **The agent is a bundle.** `packages/runtime/src/host/install.sh` builds `bin.ts` with esbuild at install and prints the build sha at `ready`. An edit runs only after the next install.
  - **Env names.** `JOB`, `JOB_RUN`, `JOB_SLOT` (from 1), `JOB_ATTEMPT`, `JOB_EVERY`, `JOB_NEXT`, `AUTOBROWSE_JOB=job:<job>/<run>`. The run's input goes to the child on stdin (command-run gave `/dev/null`). The live hub reads `JOB_*` first, `WREN_JOB_*` until command-run goes.
  - **Uses.** A job spec may declare `uses`; an undeclared one holds its pool's `uses`. capture declares 1 Chrome.
  - **Tokens.** The `mac` token (`WREN_MAC_TOKEN`, SSM `/wren/prod/box` for Caddy, the prod env file for the agent) never reaches a child: `childEnv` drops `WREN_MAC_TOKEN`, `WREN_API_TOKEN` and `WREN_CAREERS_TOKEN` from the agent's env and the spec's `env`, and any value equal to the agent's token. Careers children read their `careers` token from careers' own settings file (phase 3), not from the agent.
  - **Reaping.** The state file keeps each run's process group with the leader's start time and command. A live leader must match both; with the leader gone, members of its group are killed (a pid is not reused while its group lives).
- 2026-11-30: Phase 2 swap. A capture by hand ran on the host agent end to end (claim, start, exit 0 in 115 s, finish). `scripts/command-run.mjs`, `deploy/mac/install.sh` and the `command-run` plist are gone. The test found a door bug: a claim whose caller had left still took a row after a wake, so the row waited out a 60 s lease and lost an attempt. Now `take` stops once the caller is gone, and rows claimed after it left go back at once (`release`).
