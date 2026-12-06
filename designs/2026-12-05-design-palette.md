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

## Proof

- Story shots of every `Foundations/*` story at 390 and 1280, light and night, glass on and off.
- Motion: each token's story filmed (stagefilm web recipe) and read frame by frame.
- `gates.sh ui` once at hand-off.

## Open

- `--ui-ink-3` (`#414148`) sits close to `--ui-ink-2` (`#3a3a42`), so labels barely step down from body text. It is v116's deep ink, set for contrast. Owner: William.

## Log

- 12-05: D1 picked A, D2 picked B, D3 numbers from the research (Emil Kowalski, Motion docs, Apple WWDC23 springs, Material 3), D5 picked B. Built: `MOTION` and `Appear`, `Swap`, `popProps` in `motion.tsx`; `--ui-motion-*`, `.ui-enter`, `.ui-press`; stories `Foundations/Palette` and `Foundations/Motion`; DESIGN.md brought to Raycast light, with new Motion and Agent surfaces sections. Each motion story filmed and read frame by frame.
