# Subject dead letters: the same failure, N times, on the same thing

2026-12-01. William: "the tries must be unknown failures, ex if the code fails twice and is healed
right after and fails somewhere else that shouldnt be dlq"; "a general form of the dlq like our
queue should be used". First user: careers (a posting's Prepare, Draft and Apply runs).

## Goal

A job that keeps failing **the same unknown way on the same thing** stops, lands in the dead-letter
queue with its reason, and is not queued again until someone retries it. A known outcome or a short
glitch never counts. A fix that moves the failure elsewhere starts the count over. Anyone (William,
or Claude when a thing is clearly broken) can park a thing in the queue by hand.

## Today

- A dead letter is one invocation (`rt.invocations`) that used up `retry.maxAttempts` and paused
  (`designs/2026-10-11-dead-letters.md`). `wren dlq list|show|retry|kill|drop`.
- Each invocation counts alone. careers sends a new invocation per posting stage and `rev`, so a
  posting that fails on every run never adds up, and a hand requeue starts at try 1.
- careers hides failures in its own `needs-human` status (`jobs/lib.mjs giveUp`), which mixes
  "William must answer" with "this is broken".

## Options

| | Where the count lives | Same-failure rule | Cost |
|---|---|---|---|
| 1. **Subject letters in the runtime** (chosen) | `rt.strikes` per (service, subject) | fingerprint streak | runtime + door + agent + CLI |
| 2. Per-app (careers columns) | `postings` | fingerprint streak | careers only; every next app copies it |
| 3. pg-boss / Graphile Worker | their job table | none (count of tries) | replace the pull path; still write fingerprints |
| 4. Raise `maxAttempts` only | the invocation | none | nothing; does not survive a new invocation |

