# Video effects: the Granule mockups in prod (Granule M5, WA-1669)

Status: picked (12-11): Pick 1 A, Pick 2 A. Ready to build.

## Goal

The 13 mockups in canon `topics/video-editing/builds/2026-12-10-granule-video` become effects the
agent places on a real edit, and William tunes on the Finish page. Same knob table, same look,
on Wren's own frame runtime.

Target: the agent runs `wren video effects` on an edit. It places, for example, an impact cut on
each hard cut of a Short and a clock stamp on each day change, each with a why. The Finish preview
draws them over his recording. He clicks one: its knobs show (curve, timing, size, copy). He drags,
the preview plays the new value, a release saves to the edit. The export draws the same frames.

## What is proven (12-10)

- The mockups run unchanged on `packages/starling/studio/frames/runtime.tsx` through a 50-line shim
  (canon 72d7a55d). 6 mockups shot through Wren's `Player`, 0 errors.
- SSIM against Remotion at the same frame: 4 at .985 to 1.000. impact-cut .924: another seeded
  random, so other speed-line angles. zoom-out-chain .792: the runtime seeks half a frame in, so
  29.97 fps footage lands one footage frame later. Layouts are equal in all 6.
- The runtime lacked 4 parts the mockups use: `startFrom` on a video, `Freeze`, a seeded
  `random` and `Easing.bezier`. Build step 1 closes the gap.

## Pick 1: how an effect enters an edit

| Option | How | Good | Bad |
|---|---|---|---|
| **A. Effects on the edit** (recommend) | `video_edits.effects: Effect[]`, each `{ id, kind, at, frames, only?, knobs, why, by }`. Long and Short draw each over the cut at `at`, as they draw `overlays` and `sounds` now | Over his own recording; the Finish page already plays and drags overlays; the agent places them like `wren video sounds` | A migration; each mockup must take the edit's picture as its input instead of stock clips |
| B. Own compositions | Each mockup is a `COMPOSITIONS` entry; it renders to its own file; the cut splices it in | No schema change; a mockup renders alone | Not over his recording; a second render per insert; no place to tune it in context |
| C. Both | A as the product; each kind also gets a `COMPOSITIONS` entry for a render alone | Standalone renders for posts and the mockup gallery | One more line per kind; little use beyond the gallery |

A wins on the result: an effect only means something on his footage. The kinds keep one component
each, so a later C costs one registry line per kind.

## Pick 2: where a knob value lives

The 12-10 decision C puts values in `tune.json` for the build. Prod needs a value per edit too.

| Option | How | Good | Bad |
|---|---|---|---|
| **A. Two layers** (recommend) | Start in the knob table; house value in `tune.json` (repo, Granule dev); a per-effect value in `effects[i].knobs`. Read: effect, else house, else start | Matches decision C and M5 ("video values live in `video_edits`"); one edit's tuning never moves another; "a value I set the same way each time becomes the default" is the agent moving an effect value into `tune.json` | Two places to look; the popover must show which layer a value comes from |
| B. Per edit only | Every value on the edit row | One place | No house style; each edit starts from code; nothing to learn into |
| C. House only | `tune.json` alone, as the build does | Simplest | Tuning one edit moves every edit; does not work in the prod editor |

## Build, once picked

1. **Runtime.** Done 12-10, as it serves every option: `Freeze` and `random` are in
   `frames/runtime.tsx` (955dced23, with tests). Curves use Granule's `easeOf` from
   `granule/frames` (0.14.1, no dependencies), not a second solver. The kinds use the runtime's
   `Video trimBefore` for `startFrom`.
2. **Kinds.** `packages/starling/studio/effects/<kind>.tsx` plus `<kind>.knobs.ts` (Granule
   `frameKnobs`, unchanged tables) and the kit (`Grain`, `Field`, `Digit`, `Rounds`, `Impact`).
   Strict TS (the build's code was never under wren's tsconfig). Input: the edit's picture at the
   effect's moment, not stock clips. The kinds that need several shots (zoom-out-chain, tile-flip,
   match-cut) take the next N cuts. Every option of both picks needs this step: a kind takes its
   knob values as props wherever they live. `granule/frames` imports only React and Granule's own
   pure modules (all of Granule's peers are optional), so `@william_jin/granule` in studio adds no
   Vite or Playwright to a render. Copy waits on WA-1674 (`vireo/designs/2026-12-10-granule-text-knobs.md`).
3. **Store.** Migration: `video_edits.effects jsonb not null default '[]'`. `src/effects.ts`:
   schema, `placeEffect`, `setEffectKnob` (a `runs` row with the why, like `edit.ts`).
4. **Draw.** `Long` and `Short` draw `effects` in `compositions/index.tsx`, under the captions.
5. **Agent.** `wren video effects <edit> [--kind]`: proposes placements from the words and cuts,
   each with a why and `by: agent`. Skill line in `video-editing`.
6. **Finish page.** Effects show on the preview as boxes, as overlays do. A click picks one; its
   knobs show in the side panel through Granule's controls (curve editor, sliders, color). A
   release saves through `setEffectKnob`. The value pill shows the layer (edit, house, start).
   Proof by `ui-design` at 390 and 1280.
7. **Learn.** `wren video effects learn`: a knob set the same way on 3 edits becomes a `tune.json`
   proposal, with the edits as the why.

## Granule changes

- `frameKnobs` takes a host `save(key, value)`; today it saves only to `tune.json` through the
  Vite route. The Finish page passes `setEffectKnob`. Granule still imports nothing from wren.
- The popover shows a value's layer, and "Make house value" moves an edit value into `tune.json`.

## Why not landed tonight (12-10)

- Both picks above set the schema and the save path. They are hard to change and they are
  William's.
- Step 3 is a prod migration and step 6 is prod UI with a full proof; a deploy past midnight with
  no one watching is the wrong risk.
- The bridge proof was the open risk. It is closed, so the build is now plain work.

## Decision log

- 2026-12-10: written after the bridge proof (canon 72d7a55d). Recommend A and A. Open for William.
- 2026-12-10: step 1 done before the picks, since every option needs it (wren 955dced23, granule 0.14.1).
- 2026-12-10: step 2 named as pick-independent; held for daylight, as it adds a Granule dependency to studio and has no caller until step 4. 13 mockups now (safe-zones, shape-morph).
- 2026-12-11: William picked A and A ("i agree with your recommended").
- 2026-12-12: superseded for films. William picked all-wgpu: the effects port to the native engine (WA-1691, film studio doc 12-12). This doc's Remotion and Finish-page build does not go ahead.
