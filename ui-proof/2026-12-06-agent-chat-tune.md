---
title: Agent chat tune: typed parts per call, colour roles, D3 box for the call that waits (WA-1600)
covers:
  - packages/ui/src/agent-peeks.tsx 64380cb26ffdafa8bcf157bd941de19bdaf9910a
  - packages/ui/src/agent-peeks.stories.tsx 88bb7c8afe36c6e3e1637a3dee59c28b5fdc95c2
  - packages/ui/src/agent-peeks.test.ts ed0c547bcc0822ace842c69f3f86faad0b465390
  - packages/ui/src/controls.tsx 248d739d1098f57e9e3bcb5f8af962d992b4ea5f
  - packages/ui/src/tailwind.css 242c53c3095b9a41f651b1c1fa038a1aecc755bf
  - packages/ui/src/fixtures/peeks.ts fe72783d04c1005960fe5a135a87c6e22f1c92e0
  - packages/ui/src/fixtures/index.ts c9810aeaa5f9c406af05e9cc82ca99e0ce88116f
---

## Precedent

Bruce Liu's intra-turn demo (marks in the sentence, the popover under the word) and the X post's turn (a large value over its control, one ask where you type). Shots: ~/Pictures/ui-proof/wren/agent-chat-tune/ref-bl-sheet.png, ref-pb-sheet.png (the blank popover), ref-x-sheet.png, ref-x-all.png. Placement per William's D3 pick: the call that waits sits in the box; `card: true` makes a card (D2); the rest stay words (D1). The pick sheet he chose from: pick-sheet.png.

## States

All in ~/Pictures/ui-proof/wren/agent-chat-tune/, each at 390 and 1280, light and dark (`<story>[-<popover>]-<width>-<look>.png`).

| State | Shot |
|---|---|
| Live turn: guess dotted, yours solid blue on its tint, open dashed; the call that waits in the box with "Use this", the pointer to the blank | turn-{390,1280}-* |
| A count popover (stepper, large value head) | turn-popcount-* |
| Pick-any popover (sheet at 390) | turn-popfields-* |
| Range popover | turn-popsince-* |
| Day chips popover | turn-popday-* |
| Answered from the box: the row leaves, the word lands in the log | turn-answered-* |

## Worst case

TurnWorst story (`agent-peeks--turn-worst`, fixture TURN_WORST): a 40-char option, 12 options, the top of a range, all 7 picked as a card (D2), a pending and a missed switch, a long wait question with 11 options and a long mailbox name. Shots: turn-worst-*, turn-worst-popsort-* (12 options, a 2-line option). Breaks found and fixed: the 2-line option row sat tight (now padded 6 px); option text sat 8 px in from the question (now one edge).

## Transitions

Filmed at 30 fps (Playwright recordVideo, Turn story, a pick in the box) and read frame by frame: the check moves, the log word swaps to solid blue, then the box row fades and blurs out as the box shrinks over about 170 ms. No jump. answer-leave-30fps.png, answer-flow-8fps.png. The popover open (180 ms) and the value swap are the motion of WA-1595, unchanged here.

## Checks

box-fit: 0 findings. tells: 1 FAIL on changed lines, a false alarm: `--ui-knob` at tailwind.css:184 is in the `:root` token block; the check flags every token there (`--ui-raise`, `--ui-link`). The thumb's colour literal moved into it from controls.tsx. Story tests: agent-peeks 13/13. Unit: agent-peeks.test.ts 3/3. `peers check ui`: pass.

## Review

~/Pictures/ui-proof/wren/agent-chat-tune/review-transcript.jsonl (Sonnet, blind). Fixed:
- 4: the box question leads in ink, 14 px medium.
- 6: the pale column was the footer fade on the story's gradient ground; the story now sits on paper, as the side chat does.
- 8: option rows pad 6 px, the picked row gets a 4% ink tint.
- 13: options share the question's left edge.
- Tells: the slider thumb shadow is the `--ui-knob` token.

Push-backs:
- 1: the sheet scrim is the shared `--ui-scrim` from the artifact; the mauve came from the story's gradient, gone on paper.
- 2: the popover opens under its word as in Bruce's reference; the word it changes stays in view above it.
- 3: the Stop disc and the checkboxes in ink follow DESIGN.md's primary (Raycast light).
- 5: the box bands are the AG-10 stack (dock rows on the composer), decided in WA-1591.
- 7: the D2 card is William's per-call pick; the count head is the X reference's large value.
- 9: the selected day chip is the one chip look of DESIGN.md:429; the head shows the value large.
- 10: the grey fill on an open word is the reference's blank slot (65% / 30%).
- 11: marks already set `box-decoration-break: clone`.
- 12: the missed line sits 8 px under the card and 12 px over the next sentence.
- 13 (arrow, icon): ↵ is the Enter key hint, not an icon; "Picked for you" carries its label.

## Not checked

Touch drag on the range at 390 on a real phone. Screen reader pass. The portal page (stories only).
