# Wren design palette: one sheet for grounds, surfaces, parts and motion (WA-1591)

William, 12-05: "a new reference sheet / design sheet / taste sheet for components (i.e. design palette) for wren", "especially focused on transitions, default backgrounds, etc. (transitions generally need to be cleaner, more expressive, more blur / fade in / out / user feedback based)". Also: "adding the new stuff related to agent interfaces with references".

## Target state

- One sheet shows Wren's whole look from the live code: the grounds (canvas, ground, window, paper, the glass wall in light and night), the three depths, corners, type, colour roles, the main parts, and every motion token, each with a replay button.
- Motion has one small vocabulary: enter, exit, swap, pop, press, list add and remove, panel. Each is a shared part or class in `packages/ui`, and each blurs and fades where the change is a real act or arrival.
- `DESIGN.md` says what ships: Raycast light (11-28), no leaf, no sweep, the new motion section and an Agent surfaces section that cites Canon's `ui-design-agent` lines.
- A test fails a part in `packages/ui` that writes its own corner size or uses the sparkle icon in agent UI.

## Non-goals

- No new look. The palette shows Raycast light and Raycast night as they ship.
- No change to clients' looks or the glass rules (D4 of `2026-11-26-raycast-light.md`).
- The turn-peeks rebuild to these rules is the next step (same task), not part of the sheet.

## D1. Where the palette lives

| Option | How | For | Against |
|---|---|---|---|
| A. Storybook `Foundations/*` stories in `packages/ui` | stories read the live tokens (`getComputedStyle`) and render the real parts | the truth is the code; both looks and the glass come from the toolbar; motion plays live with replay | only in Storybook (local, or a static build) |
| B. An HTML artifact like `designs/2026-10-20-design-language/` | a hand-written page of values | easy to share by link | a copy: it drifts within days (FL-1); the old artifact already says leaf and sweep |
| C. `DESIGN.md` only | text and tables | one file | motion cannot be seen in text |

Ranked by: one source of truth > motion visible > easy to share. **Picked A**, with `DESIGN.md` naming each story. The old artifact stays as history.

## D2. How motion is built

| Option | How | For | Against |
|---|---|---|---|
| A. CSS only | `@starting-style` for enter, keyframes, `transition` | no JS | no exit on unmount; keyframes restart from zero on a quick retrigger (MV-19) |
| B. Motion presets in `motion.tsx` + CSS for press and hover | `Appear`, `Swap`, `Pop`, `Leaves` (exists) on `AnimatePresence`; press and colour stay CSS transitions | exits, interrupts from the live value (MO-29), `popLayout` for lists; Motion 14 is already a dependency | two places hold numbers (TS and CSS) |
| C. View Transitions API for swaps | `document.startViewTransition` | morphs between whole states | one at a time per document; a second transition cuts the first; poor for many small swaps |

Ranked by: exits and interrupts work > one source > less code. **Picked B.** The numbers live once in `motion.tsx` (`MOTION`); CSS gets the same values as `--ui-*` custom properties in `tailwind.css`, and `motion.test.ts` checks the two match.

## D3. The motion vocabulary

