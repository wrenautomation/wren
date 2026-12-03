# Headed take: a Claude session works one queued run

Status: draft, 2026-12-03. Owner: William.

## Goal

A Claude Code session that William opens can take one careers run as a temporary outside worker. It works the run in a headed browser with William, then ends the run through the normal door finish. All writes stay in the job script.

First use: Ramp `ashby:fcf118cc-…` (status `needs-answer`, a CareersApply run). Ramp's CodeSignal row (`assessment`) is out of scope: William takes assessments himself.

## Today

- The host agent (`wren/packages/runtime/src/host/agent.ts`) claims runs over `/rt/claim {services, caps}` (`pg/pull.ts`). It cannot claim one row by id.
- A lease is fenced by `(id, attempt)` (`pg/store.ts` `claim`, `renew` = `rt.fence`, `release`, `finish`). Any caller with a grant for the service can renew and finish a row it holds.
- The host renews each lease on a timer, kills the job's group at `timeoutMin`, and finishes with the exit code (`failureOf`: 0 done, 65 known, 75 glitch).
- Job scripts (`careers/jobs/apply-one.mjs`, `careers/jobs/task-mail.mjs`) do every write: the `submitting` mark (submit at most once), `claimsUS` checks, proof, `postings`, `task_runs`, `mail_events`.
- They stop and never guess on a field only William can answer (`williamOnly`, `NeedsHuman`). A stopped run ends; the posting goes to `needs-answer` or `needs-human`, or the task to `task: stop`.
- `task_runs` "Once": any row for the mail ends a new run with no write.
- Browsers: `careers/apply.mjs` `runner()` builds an autobrowse `flowRunner`, headless by default, shown in the Autobrowse Live hub (`headedView: "live"`). A Chrome window needs `CAREERS_WINDOWS=on` because a window can take the front.
- Explore sessions (`autobrowse/src/explore/server.ts`) are driven by a Claude Code session. They know their owner (`owner.session`, `owner.alive()`), close 3 min after the owner is gone (`explore/lease.ts`), and carry person steps: Pause, Resume, panel notes (`waitNote`), `cmd human`.

## Design

One command, run from the Claude session:

```
autobrowse take <careers key | mail id | run id>
```

1. **Find or make the run.** A pending run for the key: take it. None (the row is `needs-answer`, a task stopped): queue a fresh run with idempotency key `<job key>:take<n>`.
2. **Lease it.** New door route `POST /rt/take {id}`: lease that one row to the caller if it is `pending` (or `running` with a lapsed lease), same fencing as `claim`. Else 409 with who holds it. The host can no longer claim it.
3. **Run the job script in a holder process.** `take` starts the job's own argv (from `careers/jobs.json`) as a detached child, with `TAKE=1`, the run's input and an explore session it opened. The holder renews the lease, applies its own limit (60 min), and finishes with the exit code, as the host does.
4. **Fill from the bank.** The script runs as today in the explore session's browser (connect over CDP instead of a new launch).
5. **Hand over at a stop.** With `TAKE=1`, a stop does not end the run. The script raises `cmd human` with the field list and why, then waits for `continue` (or `give up <why>`) from the owning Claude session.
6. **Claude and William fill the gap** in the headed session. Claude may type answers, attach files and talk with William on the panel or in the terminal. Claude never clicks the final Submit and never writes a database row.
7. **Continue.** The script reads every field again, runs `claimsUS`, sets the `submitting` mark, submits, checks the proof and writes, exactly as an unattended run.
8. **End.** The holder finishes the run on the door. Owner gone for 3 min, or `give up`: the run is released with no strike, back to its status before the take.

Other details:

- Once rule: a take run may pass a `stopped` `task_runs` row. It never passes `submitting` or `done`.
- Chrome count: the explore browser counts in `autobrowse load`, so the host claims one fewer Chrome run while a take is open.
- Hub: the run shows as held by `take:<claude session>`.
- Window: the session shows in the Live hub, never a front Chrome window, unless the site needs one (Lever).

