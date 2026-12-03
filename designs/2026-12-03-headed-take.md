# Headed queue: careers work that a headed Claude session pulls

Status: draft, 2026-12-03. Owner: William.

## Goal

Some careers work needs a live page and judgment: a mail next step with no script, or a run that stopped on what no script can solve. That work goes to its own queue partition. A headed Claude Code session that William opens pulls it, works it in a headed autobrowse browser, submits, and ends it through the door. William watches; Claude does the work.

## Shape

- **Partition.** A new pulled service `CareersHeaded`. No host pool lists it (`wren/deploy/mac/host-agent.json`), so the host never claims it. Its runs wait in the door until a headed worker pulls them.
- **Workers.** No fixed pool. A Claude session runs `autobrowse take careers` when William opens one. It claims over the normal `/rt/claim` (`wren/packages/runtime/src/pg/pull.ts`) with `services: ["CareersHeaded"]`, `max: 1`. Pull only, never pushed.
- **Namespace.** `CareersHeaded` gets a row in namespace `careers` (`wren jobs services add CareersHeaded --namespace careers`). The `mac` grant pulls `namespace:careers` and the `careers` grant sends to it (`wren/apps/worker/src/rt.ts:91-93`). The take registers handler `run` on each start, as the host does.
- **Token.** The take reads `WREN_MAC_TOKEN` as `host/bin.ts:21-25` does and reuses autobrowse `doorHttp` (`autobrowse/src/app/door-pull.ts`). It is a second worker on the same machine. Trade-off: a scoped grant would limit it to `CareersHeaded`; not worth the code now.
- **Browser.** For each run it takes, autobrowse opens a headed explore session (`autobrowse/src/explore/server.ts`) with the careers profile, human pace and captcha solving, at the run's URL. The session's owner is the Claude session.
- **Lock.** The run is leased to that worker. The take process renews every 15 s (`/rt/renew`; lease 60 s) between opening explore and its end, and closes the session on 409 or 403. It saves `id` and `attempt` to a state file for the later `release` and `finish` calls. New door op `/rt/release` calls `store.release(id, attempt, 0)`: back to the headed queue, no failure counted. Session gone: the lease lapses (no failure, `store.ts:132-133`) and the next headed worker can claim it. The host never claims it (`host/agent.ts:429-452`). The explore session starts with hold, so a long pause does not close it.
- **Context.** `take` prints the run's input: the kind, the link, why it is here, the mail id and the posting key, plus the posting's notes. Claude reads the bank with a lookup command and saves new approved answers with `careers/tools/answer.mjs`.
- **End.** `take finish done|stopped "<why>"` runs `node careers/jobs/headed-finish.mjs` with the run's input, then finishes the run on the door. The careers script does the kind's writes: a task through the finisher moved out of `jobs/task-mail.mjs` (`task_runs`, `mail_events.action`, the posting by `advance`); an apply through a headed finisher that fences on `rev` (`finishApply` needs `status = 'submitting'`, `careers/store.mjs:80-82`) and shares the `applications` insert. Claude never writes a row by hand.

## What goes in

The headed queue holds only work where William must chat with and steer the session (William, 12-03). A run that needs only exploration (a portal or site with no flow) goes to the unattended queue as an agent task (`CareersAgentTask`, autobrowse `designs/2026-12-01-agent-task.md`). It runs headless in a host pool, and William does not watch it.

Two tiers, both queued by the sweep, which retries a failed send (as `read-mail.mjs:68-75`):
1. A first stop goes to `CareersAgentTask`: a task mail at `task: stopped` (this includes a mail whose portal has no flow, `task-mail.mjs:72`), or an apply posting at `needs-human`. Idem `agent:<mail id>` or `agent:<posting key>:<rev>`.
2. An agent task that ends `needs-human` (its `cmd human` ask got no answer, or only William can go on) goes to `CareersHeaded`. Idem `headed:<mail id>` or `headed:<posting key>:<rev>`.

A `review` task mail (sender not verified) stays out of both.

Assessments stay as today: the Workday task flow ends them as `assessment` and never opens them, so routing never sends one. No code check is added for them.

## Kept as is

- Unattended runs, their pools and their checks (`claimsUS`, the `submitting` mark) do not change.
- A take of a portal task whose earlier run may have clicked Submit: the run's input carries the earlier outcome, and Claude checks the portal before it acts.

## Build order

0. Namespace row for `CareersHeaded`; `/rt/release` in `pg/pull.ts`.
1. autobrowse `take` CLI: register, claim, open explore (hold), renew in process, state file, `release`, `finish`.
2. careers: move the task finisher into a module; a headed apply finisher; `jobs/headed-finish.mjs`.
3. careers: the sweep that queues stopped runs.
4. Hub: the headed queue count in "need you".
5. The agent tier (below).

## The agent tier

