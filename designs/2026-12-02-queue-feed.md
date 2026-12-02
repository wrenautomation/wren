# Queue feed: host load check, hold reasons and the queue in the hub

Status: approved by William 2026-12-02 (own load check, status line, next 5, full queue on expand). Not built.

## Problem

On 2026-12-02 the careers queue stopped sending for over 40 minutes and nothing on screen said why.

- The host agent (`packages/runtime/src/host/agent.ts`) runs `autobrowse load --json` before each claim (`host/bin.ts` `load`), with a 20 s limit.
- At load average ~38 on 10 cores, the CLI start alone took 13–18 s, so the probe timed out every 30 s. Each timeout logs `load probe failed: no claim` and claims nothing.
- The timeout acted as a load brake by accident. The brake is right (runs took 3–14 min under that load), but it is invisible and costs one CLI start every 30 s.
- The autobrowse hub (`autobrowse/src/browser/live-hub.ts`) shows running runs only. Holds (board wait, Lever idle window, tier A résumé hold, Mac busy) live in logs.

## Goal

1. The host agent decides on load on purpose, from a fast probe, and says why it holds.
2. The hub shows, per queue: one status line (running, or held and why, with a countdown), the next 5 items, and on expand the whole queue.
3. The hub learns of changes by push, not poll. It costs nothing while nothing changes.

## Non-goals

- No remote view (phone, web). The feed is local to this Mac.
- No queue control from the hub (reorder, skip, send now). Read-only in v1.
- autobrowse learns no careers or wren concepts: it shows feeds, nothing more.

## Design

### 1. Load probe (wren host agent + autobrowse)

`admit()` needs memory level, free %, and every Chrome with its job tag (`host/admission.ts` `Load`). Today one CLI start per probe gets them.

Options:

| | How | For | Against |
|---|---|---|---|
| A | Long-lived `autobrowse load --json --every <s>` child; the agent keeps the last line | One start per agent life; no new dependency; one source for the job-tag logic | A child to supervise; a dead child must not read as "all clear" |
| B | Subpath export `@william_jin/autobrowse/load`; the agent imports `loadNow()` | In-process, no child | wren runtime takes a dependency on autobrowse; release lockstep |
| C | Re-implement `ps` + memory + job tags in wren | No coupling | Two copies of the job-tag logic drift |

Choice: **A**. Priorities: no load-time cost under heavy load, one source of truth, no new package dependency. A over B because the runtime stays generic (autobrowse is one client of it).

- autobrowse: `load --every <s>` prints one NDJSON line per period (same shape as `--json`) until stdin closes or SIGTERM.
- Agent: spawn on start, keep `{ load, at }`. A line older than 3 periods, or a dead child, counts as no probe: no claim, `why: "load probe stale"`, respawn with backoff.
- Probe cost after this: one `ps` + `jobsOf` per period inside a running process.

### 2. CPU gate (wren host agent)

New `budget.loadPerCore` in host config (default 2.0). `admit()` takes `cpuLoad = os.loadavg()[0]` and `cores = os.cpus().length`. Over `loadPerCore × cores`: no caps, `why: "Mac busy: load 38 (limit 20)"`. Pure, tested in `admission.test.ts` beside the memory gate.

This makes the hold visible. It does not make sends run while the Mac is that busy; that is intended.

### 3. Feed files (the interface)

Options:

| | Transport | For | Against |
|---|---|---|---|
| A | Atomic JSON files in one feeds folder; the hub watches it | No server; survives restarts; any producer in any language | Local only |
| B | Host agent serves SSE; careers posts to it | Push stream | New server; careers feed dies with the agent |
| C | Through the wren door (prod DB) | Remote view | Round trips for local data; the queue order lives in careers |
| D | A local pub/sub broker | General | Too much for two producers and one viewer |

Choice: **A**. Priorities: local reliability, no new server, autobrowse stays generic. `fs.watch` on an atomic rename gives push without a server.

Folder: `~/.local/state/feeds/` (override `FEEDS_DIR`). Per producer:

- `<source>.json`: status and next 5. Small, rewritten on change.
- `<source>.queue.json`: the whole ordered queue. Written once per producer pass (the only time order changes). The hub reads it only while expanded.

```jsonc
// <source>.json
{
  "v": 1,
  "source": "careers",            // file stem
  "label": "Careers queue",
  "updatedAt": "2026-12-02T14:20:01Z",
  "heartbeatSec": 30,             // the producer writes at least this often
  "status": { "state": "held", "why": "Mac busy: load 38 (limit 20)", "until": null },
  "running": [{ "id": "inv_…", "title": "Stripe", "sub": "ML Engineer Intern · greenhouse", "since": "…" }],
  "next": [{ "id": "greenhouse:8333122", "title": "Stripe", "sub": "ML Engineer Intern · greenhouse",
             "hold": { "why": "Ashby board wait", "until": "2026-12-02T14:41:00Z" } }],
  "total": 1897
}
// <source>.queue.json: { "v": 1, "updatedAt": "…", "items": [ same item shape as next ] }
```

Rules:

- Write to `<file>.tmp`, then `rename`. A reader never sees half a file.
- Coalesce: a producer marks dirty on each change and writes at most once per second (write-back). A burst of claims is one write.
- Deadlines, not durations: holds carry `until`; the hub counts down itself. A countdown needs no writes.
- Heartbeat: rewrite at least every `heartbeatSec` even with no change. The hub shows "stale since 14:02" when `now − updatedAt > 2 × heartbeatSec`.
- Producers own their file only. No file holds another producer's state.

### 4. Producers

- **wren host agent** (`host-feed.ts`, new): source `host`. State from `admit()`: running runs (job, id, since), `why` when it holds. Written on claim, end, and `why` change.
- **careers scan** (`careers/jobs/scan-postings.mjs`): source `careers`. It already computes the order and the holds (board wait, Lever window, tier A résumé hold, PICK cap). Writes both files at the end of each pass. `title` = company, `sub` = role · ATS.

### 5. Hub (autobrowse)

- `live-hub.ts`: a "Queues" section in the sidebar, one block per feed file.
- Block: label, status line (state word + why + live countdown), the running items, the next 5, and "Show all (1,897)".
- "Show all" opens the full list: a virtualized list (only visible rows render) read from `<source>.queue.json`, re-read on its change while open. Closed: no read.
- Push: the hub server watches the feeds folder (`fs.watch`) and sends changes over the hub's existing channel to the page.
- Stale: a grey "stale since HH:MM" line, never old data shown as live.
- UI follows the ui-design skill (states: empty folder, one feed, stale, held, long queue, long names). No colored left stripes. The hub never takes focus or raises a window ("never alt-tabs my screen").

## Risks

- **Host-agent install kills runs.** The 12-01 reinstall killed two runs mid-fill. Install only with zero active runs (check `runs` in the agent log or the hub).
- **autobrowse release scope.** The release ships everything on main, including unpushed commits (9c83bb7, AgentTask step 2). Decide that before the release.
- **fs.watch on macOS** can merge or drop events under load. The hub also re-reads each feed on its heartbeat period, so a dropped event costs at most one period.
- **A stale probe child** must count as "no probe", never as an empty load.

## Build order

1. autobrowse: `load --every`, the hub Queues section and feed reader, with tests. Release.
2. wren: probe child, CPU gate, `host-feed.ts`, tests. Install with zero active runs.
3. careers: feed writes in the scan, pin the new autobrowse.

## Decision log

- 2026-12-02: probe = long-lived `autobrowse load --every` child (A); transport = atomic feed files + fs.watch (A); full queue in a separate file, read only while expanded. William approved the feature and push over poll.
