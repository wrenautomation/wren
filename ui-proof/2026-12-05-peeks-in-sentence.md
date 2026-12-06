---
title: Turn peeks: picks inside the sentence (WA-1595)
covers:
  - packages/ui/src/agent-peeks.tsx cdf6cbc51c0a0e8df23bdde97a969dd2bf597e1e
  - packages/ui/src/agent-peeks.stories.tsx 71777168a9a2a92217cecf29d54a47bc1b351710
  - packages/ui/src/agent-thread.tsx 5af3ad6238e4e2380339f656153507623186ff84
  - packages/ui/src/agent-steps.tsx 128dfc9bba95bba6adf234050d7c845217b83df2
  - packages/ui/src/tailwind.css 55d2dcd156e71887f33361a3d203e7f60eb27852
  - packages/ui/src/fixtures/peeks.ts d88bf0309c0e6b217476f5d265cc7b22b8231be8
  - packages/ui/src/icons.tsx 126232143596c19c5a230f5b0f98db8aab22641b
  - packages/ui/src/motion.tsx 2a1fc8a99b625066006465e3c651ee78bae30e7f
---

## Precedent

Bruce Liu's intra-turn demo (demos.liubruce.me/intra-turn): each call is a word in the agent's sentence. Dotted for a guess, solid once set, grey words for a blank; a click opens the options under the word. Values ported from its CSS (`mark-ghost`, `mark-solid`, `blank-slot`, the 7% lift, arrive 520 ms). Side by side: ~/Pictures/ui-proof/wren/peeks-in-sentence/side-by-side.png (top: reference; bottom: ours).

Differences on purpose: chips keep wren's control corner (DESIGN.md Three Corners), not round pills. A choice has no "Something else"; a free answer goes through the composer.

## States

All in ~/Pictures/ui-proof/wren/peeks-in-sentence/, each at 390 and 1280, light and dark (`<story>[-<moment>]-<width>-<look>.png`).

| State | Shot |
|---|---|
| Plan: one sentence, a guess (dotted), a filled blank (solid), an open blank as its own sentence | plan-* |
| Choice after a switch: pending shimmer, then applied with its redo line; its popover | choice-*, choice-popsort-* |
| Blank filled from its popover; the filled popover (editable while live) | blank-*, blank-popoffer-* |
| Needs you: the wait with its options, the pointer to an open blank; a pending choice's popover (sheet at 390) | dock-*, dock-popfmt-* |
| Before you send: the reading and a missing name | dock-before-send-* |
| Log copies: picked, applied, too late, never landed; read-only popover | log-copies-*, log-copies-popsort-* |
| Live flows mid-turn and at the end | flow-export-at{12400,18600,26000}-*, flow-emails-at{5600,14400,15400,24000}-*, flow-review-at10200-*, flow-name-check-at4000-* |
| "Picked for you" with the `agent` mark | icon-{light,dark}.png |
| Work group (agent-steps in the thread): open, running, failed | work-{steps,running,failed}-* |

## Transitions

Filmed (Playwright recordVideo, FlowExport) and read frame by frame:
- Switch: the cursor goes to the dotted word, the word lifts, the popover opens under it with the pick filled; the pick closes it and the new value swaps in from a blur. beat-switch.png
- Fill: the cursor draws over the popover (it hid under it before: `z-60`); the field takes focus, Enter closes it and the grey words swap to your words. beat-cursor-fill.png

## Checks

- box-fit: 0 findings over 88 shots (76 peek states, 12 work group).
- Writing tells (`writing-tells/checks/tells.sh`): 0 FAIL, 0 WARN on the new UI words and fixture sentences.
- UI tells (`ui-design/checks/tells.mjs`) on the 8 changed files: 0 findings on changed lines. 33 FAIL on old lines (token-block colour literals, sonner and segment width transitions, `.ui-act` opacity); not in this diff.
- `peers check ui`: pass. Story tests: agent-peeks 10/10, agent-thread 22/22 (it renders agent-steps; agent-steps has no story file).
- Corners ratchet: agent-peeks 5 to 0, agent-steps 5 to 3. The stack and the dock use `--ui-radius-panel`. The mark corner is `--ui-radius` / 4; DESIGN.md names it as the one exception to the Three Corners Rule. The ratchet regex passes it because it skips `calc()`.

## Review

Fresh-eye reviewer (Opus, no context): 12 findings. Fixed:
1. The dock question split into two squeezed columns at 390: it is now one wrapping line.
2. The standalone dock's bottom was cut: its height clip cut the raise shadow. The raise is gone (a hair ring only).
3. A filled blank's popover had no way to change it: in a live turn it shows the field with your words.
4. Blank words read as set values ("unnamed", "an offer"): every slot is a question ("what name", "which offer", "which columns").
5. The open icon read as a radio: it is a dashed circle (`blank`).
6. "Picked for you" read as a calendar (`bot` at 12 px): it is the `agent` mark (DESIGN.md: Anton's mark is the agent).
7. The answered question had no period: "Who opens the file? Clients, in a spreadsheet."
8. The popover focused the first chip, not the pick: `initialFocus` goes to the value in force. (The ring in the shot came from the script's Escape key.)

Pushed back:
- The pending word against a blank: the shimmer moves, and its line is solid; the blank's line is faint. The popover says "Lands at its next step".
- The composer outline in the films: it is the box's focus ring.
- A ghost sheet on the phone: a frame mid-exit; one second later it is gone (flow-emails-at15400-390-*).
- The state words ("You set. Applied", "Never landed"): kept from the WA-1591 pass.
