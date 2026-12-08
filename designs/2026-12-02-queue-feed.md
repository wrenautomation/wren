# Queue feed: host load check, hold reasons and the queue in the hub

Status: approved by William 2026-12-02 (own load check, status line, next 5, full queue on expand). Rewritten after the goldfish review (decision log). Step 1 (wren: CPU gate, `host/feed.ts`) built 2026-12-02, not installed. Steps 2-3 not built.

## Problem

On 2026-12-02 the careers queue stopped sending for over 40 minutes and nothing on screen said why.

- The host agent (`packages/runtime/src/host/agent.ts`) runs `autobrowse load --json` before each claim (`host/bin.ts` `load`), with a 20 s limit.
- At a 1-minute load average of ~38 on 10 cores, the CLI start alone took 13–18 s. The probe timed out on most 30 s agent turns. Each timeout logs `load probe failed: no claim` and claims nothing.
- The timeout acted as a load brake by accident. The brake is right (runs took 3–14 min each under that load), but nobody can see it.
- The autobrowse hub shows running runs only. Holds (Ashby board wait, Lever idle window, tier A résumé hold, Mac busy) live in logs.

Terms: the hub is the per-user Rust app `autobrowse/native/overlay/src/hub_mac.rs` with its page `assets/live-view/hub.html`. `src/browser/live-hub.ts` is each session's socket client to it. The door is the wren runtime API that the agent claims runs from. The scan is `careers/jobs/scan-postings.mjs`, a one-shot job the agent claims each minute (pool `CareersScan`, `careers/jobs.json`).

Words: **paused** = the machine claims nothing (host). **held** = one queue item waits (careers). **queue** = the scan's `rows` (statuses todo to submitting), in the scan's `ORDER BY`.

## Goal

1. The host agent pauses on CPU load on purpose and says why.
2. The hub shows: the host line (running, or paused and why), the careers status, the next 5 items with each hold, and on expand the whole queue.
3. The hub page gets changes by push. The hub checks the feeds folder once a second (the `settings.json` pattern) and pushes a change to the page. No 60 s poll. With no change it costs one `stat` a second.
4. The queue shows up sparsely in the split-view timelapse (William 2026-12-02).

## Non-goals

- No remote view (phone, web). The feed is local to this Mac.
- No queue control from the hub (reorder, skip, send now). Read-only in v1.
- autobrowse learns no careers or wren concepts: it shows feeds, nothing more.
- No npm release of autobrowse. The agent runs the checkout shim (`~/.local/bin/autobrowse` → `autobrowse/bin/autobrowse`), and careers imports nothing new.

## Design

### 1. CPU gate before the probe (wren host agent)

The agent reads `os.loadavg()[0]` (1-minute) and `os.cpus().length` each turn, before the probe.

- Pause at `load1 > budget.loadPerCore × cores` (default 2.0, so 20 on 10 cores).
- Resume at `load1 < budget.resumePerCore × cores` (default 1.6, so 16). Between the two, keep the last state. The 1-minute average lags a claim burst, so one threshold would flap.
- While paused: no probe, no Chrome or Claude pool claims, `why: "Mac busy: load 38 (limit 20)"`.
- Pools with `uses: {}` (scan, intake, mail, Sheet sync) still claim while paused. They are small Node jobs and need no browser list. Trade-off: they claim with no memory check while paused.
- `admit()` stays pure. The agent passes `cpu: { load1, cores, paused }` in with the probes. Tests sit in `admission.test.ts` beside the memory gate.

**12-08: load now plus reservations.** The 1-minute average lagged a burst: on 12-08 at 01:33 it read 7, the agent claimed about 6 Chrome jobs in 12 s, and the average rose 15 → 34 → 61 → 131 in two minutes. The gate paused at 34. Faster polling would not help: claims already ran every 1 to 5 s. The fix (`admission.ts`):