## Options

| | A. Take + script hand-over (this doc) | B. Take, Claude drives the page, then `take finish` | C. Peers task per stop |
|---|---|---|---|
| Who fills | bank first, Claude only the gap | Claude, all fields | Claude, all fields |
| Writes and safety checks | script, unchanged | `take finish` runs the proof and writes; no `claimsUS` on Claude's typing; no submitting mark unless rebuilt | none unless rebuilt |
| Fits the run queue | yes | yes | no, a second queue |
| Build | door route, holder, explore CDP connect, pause hook in two flows | door route, holder, finish command | peers plumbing |

Ranking: correct writes first, then fit with the run queue, then least new code. A wins on the first two.

## Non-goals

- Assessments (CodeSignal, HackerRank). Never taken by this path.
- A worker pool of Claude sessions. One take at a time, started by William.
- Changing unattended runs. Without `TAKE=1` the scripts behave as today.

## Risks

- The explore browser must use the same profile as the apply slot (sign-in, cookies). A wrong profile signs in again or fails.
- A held lease with a dead holder: the door lease lapses and the host claims the row again. The `submitting` mark makes that safe.
- The pause hook must fire only at the points where an unattended run stops; a pause elsewhere would change unattended behaviour.

## Review result: option E (recommended)

The Fable review (2026-12-03) found that A cannot work as written:
- Flows fill only from bank data. A value typed on the page reads as open again after a resume (`careers/flows/form.mjs:98-100`, `flows/workday-task.mjs:66,77,109`).
- `needs-answer` rows queue CareersDraft, not CareersApply (`jobs/scan-postings.mjs:20`).
- A queue-then-take loses to the host's woken claim (`pg/store.ts:586`).
- A dead holder hands the run to an unattended retry.
- The holder would need the pull token that the host keeps from children (`host/agent.ts:63-76`).

E: the host holds a take run; Claude's answers arrive as data.
1. D (built, careers f324c7a): `node tools/answer.mjs <key> [draft id] [--text ...]` sets `use = yes` and bumps `rev`. Draft and Apply then run unattended.
2. `CareersTake` spec in `careers/jobs.json`: the `apply-one` argv, `env TAKE=1`, `timeoutMin 60`, `maxAttempts 1`. The host claims, renews and finishes it. No door change.
3. `careers take <key>` sets `postings.take_until` and sends `{job: "CareersTake", key, rev}`, idem `<key>:take:<rev>`. Scan and `draft-one` skip a row with a live `take_until`.
4. Under `TAKE`, a "no answer" stop in `form.mjs` and `workday-task.mjs` becomes a wait. The hub shows the open list. The run polls `bankFor` and `match` until nothing is open, or until a give-up row (exit 65, `rev` bump).
5. The Claude session reads the open list, asks William, and writes answers with `answer.mjs`. William does page-only steps (captcha, signature) in the Live hub. Claude does not drive the page.
6. After the wait: restart `clockWatch`, then mark, submit, proof and writes as usual. Lift the 20 min hang limit under `TAKE`. Check the Ashby board gate under `TAKE`.
7. Task takes: first store a stop after the click as `unconfirmed`, so a take never passes a sent task.

Trade-off against William's first framing: the host holds the lease, not the Claude session, and Claude feeds data instead of clicking. Gain: every write and guard stays in the script, and no second claimer exists.

## Decision log

- 2026-12-03: William picked a take into the existing run abstraction over peers tasks ("fit our existing abstraction"). Autobrowse opens the session; the Claude session holds the job.
- 2026-12-03: Fable review: 5 Blockers, 8 Majors, all checked against the code (form.mjs:100, scan-postings.mjs:20, agent.ts:220, store.ts:586 confirmed). A replaced by E. Step D built (careers f324c7a). Open: William's call on E (Claude feeds data, host holds the lease) against A.