Ranked by: one DLQ for every job type; the count is correct (same failure only); low risk to the
running queue. Option 1 wins the first two; the third comes from `retry.deadAfter` being opt-in per
job spec (absent = today's behavior).

Patterns taken: Sidekiq's dead set (retry or delete from it), ActiveJob `retry_on`/`discard_on` and
Temporal non-retryable errors (the job classes its failure), Sentry fingerprints (normalized error
grouping), SQS redrive (a cap per queue, and a command to send dead work back).

## Shape

**Subject.** The thing a run works on: a posting key. A sender sets it with the header
`wren-subject: <text>` on `POST /{svc}/{handler}/send` (any send). Stored on `rt.invocations.subject`
(nullable, indexed). No subject = no strikes, today's rules.

**Classes.** A failed run is one of:

| Class | From a host job | From an in-process handler | Counts |
|---|---|---|---|
| ok | exit 0 | returns | resets the streak and total |
| known | exit 65 (`EX_DATAERR`) or a terminal error | `TerminalError` | no; ends now |
| glitch | exit 75 (`EX_TEMPFAIL`) | error with `retryable: "glitch"` | no; backoff, still capped by `maxAttempts` |
| unknown | any other failure, timeout, signal | any other error | yes |

**Fingerprint.** A host job may print `wren:fingerprint <text>` (last one wins) and
`wren:retry-after <seconds>`. Otherwise the fingerprint is the error message normalized: URLs →
`<url>`, UUIDs and hex ≥ 8 → `<id>`, numbers → `<n>`, whitespace collapsed, lowercased, first 200
chars. Same normalization for in-process errors.

**Strikes.** `rt.strikes (service, subject, fingerprint, streak, total, last_error, first_at, last_at)`,
PK (service, subject). On an unknown failure: same fingerprint → `streak + 1`; new fingerprint →
`streak = 1`; `total + 1` either way. On ok → row deleted. Per service: Apply's failures never
touch Prepare's count.

**Dead.** Job spec `retry.deadAfter` (streak, e.g. 3) and `retry.deadTotal` (backstop, default
`3 × deadAfter`). When either is reached, or the invocation runs out of `maxAttempts` while it has a
subject and `deadAfter`, the invocation ends terminally (`killed`, error `dead: <fingerprint>`) and
`rt.dead_subjects` gets an open row: service, subject, fingerprint, why (last error), by
(`runtime` or a person), the last invocation id, at. One open row per (service, subject).

**Hold.** A claim never runs a row whose (service, subject) has an open dead row: it ends
terminally there, like a person's `refuse`, with error `dead subject`. The send itself is accepted
(senders need no change).

**Ledger and notice.** The `DeadLetterFile` loop files open `rt.dead_subjects` rows into
`dead_letters` as `kind = 'subject'` (new column; old rows `invocation`), with the same Discord
notice. `wren dlq list|show` shows both kinds.

**Acts.**
- `wren dlq park <service> <subject> "why"`: opens a dead row by hand (by = the user). Claude uses it
  when a thing is clearly broken.
- `wren dlq retry <id>` on a subject letter: closes the dead row, deletes its strikes, and re-sends
  the last invocation's input (new id, idem `retry:<letter id>`), unless `--release-only`.
- `wren dlq drop <id>`: closes the dead row and the letter; nothing re-sent.
- Door: `GET /rt/dead?service=<prefix>` (open subject rows, the grant's services only),
  `POST /rt/dead` `{service, subject, why}` (park), for apps that mirror the state.

**Agent.** `finish` body gains `class` (`known|glitch|unknown`), `fingerprint`, `retryAfterMs`,
read from the exit code and the `wren:` lines in the tail. The door's `/rt/finish` passes them to
`store.finish`.

## careers

- scan sends `wren-subject: <posting key>`. jobs.json: Prepare, Draft, Apply get
  `deadAfter: 3`; `maxAttempts` raised to `deadTotal` so the subject rule decides.
- Exit codes: FLAKY → 75; a posting-level known stop (closed, needs your answer) stays a status
  write + exit 0; anything else exits 1 with a `wren:fingerprint`.
- `giveUp` (needs-human on the last try) goes: the DLQ holds it now.
- Ashby spam flag: not sent, so release the submitting mark without a `rev` bump, print
  `wren:fingerprint ats spam flag` and `wren:retry-after 1800`, exit 1. Three in a row → dead.
- scan mirrors `GET /rt/dead?service=Careers` each pass: an open dead row → posting `dead` (notes =
  why, `dead_from` = the status it left); a closed one → back to `dead_from`, so scan sends it again.
  The Sheet shows `dead` and the why.

## Risks

- **Fingerprint too fine** (an id the normalizer misses): never dies until `deadTotal`. Backstop.
- **Fingerprint too coarse** (two causes, one text): dies one fix early. A person retries.
- **Agent and runtime deploy order**: the new `finish` fields are optional; an old agent sends none
  and every failure is unknown with the message fingerprint, which is today's behavior plus strikes.

## Order

1. Runtime: migration (subject, strikes, dead_subjects), door header, finish rules, claim hold,
   door `/rt/dead`, agent classes. Tests in `packages/runtime`.
2. Core and CLI: `dead_letters.kind`, loop files subject rows, `wren dlq park|retry|drop` for them.
3. Deploy runtime + agent; careers switches (`wren-subject`, jobs.json, exit codes, mirror).

## Build notes

2026-12-01, steps 1 and 2 built. Where the code differs from the text above, or the text left it open:

- **Migrations.** rt V17 (`packages/runtime/src/pg/schema.ts`): `rt.invocations.subject` + partial index, `rt.strikes`, `rt.dead_subjects` (identity `id`, partial unique index on open (service, subject)). Main 0413: `dead_letters.kind`, `service`, `subject`, `fingerprint`.
- **Opt-in.** Strikes and dead rows only when the run has a subject and its `retry.deadAfter` is a whole number ≥ 1. An ok run deletes its subject's strikes whatever the policy: the agent's exit-0 finish carries no `retry`.
- **Header.** The door reads `wren-subject` on any call, not only `/send`. It also stays in the run's headers.
- **Hold.** `load()` returns `dead`; the pull claim, `runTurn` and `remoteTurn` end such a run with `dead subject`. The dispatcher has no claim of its own.
- **Dead end.** `killed`, error `{message: "dead: <fingerprint>", code: 500}`. A glitch that uses up `maxAttempts` dies too (subject and `deadAfter` set).
- **Finish body.** `class` (`known|glitch|unknown`), `fingerprint`, `retryAfterMs`; `known` = `terminal`. Bad values answer 400. A host's `wren:fingerprint` is trimmed and cut at 200, not normalized. The agent sees `wren:` lines only in the last 4,000 chars of output.
- **Door `/rt/dead`.** The grant check is `mayCall` (the grant's namespaces): the app that mirrors is a sender, not a puller. `POST` sets `by` to the grant's name (`door` without grants). Prefix match is `starts_with`.
- **Letter handle.** `dead_letters.invocation_id` is NOT NULL and unique, and a parked subject has no run, so a subject letter's handle is `dead:<rt.dead_subjects id>`. One letter per death, never reopened, so `retry:<letter id>` stays unique.
- **Acts.** `kill` on a subject letter is refused (the run already ended). `drop` keeps the strikes, as written: the next same failure on that subject dies at once. `retry` with no last run (parked by hand) sends nothing. `park` files its letter at once; the loop tells Discord on its next pass.
- **Child sends** (`ctx.serviceSendClient`) carry no subject. Only the door header sets one.
- **`submit`** sends `run_at` as ISO text: the main db's client (`wren dlq retry`) sends no `Date`.


2026-12-02, step 3 live (careers 8e983f6, b1a9dab; host agent rebuilt at ae8612119):

- **Host agent build.** The agent runs `packages/runtime/dist/host-agent.mjs`; a restart alone keeps the old bundle. Run `packages/runtime/src/host/install.sh` after a runtime change.
- **Fingerprint.** With none printed, the agent's fallback is the last output line: after an uncaught error, a stack frame. careers prints its own, normalized like the runtime's rule.
- **Notes.** The mirror puts the why above the old notes (`--- before dead ---`) and strips it on the way back: draft reads its `Q:` lines from notes.
- **Proof.** Parked `greenhouse:8170944` via `POST /rt/dead` → scan set `dead`; `prod-wren.mjs dlq drop` → scan set `ready` at a new rev, notes whole.