- **Load now.** The kernel folds the run queue into `load1` every 5 s with a known weight (e^(−5/60)). Two samples decode the run queue at that tick (`instantLoad`). One snapshot is noisy (23, then 4), so the gate averages them over 15 s (`fastLoad`). A 1 s sampler reads it; over the pause line it drops the open claim at once.
- **Reservations.** A heavy run counts its start cost for 20 s after its claim (`reservedLoad`). The cost comes from declared use: 1 for the job's node process, 6 per Chrome, 2 per claude session (`LOAD_COST`, `budget.loadCost` overrides). Source: the 12-08 burst, about 7 per heavy start in its first 10 s.
- **Headroom caps.** The gate load is load now plus reserved. Heavy pool caps fit `pause − gate load`, so one claim cannot start a burst. `uses: {}` pools cost 0 and claim as before.
- Auto load (§7) still reads the 1-minute average: it counts sustained crossings.
- Considered: an optimistic recheck as each run starts, with a few ms of offset. Rejected: a start does not raise the load for 2 to 10 s, so runs ms apart all read the same "fine" value. One loop decides every start, so there is no race between processes to lock against.

Below the limit, the probe stays `autobrowse load --json`. If a timing below the limit still shows slow starts, add a `load` fast path to the shim (like `cmd` and `stop`, `bin/autobrowse:5-16`).

Options considered for the probe:

| | How | Verdict |
|---|---|---|
| A | Long-lived `autobrowse load --every <s>` child | Rejected: needs a supervisor, a stale rule, a first-line grace, and `idleSec` moved into the child. The CPU check removes the need. |
| B | Import `loadNow()` from autobrowse | Rejected: runtime takes a dependency on autobrowse. |
| C | Re-implement in wren | Rejected: two copies of the job-tag logic. |
| D | CPU check first, CLI probe below it; shim fast path if timing says so | **Chosen**. No new process, no new dependency. |

### 2. Feed files (the interface)

Options:

| | Transport | For | Against |
|---|---|---|---|
| A | Atomic JSON files in one folder; the hub stats them | No server; survives restarts; any language | Local only |
| B | Host agent serves SSE; careers posts to it | Push stream | New server; careers feed dies with the agent |
| C | Through the door (prod DB) | Remote view | Round trips for local data; the door has no route that lists pending runs |
| D | A local pub/sub broker | General | Too much for two producers and one viewer |

Choice: **A**. Priorities: local reliability, no new server, autobrowse stays generic.

Folder: `~/.local/state/feeds/`, fixed (no env override; tests pass a folder). One file per producer, `<source>.json`, all items in it.

```jsonc
// host.json
{ "v": 1, "source": "host", "label": "Host", "updatedAt": "…", "everySec": 30,
  "status": { "state": "running" | "paused", "why": "Mac busy: load 38 (limit 20)" },
  "runs": { "CareersApply": 3, "CareersScan": 1 } }          // run count per service
// careers.json
{ "v": 1, "source": "careers", "label": "Careers queue", "updatedAt": "…", "everySec": 60,
  "status": { "gated": 12, "tuning": 3, "held": 4, "board": 9, "sent": 5 },   // the scan's counts
  "items": [ { "id": "greenhouse:8333122", "title": "Stripe", "sub": "ML Engineer Intern · Greenhouse",
               "state": "queued" | "held" | "submitting" | "todo",
               "hold": { "why": "Ashby board wait", "until": "2026-12-02T14:41:00Z" } } ] }
```

Rules:

- Write `<file>.tmp`, then `rename` (host: `writeState`, `host/reap.ts`). A reader never sees half a file.
- Each producer writes once per turn or pass. No coalescing, no timer. `updatedAt` is the heartbeat.
- The hub calls a feed stale at `now − updatedAt > 3 × everySec`.
- A producer owns its file only. Careers knows no load and no run ids; the host knows no queue.
- Producers run `mkdir -p` on the folder. A missing folder shows as no feeds.
- `v`: the hub shows a feed only if it knows the `v`. Else one line "feed v2: update autobrowse".
- `--dry` scans write nothing.

`hold.until` per hold:

| Hold | `why` | `until` |
|---|---|---|
| Ashby board wait | "Waiting: spacing applications to this company" | latest `applied_at` on the board + `CAREERS_ASHBY_GAP_MIN`, when no row on the board is queued, taken this pass or `submitting`; else null |
| Lever window | "Waiting for an idle Mac (Lever)" | null |
| Tier A résumé | "Waiting for a tailored résumé" | null |
| Go gate | "Waiting for approval" | null |
| Tier gate (`CAREERS_APPLY_TIER`) | "Waiting: only tier A applies now" | null |
| Apply paused | "Applying is paused" | null |

