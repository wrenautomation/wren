# Architecture record (WA-1515)

Each repo keeps a record of its hard-to-change choices, sorted by question. Canon holds the questions and the procedure. autobrowse is the pilot.

## Why

William, 12-01: he wants one place per repo that answers the basic design questions (how the queue is split, where browser frames come from, what the fallbacks are), with the history of what replaced what.

Today each answer sits in a dated design doc. 88 of 107 autobrowse docs and 215 of 269 wren docs have a decision log. Nothing sorts them by question. wren's map has a `decision` card type with no cards. Its stale check needs kestrel, which is paused. autobrowse's map has no decision type.

## Target state

Per repo:

- `decisions/<date>-<slug>.md`: one card per hard-to-change choice. The card gives the problem, the options, the choice and why, when to switch, what it replaced and what replaced it, and its sources.
- `decisions/_sources.md`: each design doc with a decision log, and the cards it gave or why it gave none.
- `ARCHITECTURE.md`: the front page. It has the question sheet by area. Each answer is one or two lines, with a link to the current card. A blank answer is marked `gap`. A timeline, made from the cards, shows what replaced what.
- The entry file (`CLAUDE.md`) points to `ARCHITECTURE.md`.

In Canon: the topic `architecture-record` (skill `canon:architecture-record`), with three modes: backfill a repo, audit a repo, add one card.

## Where the record lives (decided)

Ranked priorities: 1. it stays true to the code; 2. it reads alone; 3. one shape in every repo; 4. cheap.

| Option | For | Against |
|---|---|---|
| **A. Files in each repo; questions in Canon** (picked) | Changes in the same commit as the code; the stale check works; needs no `map/` | One copy of the format per repo |
| B. One place in Canon | One place for all repos | Away from the code, so it drifts |
| C. A tool as-is (Log4brains, gen-adr, adr-backfill) | Built | Our why is in design docs, not commits; none has a question sheet; Log4brains maintenance unclear |
| D. Make it on demand, store nothing | Cannot drift | Nothing to review; costs money each run |

## The card

```yaml
---
title: Live view: headless Chrome frames in a native hub window
status: current        # current | replaced | dropped
date: 2026-11-25       # the day it was decided; also the file name's date
area: Browser          # one section of the front page
replaces: [2026-11-04-overlay-native-window]
replaced_by: []
covers: [src/browser/live-view.ts]   # 1-3 files that hold the seam; current cards only
verified: b16131a      # the commit the covers were read at
sources: [designs/2026-11-25-live-view.md, WA-1440]
---
## Problem / ## Options / ## Choice / ## When to switch
```

The record owns the why. The code owns the what. A card names files; it never restates their behavior.

## The check

`canon/topics/architecture-record/checks/record.mjs <repo>`:

- lint: fields, status, links both ways, one current card per chain, covers exist, `verified` is a commit;
- stale: for each current card, `git log <verified>.. -- <covers>`. A replaced card is never stale: its files are gone;
- timeline: writes the block in `ARCHITECTURE.md`, or `--check` fails when it differs;
- gaps: counts `gap` answers; lists design docs missing from `_sources.md`.

It is the skill's audit mode. It is not in any repo's gate (autobrowse 11-13: no drift tooling).

## Question sets

Canon sets, general, no repo names: cards, front page, general questions, browser automation, realtime UI, compiled workflows. Jobs questions cite `system-design-job-systems` lines JS-10, JS-11, JS-12, JS-20, JS-22, JS-44. Questions only one repo asks go in that repo's front page.

Deferred until the wren backfill: data and tenancy, LLM pipelines.

## Two levels: cards and notes

A card stays brief: the choice and why. A term a peer may not know links a note in `how-it-works/<standard-name>.md`: the pattern in 2 to 4 lines with one reference, then how this repo runs it step by step (files, functions, limits), then edge cases. One note per mechanism; many cards link one note. Notes carry `covers` and `verified` and go stale like cards. `record.mjs --write` makes each note's Used by list and the front page's How it works list. Rules: `architecture-record-notes` (HW).

Where the deep layer lives. Priorities: brief top level; the how stays true as code moves; one copy of each explanation.

- A. A "How it works" section at the end of each card: one file, but a mechanism used by three cards is written three times, and cards stop being brief.
- B. A note per mechanism in `how-it-works/`, linked from cards (picked): one copy, its own stale check, links both ways.
- C. The ICM map cards (`map/`): already hold the how, but as dense agent prose for editing code; a human explainer there bloats every agent read.
- D. A shared Canon glossary per pattern: fits the general idea, not "exactly how this repo does it"; the pattern section links an outside reference instead.

## Decision log

- 2026-12-02: Option A, autobrowse first (William: "I agree with option A and autobrowse as a first test finish it and ill read it over se eif it matches my vision then eve try repo after").
- 2026-12-02: No goldfish review. William already picked the option; he reviews the autobrowse result instead.
- 2026-12-02: The stale check runs on current cards only, and `covers` names files, never folders. A folder catches every change and marks every card stale.
- 2026-12-02: autobrowse backfill done. 107 docs: 72 cards (65 current, 7 replaced) from 74 docs, 33 docs with no card (features, sweeps, tuning). Front page: 56 rows, 3 gaps (AQ-8 dead letters, AQ-12 format changes, RQ-5 stream lag).
- 2026-12-02: A fresh Sonnet run wrote the site-facade cards from the skill alone. It marked the 09-20 "API work lives in wren" card current; the code has API legs here since 09-21, so that card is now replaced by the facade card. Skill fixes from its notes: step 6.4 says to write the cards and rows; step 8.2 says to read whole files, on cards the run did not write; DC-11 and FP-6 clarified; the 8.4 grep matches values, not words; the check reports a GAP row as FP-5.
- 2026-12-02: Cards rewritten terse (DC-19..21); William: "Yes that looks a lot better. Do the rest of the repos."
- 2026-12-02: Two levels, option B (William: "answers ... to the point brief, but have deeper references else where", "a 2 level view", "mds could have links to each other"). Writing the breaker and coalescing notes found a cache defect: a read in flight when a write cleared its account stored its pre-write answer and dropped a newer read's in-flight entry. Fixed with a test in autobrowse.
- 2026-12-02: RQ-5 was reported as a gap; the live view does drop frames (`BACKLOG`, 2 MB per socket; the viewer keeps only the newest waiting frame). Row and note fixed.