Sources: Canon `ui-design-animate` (MV), `ui-design-motion` (MO), the research in this task (Emil Kowalski, Motion docs, Apple's spring talk, Material 3). Blur stays small: at most 4 px on a part, never on a full-screen layer (FR-8).

| Token | What moves | Numbers | When |
|---|---|---|---|
| press | scale | 0.97 (0.985 on a card), 100 ms ease-out, on pointer-down | every pressable part (MV-13) |
| enter | opacity 0 → 1, y 6 → 0, blur 4 → 0 px | 200 ms `--ui-ease` | content that arrives because of an act or new data |
| exit | opacity → 0, y 0 → −4, blur 0 → 2 px | 120 ms `LEAVE` | the same content when it goes (MO-7) |
| swap | old: opacity → 0, blur 2 px; new: opacity 0 → 1, blur 2 → 0, scale 0.97 → 1 | out 100 ms, in 160 ms, `popLayout` | a label, a value, a pane's content that changes in place (MV-17) |
| pop | opacity, scale 0.93 → 1, blur 3 → 0, from the trigger | 180 ms, spring bounce 0.15 | popovers, toasts, a picked chip |
| list add / remove | add: as enter; remove: opacity → 0, scale 0.97; the rest move by `layout` | 200 / 120 ms; siblings spring 0.3 s, no bounce | rows, chat turns, steps (`Leaves`) |
| panel | translate 100% → 0; no blur on the panel | open 280 ms, close 200 ms | side panel, sheets |
| instant | nothing | 0 | keyboard moves, the command palette, a repeat tooltip (MV-1, MV-10) |

Reduced motion: no translate, scale or blur; a 120 ms opacity fade stays, so feedback stays (MO-27).

**The Real Event Rule** changes from "no entrance choreography" to: motion answers an act or an arrival. Content that arrives because the person acted, or because new data came, enters with blur and fade. Nothing moves at rest, and a page load shows the known frame at once.

## D4. Agent surfaces

`DESIGN.md` gets a section for the agent's parts (`agent-thread`, `agent-peeks`, `agent-picks`, `agent-steps`, `agent-queued`, side panel). Each rule names its Canon line (`ui-design-agent`, AG) and the Wren part that follows it.

## D5. Holding the corners

185 own corner sizes sit in 36 files of `packages/ui` today (`rounded-[Npx]`, `border-radius: N`).

| Option | For | Against |
|---|---|---|
| A. Fail all now | one rule, at once | a wide refactor across research, metro and the explorer, outside this task |
| B. A ratchet: `corners-baseline.json` holds each file's count; a count may only fall, and a new file starts at 0 | stops new drift today; each rebuild lowers its file | old drift stays until its file is touched |
| C. No check | no work | the turn-peeks drift happens again |

**Picked B** (`corners.test.ts`). The same test fails the sparkle icon in agent parts and the shell; Anton's mark (`agent`) replaces it.

## D6. Agentation's motion (WA-1612)

William, 12-06: "agentation has clean ui animations (the ease in ease out / user feedback) it feels quite seamless adopt that into wren motion. so i want blur effects where applicable, everything to have an intentional animation behind it." Source: agentation 3.1.2's CSS (`node_modules/agentation/dist`). We port its numbers and write our own keyframes (it is PolyForm Shield; wren is public).

What makes it feel smooth:
1. **Split timings.** Opacity lands first, blur clears next, the move settles last: its toolbar fades in 240 ms, unblurs in 300 ms and scales in 420 ms. The eye reads it as one object coming into focus.
2. **Two curves.** Moves on a strong expo-out, `cubic-bezier(0.19, 1, 0.22, 1)` (`--ui-expo`); popups on a short overshoot, `cubic-bezier(0.34, 1.56, 0.64, 1)` (`--ui-back`).
3. **Quick exits.** In 200 to 300 ms, out in 135 to 150 ms.
4. **Firm press.** An icon button shrinks to 0.92 in 100 ms.
5. **Warm tooltips.** The first waits 850 ms; the next ones open at once.
6. **Counts roll.** A number moves out by 110% of its height and the new one comes in from the other side, 250 ms.
7. **Commit squish.** A confirm goes 1 → 0.94 → 1.06 → 1 in 220 ms.

Every number below is a Granule knob (`packages/ui/tune.json`), so William tunes them by hand.

| Part | Now | New | Seen | Purpose |
|---|---|---|---|---|
| Content that enters (`Appear`, `.ui-enter`) | one 200 ms timing | fade 180, blur 240, rise 300 ms on `--ui-expo` | tens a day | arrival |
| Exit | 120 ms | 140 ms, `LEAVE` | tens a day | gone, quickly |
| Icon button press | none | scale 0.92, 100 ms | tens a day | feedback |
| Text button press | 3 px sink (artifact) | unchanged: the artifact wins (source 1) | tens a day | feedback |
| Menu, popover, select | zoom and slide 100 to 200 ms | from the trigger: scale 0.95, y 4, blur 3 → rest, 200 ms `--ui-back`; out 140 ms | tens a day | where it came from |
| Dialog | zoom 150 ms | scale 0.96, blur 4 → rest, 240 ms `--ui-back`; out 140 ms | occasional | focus |
| Tooltip (`hint`) | wait 400, fade 120 ms | wait 850 (MO-31), warm 300; scale 0.95, y 4, blur 2 → rest, 120 ms; a warm one shows with no motion (MV-10) | tens a day | explanation |
| A count that changes | instant | rolls, 250 ms `LEAVE`, blur 2 | tens a day | a value changed (MO-3) |
| Confirm (a pick, an approve) | none or MO-18 pop | squish 1 → 0.94 → 1.06 → 1, 220 ms | tens a day | a commit landed |
| Size change (a pill, a segmented thumb) | various | 360 ms `--ui-expo` | tens a day | the same thing, resized |

Clashes, each settled by William's call ("adopt that"):
- The popup overshoot breaks MV-23 (no bounce on a menu that fades in). Agentation's feel depends on it. The curve is one constant, so undoing it is one line.
- The 300 ms rise and 360 ms morph sit at or past MV-9's 300 ms cap, which is still an open question (`conflict-ui-motion-duration-cap`). Both are knobs.

Not adopted: its entrance spin (`rotate(90deg)`), and scale 0.4 to 0 starts (MV-12) except inside a part that grows.

Reduced motion: the artifact's rule holds (source 1): CSS motion stops outright, the new classes too (`tailwind.css`, `prefers-reduced-motion` and `data-motion="less"`). JS parts (`Appear`, `RollingNumber`, `popProps`) keep a `lessMs` fade. This beats MO-27 and MV-35, and D3's "a 120 ms fade stays" holds for the JS parts only.

Icon press: scale only, on the press token; the icon sizes drop the text button's 1 px sink.

Order: vocabulary and knobs, then the shared parts above, then the hard-coded spots (WA-1610). The `agent-*` parts are wren v2's: they get this table.

## Proof

- Story shots of every `Foundations/*` story at 390 and 1280, light and night, glass on and off.
- Motion: each token's story filmed (stagefilm web recipe) and read frame by frame.
- `gates.sh ui` once at hand-off.

## Open

- `--ui-ink-3` (`#414148`) sits close to `--ui-ink-2` (`#3a3a42`), so labels barely step down from body text. It is v116's deep ink, set for contrast. Owner: William.

## Log

- 12-05: D1 picked A, D2 picked B, D3 numbers from the research (Emil Kowalski, Motion docs, Apple WWDC23 springs, Material 3), D5 picked B. Built: `MOTION` and `Appear`, `Swap`, `popProps` in `motion.tsx`; `--ui-motion-*`, `.ui-enter`, `.ui-press`; stories `Foundations/Palette` and `Foundations/Motion`; DESIGN.md brought to Raycast light, with new Motion and Agent surfaces sections. Each motion story filmed and read frame by frame.
- 12-06: D6, Agentation's motion, from William's call (WA-1612).
- 12-06: WA-1610. Hard-coded motion moved onto knobs, so a Granule tune reaches every kit part and the listed portal spots. New knobs: `state.ms` 150 (hover, colour, fill), `flight.ms` 280 (agent door), `camera.ms` 180 (graph pan and zoom, keys move it often). `settle` gains a CSS var. `panel` now holds the side panel's live 160/140 ms (redesign D3), and the panel reads it. Time changes: expand and collapse, segmented pill, progress width, card margins and the rows-to-cards switch now use `morph` (360 ms `--ui-expo`). The board's card fly and reorder use `settle` (300 ms). The Steps status line uses `swap`. Exceptions: looping spinners, shimmers and carets; the 1.4 s change wash; peers' mark transitions; wren v2's `agent-*` parts (WA-1614). Left for later: canon post-detail, post-parts, creator-posts and studio projects, held by WA-1582.
