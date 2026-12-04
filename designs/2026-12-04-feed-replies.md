# Feed replies: answer careers questions in the hub

Status: draft 2026-12-04. Transport and write target recommended; William picks. UI is built in the hub redo, under the ui-design proof gate.

## Problem

147 careers postings were `needs-answer` on 2026-12-04. Each holds open form questions in `postings.notes` (`Q: <label> [opt / opt]` lines). The only ways to answer are the Google Sheet (Answers tab: regex patterns; Drafts tab: one row per posting and question) and `careers/tools/answer.mjs` in a Claude session.

William (2026-12-04): "maybe being able to interface with the bank in the UI would be cool". An answer given in the hub counts as his approval.

Found while scoping (careers a142de1): 83 of the 147 were not waiting on William. Their Q lines kept only 8 options, so the draft job could never re-match the bank (Graduation Year was cut before 2028). The fix keeps every option; the 83 went back to `ready` for a fresh form read. What stays open after that is the real list for this design. Of the 98 distinct questions, 70 were asked once; about 10 labels are extraction junk ("", ".", "Context", "UPLOAD FILE").

## Goal

1. The hub lists each open question once, with the postings that wait on it and its full options.
2. William picks an option or types text; the answer applies to every posting that waits on that exact question.
3. The posting moves on (draft re-runs, then apply) within one scan pass (60 s).

## Non-goals

- No regex bank rows from the hub. Patterns stay in the Sheet; a pattern is code, not an answer.
- No essay writing in the hub. A long free-text question shows its posting link; the draft job writes essays.
- autobrowse learns no careers concepts: a feed item may carry an `ask`, and the hub returns a reply. Nothing more.

## Design

### Feed: `careers-answers.json` (careers scan)

One item per open question label: `{id, title: <label>, sub: "<n> postings: <companies>", url: <first posting>, ask: {kind: "select" | "text", options: [...]}}`. `id` = sha1 of the label, 12 hex. Items order: most postings first.

### Transport (hard to change)

| Option | How | Trade-off |
|---|---|---|
| A. Reply files (recommended) | The hub (`hub_mac.rs`, like `host-ctl`) writes `~/.local/state/feed-replies/<source>/<ms>-<id>.json` atomically: `{id, value, at}`. The source's own job reads its folder each pass, applies, deletes. | Up to 60 s to apply. Same shape as feeds and `controls.json`: files, no network, no token. |
| B. Feed-named command | The feed names a command; the app runs it with the value. | Instant. Any process that writes a feed file could run commands through the hub. |
| C. Door job | The hub posts to the wren door; a `CareersAnswer` run applies it. | Durable and logged in the runtime. The public hub app needs the door URL and token. |
| D. Sheet link only | The item opens the Sheet's Drafts tab. | No build. Answering stays outside the hub. |

Priorities, in order: the hub stays generic (public repo); a reply survives when no careers job runs; a reply applies once. A meets all three: the file waits for the consumer; the consumer's write is an upsert, then a delete, so a crash between them replays the same upsert.

The reply folder sits outside `~/.local/state/feeds`: the hub reads every file there as a feed (as §6 of `2026-12-02-queue-feed.md`).

### Write target

Per posting, never the bank. For each `needs-answer` posting whose Q lines hold the label: a `drafts` row (`use = yes`, `reviewed_at = now()`, why `[William <date>: hub]`), then `rev + 1`. This is the `tools/answer.mjs` write, run once per posting. The Sheet sync already carries drafts both ways, so nothing fights the Sheet. Bank rows written straight into `answers` would be lost: `jobs/sync-sheet.mjs` replaces the table from the Answers tab on any difference.

### Consumer

`careers/jobs/scan-postings.mjs`, at the start of each pass: read `feed-replies/careers-answers/*.json` in name order, apply each, delete it. A reply whose label no posting waits on any more: delete, log one line.

### UI

In the hub redo: the "Careers answers" queue in the Careers folder. A row expands to the question, its postings and the picker. Specified with its state table and proved under the ui-design gate (autobrowse `ui-proof.json`).

## Risks

- A wrong pick fans out to every posting on that label. The row shows the count before the pick; the reply file keeps the old drafts' ids in the log line for a manual undo.
- Junk labels ("Context"): an answer by label may fit one form and not another. Such items show the posting link first.

## Build order

1. careers: `careers-answers.json` in the scan; the reply consumer; tests.
2. autobrowse: `ask` and reply in `hub_mac.rs` and `hub.html` (in the hub redo).

## Decision log

- 2026-12-04: scoped. The 8-option cut fixed first (careers a142de1); 83 rows re-read. Recommended A (reply files) and per-posting drafts. Open: William's pick of the transport.
