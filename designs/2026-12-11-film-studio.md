# Film studio: make a video like a film (WA-1682)

Status: design. Picks decided: 1 A (rows), 2 C (one app, two shells), 3 A (stand-ins). Mockup being redrawn lean.
Mockups: the "Studio" tab of https://claude.ai/artifact/Fb3FHaYGATS6TuzG96VyBW (source: canon `topics/video-editing/builds/2026-12-11-film-studio-mockup`).

## William's words (12-11)

- "i want to treat video making as a filmmaking process"
- The stages (pre-production, production, post, review) "make sense in general".
- "i dont want to build on the existing studio storyboard its bad."
- On time: "im fine with a timeline btw. whatever works optimally here allows for quickest editing".

## Target

One board carries a video from idea to render. The unit is the **shot**. A shot is planned before the shoot, filmed, then cut and tuned. Nothing is copied from stage to stage.

1. **Plan.** William gives an idea. The agent drafts beats (talking points, never a script), then shots per beat. Each shot has a framing, a move, a place, a transition (a glossary term), an effect from the kit, a sound and reference reels from Canon. Each shot shows a preview still: the effect drawn over a stand-in.
2. **Shot list.** The board sorts into a list by setup (place and framing), so each setup is lit and framed once. Each row says what the effect needs ("space behind you", "whole body in frame").
3. **Shoot.** William films down the list. Each take links to its shot. The agent matches takes by what is said and by order; he confirms.
4. **Cut.** The agent builds the first cut: best takes, silences out, effects and transitions placed from the board, music and hits. The shot strip under the player is the only full-width strip; pinned items stack under it on their own (no user tracks). Granule tunes every value in the frame (WA-1680).
5. **Review.** Marks on the cut. The agent answers each with a change and a why. Self-check, render, publish (as today).

Words for transitions: `canon/topics/video-editing/refs/transitions-glossary.md`.

## The chain

| Record | Holds |
|---|---|
| Film | idea, formats, target length, music, look |
| Beat | order, intent (what the viewer gets), talking points, target length |
| Shot | beat, order, size (ECU, CU, MS, WS), angle, move, place, transition in and out, effect (kind + knobs, WA-1673), sound, Canon refs, needs, preview still |
| Take | file, shot, take number, in and out, pick, match source (agent or William) |
| Cut | the shots in order, each with its picked take span; built from the chain, tuned per shot |

The cut is what renders. `video_edits` already holds a cut's words, cuts, captions, overlays and sounds; a film's cut is one `video_edits` row.

## What stays, what goes

- **Goes:** the storyboard page (`storyboard.tsx`, `storyboard.ts`, `change.ts` patch flow) and the Finish timeline, once lanes replace it.
- **Stays:** the pipeline in `packages/starling/studio`: words and align, cuts, captions, loudness, self-check, the CLI.
- **Moves to the native engine (12-12):** every frame, effects and grade included. The Rust wgpu engine draws preview and export; the Remotion frame runtime, Long and Short no longer draw a film's cut.
- **New:** films, beats, shots and takes; the board, shot list and cut pages; lanes shared with Granule.

## Pick 1: where the truth lives (hard to change)

| Option | How | Good | Bad |
|---|---|---|---|
| **A. Rows in Postgres** (recommend) | New tables `films`, `beats`, `shots`, `takes`; the cut is a `video_edits` row | Render, publish, self-check and the CLI read rows today; phone and prod for free; History and Undo as `runs` | A migration; each UI tweak ships through deploy |
| B. A film folder | `film.json` + `tune.json` + takes on disk, in git | Fastest to change; git is history; the agent edits files | A second truth beside `video_edits`; no phone; publish needs a sync |
| C. Rows, plus a folder copy | A, and the folder as an export (`film.html` already exists) | Readable diffs | Two shapes to keep in step; adds nothing A lacks |

A wins on the chain: render and publish already read rows, so a shot reaches the render with no sync.

## Pick 2: where the pages live

The board, shot list and cut are one package with a store port, so the shell can change later.

| Option | Good | Bad |
|---|---|---|
| **A. Wren portal, new module** (recommend) | Sign-in, data layer, player runtime and video APIs exist; "the editor we use and sell" (11-10) | The portal's look; William dislikes how Wren turned out |
| B. Virtuoso | His fresh shell; fits "replace every app" | Virtuoso has no video APIs yet; blocks on it |
| C. A local app (the mockup player, grown) | Fastest loop | Not sold; no phone; truth is far away (Pick 1 A) |