`hold.you`: true when only William can clear the hold (Go gate, "Waiting for answers: …"). The hub shows those reasons in the accent with a warn mark, in the row and the open detail. Other holds stay grey.

Optional, additive (`v` stays 1): `labels`, one display word per status key (`sent` "in line", `gated` "waiting for approval", `tuning` "waiting for a résumé", `held` "waiting for an idle Mac", `board` "spaced per company", `lost` "need a check", `paused` "paused"); the hub shows `labels[k] ?? k`. Per item `url`: the posting link; the hub links a row only when it is set. Display fields for the hub (12-04): `ordered: false` shows one list with no place numbers or Up next/Later (a review or answers feed); `unit: [one, many]` names the items in the head and the filter box ("Filter questions"; default job, jobs); `labels.title`, `labels.sub` name the two lead fields in a row's details (default Name, Role); `labels.url` names the link ("first posting" gives "Open first posting"). Per item `ask: {kind: "select" | "text", options?}` makes the row an answer form; replies go back as files (`designs/2026-12-04-feed-replies.md`, option A). `columns: [{k, l, tones?, kind?}]` adds item fields as row columns: `tones` maps a value to an ink and makes no cell (the tier); `kind: "site"` shows the favicon and name, `"place"` takes a list and shows the first with "+N" (the details list all), `"pay"` sets tabular figures. Careers sends tier, `loc` (postings.location split on ";", the country dropped) and `pay` (none when "not listed"). Postings carry no remote or hybrid field: "Remote" shows only when the location says it. `icons`: a map of key to a `data:image/` URI (the hub drops any other URL). `kind: "site"` reads it by the site name. Per item `icon` (12-04) names the company's key (careers: its domain, from jobs/logos.mjs); the hub shows that logo on Board cards, in the details and on the run's tile. Join to a run: the apply run sets env `JOB_REF` = posting key (= item `id`) for autobrowse `hubJobOf`.

`until: null` shows no countdown. PICK-capped rows are not in `rows`, so they are outside the queue and `total`.

The list order is the scan's order. A row sent earlier can run after a later row, because the door orders by send time plus rank. The block says "careers order", not "claim order".

### 3. Producers

- **Host agent** (`host/feed.ts`, new): each turn, after `admit()`, write `host.json`: state, why, run count per service.
- **Careers scan**: at the end of each pass, write `careers.json`. Status = the counts in `done()`. Items = all `rows`, each with the hold from its `continue` branch (`scan-postings.mjs:62-77`). A row already sent shows `queued`.

### 4. Hub (autobrowse)

- `hub_mac.rs` `tick` (once a second) stats the feeds folder only, as `reprefs` does for `settings.json`. A write (tmp file, then rename) changes the folder's mtime. Only on a folder change does it stat each `*.json`, read the files whose mtime changed and send `{"t": "feeds", …}` through `page()`. Cost with no change: one `stat` a second, no file read, no page message.
- Stale needs no file change. The page computes it from `updatedAt` and `everySec` on its own once-a-minute clock.
- `hub.html`: a "Queues" section in the sidebar. The host line on top: "running", or "paused: Mac busy: load 38 (limit 20)". Then the careers block: the status counts, the next 5 with hold words and a live countdown where `until` is set, and "Show all (1,897)".
- "Show all": plain rows with `content-visibility: auto`. No virtual list.
- Stale: a grey "stale since 14:02" line, never old data shown as live.
- UI follows the ui-design skill (states: no folder, one feed, stale, paused, held, long queue, long names, unknown `v`). No colored left stripes. The hub never takes focus or raises a window ("Make sure it never alt tabs my screen", William).
- A running hub keeps its old page. After merge: `autobrowse hub --restart`.

When is it on screen? The hub quits 30 s after its last session unless a person opened it (`hub_mac.rs` `idle()`). A paused agent starts no runs, so today the hub would quit. Decided (William 2026-12-02, option b): `idle()` returns false while `host.json` is fresh and its state is `paused`. The hub stays up behind the front app and shows why. It never raises or takes focus. It quits as before once the host runs again and no session is left. Rejected: (a) visible only while open by hand (repeats the 12-02 problem); (c) a menu-bar item (new UI surface).

### 5. Timelapse (careers)

