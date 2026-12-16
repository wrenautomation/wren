# Film studio: the ref card and the agent's film view (WA-1766, WA-1767)

Status: building. William picked Part 1 A and Part 2 A (12-16).
Parent: `designs/2026-12-11-film-studio.md`. Evidence: canon `topics/video-editing/builds/2026-12-16-kit-floor/` (SCORE.md, TOOLS-CHECK.md, `runs/*/notes.md`). Stack: TypeScript (parent log 12-16); the cut format and the change log carry over from the Rust spike.

## William's words (12-16)

- "ok reav lets keep it. i also agree with option 1." (Option 1: our own film format, drawn graphics as HTML/CSS primitives plus HyperFrames blocks; parent log 12-16.)
- "i think one of the big bottlenecks is how we ingest the video especially transitions and key taste details, and then the other thing is just making it as token efficient as possible for the film studio for an agent to edit cleanly"

## What the kit-floor round showed

Reading the ref:

- I wrote the 4 `study.md` files from 2 fps sheets and ffmpeg scene score. Two had wrong shot times (SCORE.md:55); a third had the wrong frame rate, fixed before round 2.
- So all 12 agents studied their ref again, each with its own tools: frame diffs, 12 to 60 fps strips, luma per frame, circle fits. Each ref was studied 3 times, once per kit. No run logged its tokens, so that cost is not measured.
- Scene score misses the transitions we care most about. reav said our hf-loop render had 35% fewer cuts than the ref; it was wrong, because a good match cut keeps the score low. A 1-frame ghost (loop f26) slips through. A white flash splits into its own shot.
- Tempo: loop is 136 BPM (study and librosa); reav said 181 (a 4:3 error) and rea-video, a video-model tool, said 185 (TOOLS-CHECK.md:12).
- The hand lists disagree with each other: loop has 48 cuts by Helios's notes and 41 by reav; the knob staircase has 7 or 8 steps; the ghost sits at f26 or f27.
- Most agent work went to transitions: the knob staircase, the ghost dissolves (50%, then 50/25%), match-cut centres and sizes inside 1% of frame width.

Editing the film:

- HyperFrames agents did not edit their 84 to 393 KB HTML. They wrote a generator that prints it: hf-loop `gen.mjs` is 10.7 KB, hf-spiderverse 17 KB. Rendiv and Helios sources are 9 to 44 KB. All are 9 to 14 s reels.
- Our engine's cut JSON (full-length remakes, 11 to 38 s) is 11 to 30 KB minified. Most of it is defaults written out: the same grade on every shot (tokyo, loop), and every title field on every pin.
- A view that prints each shot and pin on one line, with the values most of them share on one line at the top, is 3.9 to 5.7 times smaller (estimate at 3.5 bytes a token; script canon `builds/2026-12-16-kit-floor/score/view-size.mjs`):

  | Cut | Length | Shots | Pins | Minified JSON | View | Tokens |
  |---|---|---|---|---|---|---|
  | tokyo | 37.9 s | 30 | 12 | 11.1 KB | 2.0 KB | ~560 |
  | street-text | 11.2 s | 6 | 69 | 19.8 KB | 4.8 KB | ~1,380 |
  | loop | 19.5 s | 90 | 11 | 29.9 KB | 7.7 KB | ~2,190 |

  Pins drive the size, not seconds: street-text spells a typewriter as 7 pins, one per letter. A named primitive (one "typewriter" pin with its knobs) is one line.
- Today an agent reads the whole cut to change one value (`emulsion get`), and `get --keys` prints every leaf with its label, which is larger still.

## Target

1. **The ref card.** One per ref, made once, scored against a checked truth file. Every agent reads it; none studies the ref again. Each cut and transition has its frame, its glossary term (`canon/topics/video-editing/refs/transitions-glossary.md`) and the numbers that term needs: frames, opacity or scale per frame, direction, subject centre and size on both sides. Plus the taste details: on-screen text, grade per shot (colour stats), and the beat grid.
2. **The film view.** An agent reads a film at about 20 tokens per shot or pin and changes a value with one command. It checks a change on a strip of only the span it changed, at the film's own frame rate.