## Pick 3: preview stills before the shoot

| Option | Good | Bad |
|---|---|---|
| **A. Stand-ins** (recommend) | Free: the effect drawn live over a stock clip or a sketch figure, so the still shows the real effect | Not his face or his room |
| B. AI stills per shot | Looks like the real shot | Money per still; his yes per spend |
| C. A first, B on request | Cheap by default | A button with a cap |

## The agent's jobs

The agent drives each stage; William tunes. Each draft carries a why and the agent's id.

- Beats and shots from the idea, with effects and refs from Canon (vinspo, the kit, the glossary).
- Shot list order by setup.
- Take match: the take's words against the shot's talking points, then order.
- First cut, transitions placed by glossary term, music and hits.
- Marks: one change and one why per mark.

## Build order (after the picks)

1. Tables, CLI (`wren film new|beats|shots|takes|cut`), JSON out.
2. Board page, shot list page.
3. Take import and match.
4. Cut page: player + lanes (shared with WA-1680) + Granule; effects (WA-1673), copy (WA-1674).
5. Retire the storyboard page.

## Decision log

- 2026-12-11: written. Recommend A, A, A. Mockups: https://claude.ai/artifact/Fb3FHaYGATS6TuzG96VyBW, Studio tab. Open for William.
- 2026-12-11: William picked Pick 1 A ("I think database is the best option here yes") and Pick 3 A ("standins are fine for now"). Pick 2: not the portal. "I think I want this to be like maybe an app ... i want it decoupled from the full wren portal for now (FOR NOW) discuss this with me more." He also asked how Granule, an overlay, fits the mockup's dedicated "Tune in time" view. Both are open for discussion.
- 2026-12-11: Pick 2 is a new option C, one app in two shells (William: "i agree with C"). The app is its own project, apart from the portal: a Mac shell (Tauri) reads takes from disk and renders, and the web build serves phone review and marks. Both read the same rows through Wren's API, so it can merge into Wren later. The other options were A, a web app of its own (Stanley Studio's model: every take uploads first), and B, a Mac app only (DaVinci's model: no phone).
- 2026-12-11: the split. The studio app owns structure: beats, shots, takes, shot order. Granule owns values and stays an overlay: in a video it is the popover plus one time row (the part's bar, its curve, a loop of its span). No standing parts list and no lane panel in Granule. The Cut page's shot strip is the only full-width strip.
- 2026-12-11: the cut model is anchors (William: "i think the anchors make sense"). The main row is the shots in order, each a take with its kept spans. Sounds, music cues, titles, effects and cutaways are pins: each is glued to an anchor (a cut, a word, a shot edge, a beat, a moment in a take) with an offset, and may run over the next shot. Holds protect a pause. Cleanup passes skip holds, and pinned sounds survive a removed pause. No user tracks, no mixer.
- 2026-12-11: colour grading is a requirement (William: "that should be a requirement too"). Per shot: exposure, white balance, wheels, curves, LUT, looks, all Granule values; agent balance and shot match; scopes in Cut; export grades the full-bit-depth source.
- 2026-12-11: open: generated shots (Claude + Blender, a Rust option later) as a take source; the Mac shell (Electron vs GPUI, Discord Phoenix as a reference) and the renderer.
- 2026-12-11: native spike (WA-1685, canon `topics/video-editing/builds/2026-12-11-native-spike`, 691f39e7). GPUI shell, AVFoundation hardware decode, wgpu engine, a 28-shot cut of 4K takes. (1) Playback: real time over 0.5 s cuts, every source frame shown (24/25/30 fps), engine 2–6 ms a frame at 1080p preview, ~60 MB memory; UI draws ~115 fps in front. A window not in front gets ~30 Hz from macOS, so 60 fps sources there show 30; 60 in front still needs William's eye. (2) Type-behind (Vision matte in the take's alpha) plus a per-shot grade in wgpu; the 4K HEVC export uses the same `Engine::render`: 29 s film in 20 s, 69 MB peak. (3) The Granule popover draws in GPUI over the frame; knobs retune the paused frame live. Result: go native (GPUI shell + Rust GPU engine; phone reviews rendered drafts on the web). The Tauri line in Pick 2 C becomes GPUI. Export lessons are in the spike's README.
- 2026-12-11: William on the spike: "use that same sleek purple UI and ... make it look more like a high end technical editor". Purple tokens from mockup v2 are in the spike; the editor look is its own task with mockups (WA-1686).
- 2026-12-12: editor look and one UI with Granule (WA-1686). The studio uses Granule's card, folds, curve editor, marks and bar (mock round 4: https://claude.ai/artifact/Hjy1W7ssbR9rVgV8XzVjSv). Sharing: William picked A, one spec and two renderers ("sure lets go A"), over a web view in the GPUI app, a return to Tauri, and Granule rewritten in GPUI. Granule is the source of tokens, knob kinds, curve and spring math, formats and test vectors; the GPUI side reads them at build time and runs the vectors in its tests; a layout check compares box sizes. A UI change lands in Granule first and is ported in the same commit. Full options in vireo `designs/2026-12-07-granule.md`, decision log 12-12.
- 2026-12-12: effects render in wgpu (William: "sure lets do all wgpu. go fo rit."). Options were A, all effects in the wgpu engine (one renderer, preview = export, a port of the 22 mockups); B, wgpu preview and Remotion export (each effect written twice, drift checked by SSIM); C, the web frame runtime as an overlay on the native frame (two compositors, split export). Inside A: Vello (wgpu 30, Linebender) draws vectors and text; a small wgpu compositor of our own draws plates, CSS-style filters, blend modes, perspective and masks, as Vello has no filters or 3D. Skia (Chrome's own compositor, nearest to the mockups' CSS) was set aside: it is not wgpu and adds a C++ build. Knob tables stay in the mockups' TS and reach Rust as JSON at build time. Proof per effect: SSIM against its Remotion still. Task WA-1691; supersedes the Remotion build of WA-1673.
- 2026-12-12: effects run in the native app (WA-1691, canon 6025ff66). All 22 mockups are ported to wgpu, SSIM .94–.999 against Remotion. An effect is a pin on the cut, and its knobs are card rows with undo. Effects draw on a worker thread, so playback never waits on one. Export draws them too.
- 2026-12-12: film library (WA-1693). William: "we probably need a file management system for the diff films, folders etc. just basic stuff so its usable too." Store: local SQLite on this Mac (William picked it over Postgres now and over a folder per film). The tables carry Pick 1 A's names, so a later move to Postgres is a one-time copy. Trade-off: until that move, phone, render and publish cannot read films. Pick 1 A is deferred, not dropped.
- 2026-12-13: film library built (WA-1693, canon 116af18). The app opens on a library modelled on Frame.io v4: Recents, All films, folders, Recently deleted (30 days), a poster grid with hover scrub, a context menu, drag to a folder, drop to import, and undo. Films autosave to SQLite 400 ms after an edit. A missing take is flagged on its tile, the strip and the frame; export waits for Relink, and Relink fixes every film on that file. Test `SPIKE_DEMO=library`: 21 checks, 0 failed.
- 2026-12-13: nested folders and the glass look (WA-1697, canon c0b10143). Folders nest; the tree shows 2 levels and breadcrumbs show the rest. Move to picker, multi-select, drag onto tree rows and crumbs, a toast with Undo and Open. Rules: Canon set `ui-design-files` (FS-1 to FS-42). Look: window blur, glass sidebar, Granule's pop shadow and pills. Library test: 37 checks, 0 failed. Next by the build order: step 2, the board and shot list (the storyboard), in Emulsion.
- 2026-12-13: William on the timeline: step 4 (Cut) "is definitely underbaked we haven't built all the cuts / design languages we want. this is where most of the tuning happens." The player, strip and knobs exist; the cuts and design languages do not. Storyboard (step 2): three directions mocked on one plan (5 beats, 12 shots), https://claude.ai/artifact/7yR4QazqdeknPbnuERGDkq. A: beat columns of shot cards (Milanote, Boords). B: a shot-list table grouped by setup (StudioBinder). C (recommend): the board is the cut before the footage. Each planned shot is a slot on the cut strip with a stand-in; play runs the plan as a rough preview; "By setup" sorts the same slots into the shot list; a take fills its slot. C costs a change to the cut model (plan fields, a shot with no take). Open for William.
- 2026-12-13: storyboard direction, superseding the three-way pick above. William: A, B and C "dont really help with storyboarding from scratch"; storyboarding is a spectrum, from found footage (the clips set the constraints) to filming from scratch (fewer constraints), and needs "a clear way to put constraints out there". Constraints cover shots, sound and cuts, with preset libraries. Options: A, stages in a fixed order (simple, but early picks lock in); B, a living cut plus a rule list (a watchable cut at once, each rule re-cuts and shows what changed, any order; needs a fast re-cut and a score); C, chat only (rules hidden in chat, not values). William leans B with A's order as the question rail ("leaning to B and A but more B"). For found footage the first view is a footage map: the agent pulls a lot of footage and tags each moment, and William gets ideas by watching ("a footage map ykwim? thats hw i watn storyboarding"); an idea becomes a rule. From scratch: the same board, and an empty slot is a shot request. Mockup on a Kawhi aura edit (356 moments from 5 videos, THIRST bars 64–80): https://claude.ai/artifact/JnRyWVEW91W3iKm7GyjaSX. William: "uve captured the idea", "this is closer"; the look is not approved ("a lot of the ui is ai generated slop"). Next: the data model (plan = rules + slots + footage pool), then the footage map in Emulsion. A real tagger must read motion and the commentary, as one or four frames left most broadcast wides as guesses.
- 2026-12-13: the Board's data model (hard to change). Options: A, pool moments as SQLite rows (JSON per row, one pool for any film) and the plan inside the cut JSON; B, all in the cut JSON (simple, but each film copies the pool, and a re-tag must touch every film); C, everything in tables (plan, slots and rules queryable, but the cut and its plan can drift, and undo must span tables). Ranked by: one source for footage that many films share, the plan undoing with the cut in one step, little schema churn while the rules still change. Chose A. A rule names who set it (you, a preset, the agent with its why, the track), so the agent edits the plan through `emulsion plan rule … --why` and the Board shows the source. Built (canon 255f624f): `plan.rs` (types, `recut` solver, presets), `board.rs` (map, detail, plan panel), the Kawhi pool (356 moments tagged from frames plus motion, crowd and whisper words) and `SPIKE_DEMO=board` (10 checks). Not built: a moment's sound in the map. Next: William asked to take ideas from how Resolve, Premiere and the like organize footage; that pass reshapes the map.
- 2026-12-13: the Board's NLE pass (WA-1682, canon 3cb9b738). Research on Resolve, Premiere, Final Cut and Avid ranked what to take: search over words (Premiere's transcript search), favorite and reject in one key (FCP's F and Delete), metadata sort clusters (Resolve's), hover scrub (FCP's skimming), a tile size knob. Built: a map bar (search over plays and commentary words, Rows and Columns by kind, group, take, size or aura, Show All/Favorites/Unused, tile − / +), F/X/U rating (`Plan.rated`: a favorite scores +12 in the solver, a reject never goes in and frees a lock), star marks, hover scrub, take names in the detail. Too many columns shrink the tiles, then the grid scrolls sideways. Board test: 16 checks, 0 failed. Skipped: source tape (one long strip of all footage), saved smart collections, people bins (needs face tags), visual search, a moment's sound in the map. Open: the big frame does not act as a source monitor for the picked moment; the Long hold shape gives 20 shots against 19 slots.
- 2026-12-13: William on the Board's knobs: the NBA preset, the shapes and the aura score were made up; "hygiene" rules are not universal ("some might want titles interviews or other"). Direction: "principled parameters on all the transitions rooted in how they are made from code and then the UI evolves to support that"; his picks stay fully open ("maximum flexibility … to maximize creativity"); shapes are part of the storyboard; a brainstorm process to storyboard and iterate, with text and notes as "durable versions of the annotations from granule". Decision (hard to change), where planning notes live: A, a Granule sibling (own package and store, Granule's anchors and CLI style); B, inside Emulsion's library (simplest, Emulsion only); C, a mode in Granule (mixes two concerns); Vireo was ruled out (batches of judged samples do not fit a living plan; it fits comparing finished cut versions later). Ranked by: planning decoupled from immediate agent marks, any host later, one anchor model. William picked A, under the placeholder name notetaker ("use a placeholder notetaker name for now"). Order picked: Emulsion's own tokens read live, then Granule's overlay plus a Rust probe (Granule A), then 3 design directions as real themes, then William iterates with Granule. Transitions from code, notetaker and the brainstorm board come after.
- 2026-12-13: Emulsion's own look (WA-1700, WA-1702, canon 5cbe48b8). `assets/look/tune.json` holds 63 knobs in Granule's tune format, read live; every UI value reads it. Four directions in `assets/look/directions.json`: today (violet glass, Granule's kin), panel (Resolve: flat cool gray, orange selection, blue primary), studio (Final Cut: near-black, opaque sidebar, small corners, indigo), ink (line art: warm black, hairlines, square corners, paper-white accent, one vermilion mark). `emulsion look use <name>` switches; `look set <knob> <v> --why` tunes one value. Tests now run behind a full-screen app: a vendored gpui_platform_macos keeps presenting a covered window (`GPUI_DRAW_HIDDEN`). All 3 app tests pass in all 4 directions. Shots: `~/Pictures/ui-proof/emulsion/2026-12-13-look/compare-*.png`. Open for William: pick a direction (studio still sits close to today in the editor), then tune it.
- 2026-12-14: Blur motion from reel instagram-Dg0WMxQxsHx (WA-1707, canon 3a212fb0). gpui draws in one pass with no element layers, so it had no blur. William picked C (both): the vendored gpui adds `blur(px)` and `inert()`, and the Metal shaders blur sprites (9×9 Gaussian). Moves in `src/motion.rs`: enter, menus in and out, swaps, digits, icon swaps, the Board/Cut slide, the error shake. Every value is a `tune.json` knob. The animation review blocked it; fixed: instant timecode, slide from its live spot, menu exits, digits from .25, star pops only on a rating, image corners kept while blurred. Tests 37/14/16 and 20/20. Proof: canon `ui-proof/2026-12-14-blur.md`. Open for William: keep the 520 ms entrance (MV-30) or cap it at 300 ms (`motion.enter`).
- 2026-12-14: tuning across time, audit (WA-1727). Gaps, worst first: the agent cannot change the open film (its only write replaces the whole cut, and the app never reloads it); an answer is text with no change; marks are frame points with no span or target and drift after a trim; keys reach 3 title values; fade, cut-move and ramp shapes are fixed in code; no who or why on any change; a trim cannot be undone. William picked directions 1, 2 and 3 in that order ("do 1, 2, 3"): 1, one change log plus span marks (WA-1729); 2, keys on every knob and shape knobs (WA-1730); 3, record a take of a knob during playback (WA-1731). Held: the agent offers variants of a span; intra-turn and variant testing come later as their own talk (WA-1732).
- 2026-12-14: the change log (hard to change, WA-1729). Options: A, the cut stays the truth and an action log sits beside it in Granule's `tune.log` shape (id, at, by, why, changes, undo, redo, drop, revert); B, the log is the truth and the cut is a replay (merges are exact, but every reader changes and replay cost grows); C, snapshots with a diff on read (today; no who or why). Ranked by: one shape with Granule (William: "centralized around granule"), no change to readers, safe writes while the film is open. Chose A. A change is `{key, from, to}`: key is a JSON pointer into the cut by index, like anchors; shots and pins get ids when reorder lands, and anchors move with them. Rows in SQLite table `changes`. The app logs each commit as one action. The CLI (`emulsion get`, `emulsion set <film> <key> <value> --why`) writes the cut and its action in one transaction. Before every save the app applies the actions it has not seen, in the same write transaction, so neither side overwrites the other. No locks: the last write wins per value. Undo is per person (Granule's `stacksOf`); an agent's action gets "Undo this" in History. Marks gain a span, an anchor (shot plus offset, so a trim carries the mark) and a target key; an answer lists the action ids it made.
- 2026-12-14: the change log landed (WA-1729, canon 26da7c2e) as option A. Live agent writes land in about 0.5 s; History with Undo this; per-person ⌘Z; trim is one undo step; loop marks span their part; the mark card lists its answer's actions. `SPIKE_DEMO=log`: 9 in-app checks, the agent on a second connection. Next on William's ask (WA-1733): easy mark targets: a ruler range (from x s to y s), a cut between two shots (the transition), any part, and A-roll/B-roll tags.
- 2026-12-14: mark targets landed (WA-1733, canon 8d60c57). In mark mode a ruler drag past 0.2 s marks a range; a click marks a cut (a handle on each cut), a shot or a pin over its span, with the part's key as `target`. These marks are off the frame: the composer opens low on the frame, the dot sits on the ruler, and its card opens above. A-roll and B-roll are tags on the mark (what the note asks for), not a property of the shot; William has not confirmed that reading. `SPIKE_DEMO=log` now runs 14 checks.