The queue shows up sparsely in the split-view timelapse (`careers/tools/timelapse.mjs`).

- At film start, `apply.mjs` (`:140`) adds `queue` to the film's `careers.json`: the total, the status counts and the next 3 items with hold words, read from `feeds/careers.json`. No history file.
- `timelapse.mjs` adds a queue card tile of 1.5 s before every 8th application in a lane. Lane i starts at offset i, so at most one card shows at a time.
- The card is a PNG from `tools/label.swift` (this ffmpeg has no drawtext), turned into a still clip at the tile's size, 30 fps and codec, so the lane concat stays valid. Cached like the tiles.
- Card text: "Queue 1,897 · next: Stripe, Ramp, Datadog · 9 board wait". No personal data.
- A film with no `queue` gets no card.

### 6. William's controls: pause and memory cap

`~/.local/state/host-agent/controls.json`, `{pause: "soft" | "hard" | null, memMb: number | null}`. The hub writes it; the agent reads it each turn and watches it (2 s), so a change aborts the claim long-poll (the door releases rows of a caller that left). Not in the feeds folder: the hub reads every file there as a feed.

- **Pause beats every gate.** Soft: every pool capped to 0, runs finish. Hard: also stops each run (`ended: paused`) and sends `/rt/release` (pending now, no failure counted). No probe while paused.
- **Memory cap is a semaphore in MB.** A run costs the larger of its measured RSS (its process tree plus Chromes tagged with its run) and an estimate (150 MB + 700 per Chrome + 500 per claude), so a burst from 0 MB cannot overshoot before the Chromes open. Over the cap: no claims, runs finish. RSS counts Chrome's shared pages per process, so it reads high: the cap is conservative.
- `host.json` echoes `pause`, `memMb` and `usedMb`, plus `load` (1-minute load average) and `loadLimit` (the CPU gate's pause line); the hub draws from the feed alone.

### 7. Auto load (12-04)

William: "shift load dynamically within the probe"; "if 30, be proactive if stuff starts slowing down then move it back to 25". The hub's Load chip switches Auto and Fixed (autobrowse WA-1578 slice 6).

Priorities, in order: the signal must exist while the gate holds (the probe is skipped then); few false moves; one source for the limit; a rule William can read in one line.

| Option | Signal | Trade-off |
|---|---|---|
| A. Two levels on load crossings (picked) | load passes 30 twice in 15 min: 25 until 30 min under 30 | Load exists every turn, paused or not. Reacts to load, not to slowness itself. |
| B. Two levels on run time | each job's run time against its own baseline | The direct read of "slowing down". Run time mixes no-work exits with full runs: the queue-health replay fired 49 to 59 times in 2 days at 2× (designs/2026-12-04-queue-health.md). Few runs end while paused. |
| C. Gradient (Netflix concurrency-limits Gradient2, Envoy adaptive concurrency) | limit × baseline run time / current run time, clamped 25 to 30 | Smooth. Same noisy run time as B, more knobs, and the limit moves each turn, so the hub caption cannot say why in one line. |
| D. A manual switch | William picks 30 or 25 in the hub | No rule to get wrong. He must watch the Mac; the hub's Fixed chip keeps this as the override. |
| E. Memory pressure | macOS pressure level | Another axis: the memory floor and cap already hold it. |

Framework search: Netflix concurrency-limits is Java and keys on request latency; no maintained Node library sets a host's load-average line. The rule is 15 lines (`autoStep`, admission.ts).

- **Rule.** High line = `loadPerCore` × cores (30). A crossing is load rising over it. 2 crossings in 15 min: the line drops to `lowPerCore` × cores (25, new, default 2.5). Back to high once load stays under 30 for 30 min; a crossing while low restarts the 30 min. Resume keeps its ratio (24 at 30, 20 at 25).
- **Fixed.** `controls.json` gets `load: number | null`; null or absent = auto. The hub's chip pins the current limit or goes back to auto.
- **Feed.** `host.json` adds `loadAuto` and `loadWhy` (low only: "Load passed 30 twice. Limit 25 until it stays under 30 for 30 min."). `loadBand` (12-05): `[low, high]` while auto, `null` when fixed. The hub's This Mac view draws it as the gray band.
- **Replay** (`node scripts/replay-auto-load.mjs`, imports `autoStep`), log as of 12-05 01:00Z: every line with `load1`, 12,148 samples over 57 h. 169 crossings of 30, 10 drops, low 49% of the time. Since 12-04 17:20Z (start lines carry `load1`; 1,511 samples, 7.7 h): 17 crossings, 3 drops, low 49%. If 49% at 25 is too much: 3 crossings to drop, or a 15 min hold. Open loop: it shows when the rule moves and how often, not the load at 25.
- **When to switch to B or C.** The queue-health baselines exist per job and per site, and full runs can be told from no-work exits.

### 8. Done log and Done view (12-05)

William, 12-05: "a small done view in the UI for the queue"; "the queue just has to have basic data for what got done when it got done, jobid etc. basic dump info in case i ever need history"; "append only log with retention policy into deep glacier (cheapest possible storage)"; "with expected cost rundown".

**Log (careers `donelog.mjs`).** One JSON line per finished job, appended after the DB write returns true. A log miss never changes the job.

- Writers: a flow send (`apply-one`), a headed or agent send (`headed-finish`), a send only a mail proved (`mail.mjs`, new applications row), a done portal task (`task-finish`).
- Line: `v, kind (apply|task), via (flow|headed|agent|mail|manual), at, key, link, company, role, region, location, ats, site, tier, variant, status, run, attempt, resume {name, sha256}, confirmation, answers [[label, answer]], note, careers (git sha)`. Backfill lines add `backfill: true`.
- File: `$STATE/done/<UTC day written>.jsonl`. A closed day never grows, so its archive copy is whole.
- Backfill (`tools/done-backfill.mjs`, once): 1,585 applications (1,393 with answers from `runs.jsonl`) and 16 portal tasks, in `2026-12-04.jsonl`.

**Archive.** Each scan pass sends every closed day not sent yet: gzip, `s3://wren-prod-lake-…/archive/careers-done/YYYY/MM/DD.jsonl.gz`, `StorageClass: DEEP_ARCHIVE`, `If-None-Match: *` (write-once), SHA-256 checksum. Marks in `done/archived.json`. A failed put waits 1 h. Key: `mac-s3-store`, copied into `~/.config/careers/env`.

**Retention.** Local day files: 180 days, deleted only after their put. Deep Archive: kept with no expiry (no lifecycle change: the lake's rule set is one Terraform resource, `deploy/terraform/lake.tf`). The `applications` table stays the readable index.

Layouts weighed (object count is the only cost term that moves at this size):

| Layout | Loss window if the Mac dies | Objects a year | Cost a year |
|---|---|---|---|
| Daily segment, Deep Archive (chosen) | ≤ 1 day | ≤ 365 | ~$0.02 |
| Monthly segment, Deep Archive (as `archive/claude-transcripts/`) | ≤ 1 month | 12 | ~$0.001 |
| One object per send, Deep Archive | none | ~13,000 | ~$0.70 |
| Daily segment, S3 Standard | ≤ 1 day | ≤ 365 | ~$0.004 |

Cost basis (us-east-1): Deep Archive $0.00099/GB-month, PUT $0.05 per 1,000, 180-day minimum, 40 KB overhead per object (32 KB at Deep Archive, 8 KB at Standard $0.023/GB-month). Volume: 4.1 MB for 46 days of sends, 740 KB gzipped; at 35 sends a day, about 6 MB gzipped a year. A full restore of 10 years (3,650 objects): bulk (48 h) about $0.10, standard (12 h) about $0.40. At this size Standard costs less than Deep Archive, because the PUT fee is the main term; both are under 5 cents a year.

**Done view (hub).** The careers feed adds `state: "done"` items from `recentDone(14)` (max 200): `done: {at, via, run, resume, confirmation, answers}`. The hub shows them in a Done view of the queue: company, role, site, when; the open row lists the answers. No file opening in this slice.

## Risks

- **Host-agent install kills runs.** The 12-01 reinstall killed two runs mid-fill. Install only with zero active runs (check `runs` in the agent log or the hub).
- **The pause gate may hold often.** No data yet on normal load with 4–5 Chrome runs. The limit is config; tune it after a day of logs.
- **The hub bundle can roll back.** `liveBinary()` replaces the bundle on any stamp change (`overlay-host.ts:215-246`). An npm-0.8.27 run that starts a hub brings back the old page. Runs join by default and start no hub, so the risk is low.

## Build order

One implementer at a time, each in its own worktree.

1. wren: CPU gate, `host/feed.ts`, tests. Install with zero active runs.
2. careers: `careers.json` in the scan; `queue` in the film's `careers.json`; queue card in `timelapse.mjs`.
3. autobrowse: `tick` feed stat, Queues section in `hub.html`, tests. `autobrowse hub --restart`.

## Decision log

- 2026-12-02: probe = long-lived `autobrowse load --every` child (A); transport = atomic feed files + fs.watch (A); full queue in a separate file, read only while expanded. William approved the feature and push over poll.
- 2026-12-02: goldfish review: 45 findings (critic 15, reader 15, zoom-out 8 + verdicts), 30 applied, 15 rejected or merged. Changes: hub = `hub_mac.rs` + `hub.html` with a stat in `tick`; probe child dropped for a CPU check before the CLI probe, with resume threshold and pause for Chrome and Claude pools only; one file per producer, no coalescing; queue defined as the scan's `rows`; `until` only for the Ashby gap; no npm release. Added the timelapse queue card (William). Open: none.
- 2026-12-02: William: the hub stays up while the host is paused (b). Folder stat once a second, files read only on change ("make sure it's cheap"; the call was left to Claude).
- 2026-12-02: hold words in plain English (William: "waits for Go" is unacceptable); `labels` map and item `url` added for the hub (WA-1520); `JOB_REF` env names the posting on its apply run.
- 2026-12-03: William asked for a global pause (soft and hard) and a memory cap set in the hub (§6). Control file beside the agent state, pause over every gate, the cap soft only (no stopping the newest run), hard pause releases runs instead of letting the lease lapse. A failed probe now stops only Chrome and claude pools (6418e592f); the probe takes the `load --json` fast path (autobrowse 9d156ed).
- 2026-12-04: display fields `ordered`, `unit`, `labels.title/sub/url` and item `ask` added for the hub redo and the Answers feed (autobrowse `designs/2026-11-25-live-view.md` §Hub redo).
- 2026-12-04: column kinds `place` and `pay`; careers sends `loc` and `pay` (careers 4e54cd5). William asked for remote/hybrid: the data has no such field, so only a location that says "Remote" shows it.
- 2026-12-04: CPU gate raised to `loadPerCore` 3, `resumePerCore` 2.4 (30 and 24 on 10 cores; was 20 and 16). On 12-04 the gate held the queue 5.9 of 16.8 h (35%). William: go back to 25 if runs slow down. The agent `start` log line now carries `load1`, so run time can be tied to load.
- 2026-12-04: auto load (§7), option A: the line drops from 30 to 25 after 2 crossings in 15 min, back after 30 min under 30. William can fix it from the hub. Run time (B, C) waits on per-job baselines. Not live: the agent restart is William's call.
- 2026-12-05: `hold.you` (William: one grey line and one purple line for the same reason). Careers sets it for the Go gate and answer holds; the hub tints only those.
- 2026-12-05: Done log (§8): an append-only daily log, closed days write-once to Deep Archive, local 180 days; replaces the proof-folder plan (William: basic dump info only). Daily segments over monthly (loss window) and per-send objects (cost).
- 2026-12-08: the CPU gate reads load now (the run queue decoded from `load1`, averaged over 15 s) plus reservations by declared use, and drops an open claim within 1 s of a crossing (§1). William chose a fast signal over a start ramp and asked that the cost guesses follow declared use (Chrome, claude).
- 2026-12-08: tier A before B moves from a careers gate (`aPending`, requeue `a-first-N`) to runtime priority (rt V18, `rt.invocations.priority`, door `?priority=`, claim `ORDER BY priority DESC, run_at`). William chose it. Options: (1) runtime priority [chosen: work-conserving, reusable]; (2) a smarter careers gate counting only due tier A runs [needs runtime reads, keeps the requeue churn]; (3) reserved slots per tier [idles capacity]. Why: the gate left 54 tier A rows on per-site keys and in backoff, tier B fully blocked, Mac at load 6/30. Same day (William): the per-key head also takes priority first (`priority DESC, created_at`), so a tier A run no longer waits behind an older tier B run on its site key. Tier is mostly by company, so a key rarely mixes tiers.