- **wren.** A pool in `deploy/mac/host-agent.json`: `CareersAgentTask`, size 1, `uses: {chrome: 1, claude: 1}`. `LOCKED` gains it (`apps/worker/src/rt.ts:96`). A namespace row in `careers`.
- **careers spec.** `CareersAgentTask` in `jobs.json` runs `node jobs/agent-task.mjs`, timeout 60 min. The script builds the task, runs `autobrowse task --site <site>` as a child, reads its result and writes the end through the same finishers as the headed tier. careers owns its writes, so wren needs no result or `JOB_KEY` change.
- **Site.** The site profile is the job site (`ripplematch`, `workday-hpe`), so a sign-up made once stays in that profile.
- **Answers.** The task's Claude session may run `node <careers>/tools/answer.mjs --bank` and a draft command for a question the bank lacks (the `draft.mjs ask` path that `task-mail.mjs` uses). autobrowse `task` gains `tools.commands`: Bash prefixes added to `--allowedTools` and named in the prompt. It never types a value from its own judgment.
- **Ends.** `done` only after it reads a success page. `needs-human` → the headed tier. `failed` → stopped, with the why. The output holds the site's field notes (labels, kinds, options, sign-in path, success page) under `$STATE/agent/<site>/`, as input for a later compile (`careers/designs/2026-12-01-flow-compile.md`).

## Options considered

| | Take by id, Claude session holds (A) | Host holds, Claude feeds data (E) | Headed partition (this doc) |
|---|---|---|---|
| Race with host | yes, needs a new route | none | none: host never claims it |
| Dead session | unattended retry, strike | none | lease lapses, back to headed queue |
| Claude drives the page | yes | no | yes |
| New door code | route + token | none | one op (`release`) |

The Fable review of A (2026-12-03) found the race, the dead-holder retry and the token problem. The partition removes all three.

## Decision log

- 2026-12-03: William picked a take inside the existing run abstraction over peers tasks.
- 2026-12-03: Fable review of A: 5 Blockers, 8 Majors. A replaced. careers f324c7a (`answer.mjs`) kept as the answer tool.
- 2026-12-03: Fable short review of the partition: 3 Blockers (no release op, no namespace row, `finishApply` fence), 6 Majors; all applied. Rule 1 (mail next steps) folded into stopped runs.
- 2026-12-03: William: a separate partition that headed workers poll, no dedicated pool; Claude submits, William watches; a stopped run goes to the headed queue, a take locks it, `release` returns it; no code guard for assessments, lean code.
- 2026-12-03: William: the headed queue only holds work he must chat with and steer; a run that needs only exploration goes to the unattended queue as an agent task (CarGurus RippleMatch: "i don't want to police it"). Two tiers: agent task first, headed after its `needs-human`.
- 2026-12-03: Built. wren 3a789b6f3 (`/rt/release`), 3b93d8e (`LOCKED` gains `CareersAgentTask`), 7285df0ae (the host pool); prod `rt.services` rows for both services in `careers`. autobrowse cd2dfdd (`take`, `task` `tools.commands`). careers ac08b56. Changes from the doc, each with its why:
  - The apply finisher fences on `sent = <tier>:<key>:<rev>`, not on `rev`: `answer.mjs` bumps `rev` mid-take.
  - `sent` ends: `headed stopped`, `agent stopped` (the headed tier takes it), `agent failed` (no tier takes it). A task stop's why starts `headed:`, `agent:` or `agent failed:`, so the sweep reads the tier from `mail_events.action`.
  - `take finish` sends done and stopped to the door as a value, not a failure: the careers script already wrote the end.
  - Headed profiles live in `$STATE/profiles-headed`: never an apply slot's.
  - `applications.via` stays `pipeline`: one row per posting, whichever tier sent it.
  - The agent tier runs the checkout CLI (`AUTOBROWSE_BIN`, default `~/.local/bin/autobrowse`): `tools.commands` is not in the npm pin.
  - Sign-up is not built. autobrowse has no mail token for the school address, and Workday uses `$STATE/workday-password`. Rule: no stored login → `needs-human`. `verify-link` and `tools.signup` dropped.
  - Tier 1 holds on the existing switches: task mails on `CAREERS_TASKS`, postings on `CAREERS_SUBMIT` and `CAREERS_APPLY`. Tier 2 always sends: William picks the take.
  - Agent `needs-human` and budget both go to the headed tier; agent `failed` is William's.
  - The take's explore site is `input.site`, else `input.ats`.
  - Agent budget 40 min plus a 10 min human wait.
  - The hub chip `needHeaded` comes first in "need you".
  - Not wired: `sweepStopped` in `read-mail.mjs`. That is the go-live. Its first pass would queue about 265 `needs-human` postings and about 9 stopped mails.
  - Open: an agent or headed run that goes dead (strikes out) shows nowhere.