## Part 1: how the card is made

The base exists: `engine/packages/read/src/video` (the `weaver watch` frame watcher) has three cut detectors, a hash detector that finds fades, OCR on frames, speech, and a vision step that picks a shot's way in from a closed set and ships only labels that match a hand seed at 80% or better (`shots.ts:1-6`). The Rust spike has a beat tracker (`beats.rs`) and Vision boxes and foreground masks (`track.rs`, the cutout).

| Option | How | Good | Bad |
|---|---|---|---|
| **A. Code measures every frame; the model labels only at events** (recommend) | Add to `read/video`: luma, colour histogram, edge change, optical flow (size and direction) and a blend test (is this frame a mix of its two neighbours) on every frame. A jump in any signal is an event, so a match cut (small colour change, flow break) and a ghost (a blend) both show. The vision step sees the frames around each event at full rate and picks a term from the glossary as its closed set, plus a box around the subject. Code fits the numbers: opacity per frame for a dissolve or ghost, scale per frame for a zoom or push, blur and direction for a whip, the subject's centre and size from the Vision foreground mask inside the box. A fit that fails says "unfitted" and never guesses. Tempo: score 2x, 3:2 and 4:3 candidates against the onsets. | Frame-exact; images only at events; code output is the same each run, and model answers are kept in the card; each line can be scored | One fitter per transition kind; the signals need thresholds, which the truth files set |
| B. A video model watches the whole ref | rea-video's way | One call | In our test it missed most fast cuts, called live footage 3D and got tempo wrong; money per ref; not frame-exact |
| C. William marks the ref; the agent studies only the marks | His marks drive it | His taste decides | His time on every ref; what he skips stays unread |

A, with marks as a fix layer: `emulsion film add` brings a ref in as a one-shot film, and today's marks work on it. A mark corrects a card line and makes a new card version. From reav (kept 12-16) we take two ideas: every frame of a window at native rate, and the check that each cut lands within 2 frames of the plan.

Proof:

1. Step 0, one truth file per ref: merge the 12 agents' lists, settle each disagreement on a native-rate strip, and William checks the strips where they still differ.
2. Score each card against its truth file with ±1 frame: misses and false cuts per ref.
3. Run it on one ref that did not tune the signals.

## Part 2: what the agent reads and writes (hard to change)

The 12-14 log decision stands: the cut is the truth, a change log sits beside it, and the CLI writes both in one transaction. Writes today: `set <film> <key> <value> --why` for one value (the key is a JSON pointer by index), and `film add <cut.json>` to write a whole cut as one action. Shots and pins have no ids; the parent log gives them ids when reorder lands.

| Option | How | Good | Bad |
|---|---|---|---|
| **A. A short view over the cut, writes as today** (recommend) | `emulsion get --short` prints the table above's form: a top line of shared values, one line per shot and pin, keys as `size .04→.16@.17`, each line starting with the pointer `set` takes (`s7` is `/shots/7`). Slices: one shot, the pins, a time span. Defaults come from the knob tables and the transition file headers. `set` takes `*` (`/shots/*/grade/exposure`) and logs one action with many changes. A first build or a rewrite is a generator that `film add` runs once. | 4 to 6 times smaller today, more as primitives replace pin runs; one truth; works with the change log and live app writes; no parser | Many `set` calls for a mid-size edit |
| B. The short text is the truth | A film file the agent edits with its file tools, compiled to the cut | Familiar edits; readable diffs | A second truth beside the cut and the app's live writes (12-14 chose against it); a parser and printer to keep exact; the app must re-print the file after each change |
| C. A generator script is the truth | What the HyperFrames agents did: code prints the film | One edit rewrites a lot; loops and tables are short | William's tuned values live in the output, so a rerun overwrites them; the agent reads code, not the film |

Ranked by: tokens per clean edit, one truth (12-14), no parse or merge breakage, live app writes still safe. A should win on all four; build step 3 measures the first.

Rules that hold with A:

- New look code is its own file with a knob header (a WGSL transition, an HTML/CSS block, a HyperFrames block), named in the film, never inlined. The 12-15 transitions-as-files decision, extended to drawn graphics.
- A generator runs only to build a film. After William tunes, every change goes through `set`.
- Indexes are safe while no command inserts, removes or reorders a shot or pin. The reorder build adds ids first.

Switch to B or C if command chains cost more tokens than reads in 3 of the first 5 films.

## Build order

1. Truth files for the 4 kit-floor refs (Part 1, step 0).
2. The card on `read/video`; score it against the truth files and one new ref.
3. `get --short` and `set` with `*`, in TS over the cut JSON. Measure tokens on the 3 engine cuts.
4. Rebuild loop from the card and the view only, and log tokens. Compare against one fresh hand-study run of the same ref with tokens logged. Round 2 already landed cuts on the ref's frames, so the gain to show is cost.

## Decision log

- 2026-12-16: written after the kit-floor round. Recommend Part 1 A (with marks as a fix layer) and Part 2 A. Open for William.
- 2026-12-16: goldfish review: 34 findings, 22 applied, 12 rejected or merged. Applied: the view's numbers now include pins against minified JSON (3.9 to 5.7x, was 5.0 to 8.4x); writes are `set` and `film add` as they exist (no ids, no `add`/`move`/`trim`); the card builds on `read/video`, Vision and `beats.rs`; check strips at the film's frame rate; tempo candidates include 3:2 and 4:3; truth files before scoring; the generator option. Rejected: a full schema and error text (build detail), boilerplate risk lists, a glossary of terms William already knows. Open: Part 1 and Part 2 picks.
- 2026-12-16: William: "Go", in answer to the three picks. Part 1 A (code measures every frame, the model labels only at events; his marks are a fix layer), Part 2 A (short read-only view, writes through `set` with `*` and `film add`), and rea-video dropped. Build starts at step 1, the truth files.
- 2026-12-16: step 1 done: truth files in canon `builds/2026-12-16-kit-floor/truth/` (loop 78 cuts, tokyo 7, street-text 13, spiderverse 21). Two Spider-Verse spots (f1, f90) stay unsure; the score skips them.
- 2026-12-16: step 2 done: `weaver edits <video> --terms <glossary>#Families` (engine f26891c) prints the card; the 6 cards are in canon `builds/2026-12-16-kit-floor/cards/`. One run on Opus found 125 of 130 cuts, with 11 false (6 in Spider-Verse). The two held-out refs: 13 of 13, 2 false. Cost $0.50 to $1.45 a ref. Weak spots: the term on fast effects (street-text 3 of 13, Spider-Verse 5 of 19) and beats that can sit half a beat off. Differs from the plan: optical flow and the Vision mask were not needed; the model gives the eye boxes, and one zoom-and-slide fit gives the scale. No more prompt tuning, so the held-out score stays honest.
- 2026-12-16: step 3 done: the film tool, canon `builds/2026-12-16-film-view/` (get, set, add, put, drop, strip, fields). The loop view is 2,546 tokens, one shot 89 to 153; street-text 2,515. Differs from the plan: parts are `shots.zoom` and `titles.size`, not `/shots/*/zoom`, and multiply is `x=1.2`, because zsh reads `*` as a file name. `put` and `drop` add and remove parts by index; each is one action in the log.
- 2026-12-16: step 4 done: loop rebuilt by two fresh agents, one run each (canon `builds/2026-12-16-kit-floor/rebuild/`). The card run put 78 of 78 cuts on the frame, the hand-study run 58 of 78 (10 of the rest are bread bites it drew inside shots). To the first film: 32k output tokens against 39k. In all: 82k against 85k. So the card buys exact cuts and saves about 20% up to the first film, and little after it. Against kit-floor round 2 on the same score, cuts seen: card 78, study 68, HyperFrames 61, Rendiv 59, Helios 55 (round 2 worked from a study with wrong times). What costs tokens now is finding footage and placing it.
- 2026-12-16: the rebuilds found an engine fault: the export drew a frame only when the take had one, so a held shot ran at about 2.4 fps. The film now has its own clock (`fps`; unset is the takes' rate) and draws every frame of it. Films with no sound now render. The shortest dissolve is .02 s, was .05.
