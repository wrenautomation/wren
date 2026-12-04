# Queue health: checks and alerts for the careers queue

Status: building (2026-12-04). Owner: William.

## Goal

William learns within 10 minutes when the careers queue stops doing its work, and learns again when it recovers. Each alert names the check, the number and the normal number.

## Non-goals

- No dashboards or time-series store. The numbers come from data that exists: the host agent log, `host.json`, `rt.invocations`, careers `postings` and `applications`.
- No automatic fixes. An alert tells; William or a session acts.
- No health traffic through the queue. A check is never a queue job, and an alert never goes through the door (William 12-04: "if the queue is unhealthy that doesn't make sense").

## Design

### Where the checks run

| Checker | Runs | Catches |
|---|---|---|
| `packages/runtime/src/host/health-bin.ts` on the Mac | launchd `com.wrenautomation.queue-health`, every 5 min, its own process | everything below the line "Mac" |
| `scripts/runtime-lag-check.mjs` in GitHub Actions | hourly (exists) | the Mac is off, asleep, or its agent and checker are both dead |

The Mac checker reads files and Postgres directly (`WREN_DATABASE_URL`, `CAREERS_DATABASE_URL`). It posts to Discord (`WREN_DISCORD_WEBHOOK_URL`, the channel the lag check uses) with a mention of `WREN_DISCORD_PING_USER_ID`, so the phone gets a push.

### Checks (Mac)

Each check is ok, fail, or skip (no data, or William paused the queue in the hub).

| Check | Signal | Fails when |
|---|---|---|
| agent | age of `host.json` `updatedAt` (written every 30 s) | over 3 min |
| claiming | oldest due row of a light service (`CareersScan`, `CareersSheetSync`, `CareersMail`; `uses: {}`, so the CPU gate never holds them) | over 30 min; skip while paused by William |
| progress | per backlog service (`CareersApply`, `CareersDraft`, `CareersPrepare`, `CareersAgentTask`): a row due for 2 h, and no run finished in 2 h | both true; skip while paused |
| fails | per job, ends in the last 60 min (host log) with exit code not 0 or 75, or a signal | at least 10 ends, 3 bad, and 20% bad |
| site | per `postings.site`, the last 20 end states in 7 days: `applied` and later against `needs-human`/`dead` | at least 10, and half or more bad; an open site closes under 35% |
| databases | each query | does not answer |

Exit 75 (try later) and holds for answers are not failures. `CareersHeaded` is not a Mac pool: its rows wait for William by design. Backlog services get no wait check: 48 queued applies at about 25 an hour wait 2 h by design. A stalled backlog shows as no progress.

Not alerts, printed with `--print`: run time p50 and p90 per job and site, the share of the last hour the CPU gate held runs.

### Why these lines (replay of 12-01 to 12-04)

- Run time against a baseline fired 49 to 59 times in 2 days at 2× or 3×, per job or per site. Runs mix quick no-work exits with full runs, so the p50 of 20 flips. Dropped as an alert.
- Fails at 20% with 5 ends fired 8 times in 3 days, 5 of them 1 or 2 failures. With 10 ends and 3 bad: 3 fires, all real bursts (Draft 24/101 and 19/91, Apply 9/22).
- Wait over 2 h on every Mac service fired 14 times in 3 days: backlog by design. Light wait over 30 min and no progress in 2 h each fired once, together: the stall on 12-03, 18:44 to 22:00 Toronto.
- Site, 7 days: iCIMS 74% bad (167 of 227), the others 10 to 18%. iCIMS fails at once; that is a real fault.

### Check (GitHub, hourly)

- **Mac silent:** a light service row due for over 90 min. It covers the Mac off or asleep, and the agent and checker both dead. A hub pause over 90 min also trips it; the message says so. The CI job cannot read the hub pause.
- The late-row check (15 min) skips `Careers*` services: the Mac backlog waits by design, and `CareersHeaded` waits for William. Mac silent covers them.

### Alerts

- One message when a check turns fail, one when it turns ok. No repeats. A skipped check (paused, or its database down) keeps its last state: no "OK again" on a blip. State: `~/.local/state/queue-health/open.json`.
- The message names the check, the number, the normal number, and where to look (log path or command).
- A failed Discord post exits 1. launchd logs it to `~/Library/Logs/wren/queue-health.log`. The GitHub check fails its run, and GitHub mails William.

## Options

- **SQL and log checks, no new store (picked):** the data exists. No new service on a 16 GB Mac that already hits its load limit.
- Prometheus, Grafana, Alertmanager: standard graphs and alert rules; 3 more services, and a copy of data Postgres holds.
- Uptime Kuma or Healthchecks: liveness only; misses wait, run time and per-site failures.
- Alert path, ntfy on the RackNerd VPS: self-hosted push; a new service, DNS record and app. William picked the Discord webhook that exists (12-04).

## Risks

- Baselines drift as sites change. The run-time check compares to the 7 days before, so a slow week becomes normal. Trade-off taken: fewer false alarms.
- The Mac checker and the agent die together if the Mac sleeps. The GitHub check covers that, within an hour.
- Discord down: no alert. Accepted.

## Build order

1. `packages/runtime/src/host/health.ts` (rules, no I/O) and `health-bin.ts` (reads, posts, `--print`), with tests.
2. `packages/runtime/src/host/health-install.sh`: bundle and launchd plist, every 5 min.
3. `runtime-lag-check.mjs`: skip `CareersHeaded`; add Mac silent.
4. Later: adaptive concurrency for the host (limits from run time), once the per-job and per-site baselines exist.

## Decision log

- 2026-12-04: William picked option A (checks over existing data) and the Discord webhook over ntfy. Health never rides the queue.
- 2026-12-04: Build findings. The lag check skips all `Careers*` rows, not only `CareersHeaded`: at 15 min it also caught the Mac backlog. `CareersAgentTask` (CPU gated) joins the progress check, as the lag check no longer covers it. Site uses the last 20 by `updated_at`, which sheet sync and mail also move; the status is still the end state. First live run: iCIMS 18/20, greenhouse 10/20 (6 "no option for Ontario/Alberta" today), workday 10/20. An open site closes under 35%, so a site at 10 of 20 does not flap.
