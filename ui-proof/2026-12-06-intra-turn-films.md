---
title: Intra-turn picks before send, on the message, and four whole-turn films
covers:
  - packages/ui/src/agent-peeks.tsx 553a5886d6278692359e4b8a595da9ef5e1859dd
  - packages/ui/src/agent-parts.tsx bbcbed1a2cc2be6de378c330ada7d621b9ab3cd9
  - packages/ui/src/agent-thread.tsx 5a77a5b491cf35521c608646e42e196765b82458
  - packages/ui/src/fixtures/films.ts aa39be2e8bed2da145756459796e17a6f8993a19
  - packages/ui/src/fixtures/peeks.ts dad6eac7104a263694c6a7cc87e0ae58eb604d56
  - packages/ui/src/agent-peeks.stories.tsx 8b815618652cfee8dfa5bbe9b3c174dcdfa3a5b0
  - packages/ui/src/controls.tsx (this task's hunk: ButtonFace; WA-1608 hunks in Range are not covered)
  - packages/ui/src/tailwind.css (this task's hunk: --ui-raise-focus)
---

## Precedent

PT-21 (the side chat) and AG-18 (part map, place per call). Reference: the intra-turn demo (demos.liubruce.me/intra-turn) and the X post William sent; the picks show before Enter and ride the user's message after it (Decision 5 A).

## States

| State | Shot |
|---|---|
| Typing, the dock fills with the agent's guesses (tiles, chips) | ~/Pictures/ui-proof/wren/intra-turn-films/shots/film-site-at5400-{390,1280}-{light,dark}.png |
| Style faces in tiles | shots/fixed/film-export-at5400-*.png (390 light: shots/chk-film-export-390.png) |
| Steppers, dates, place | shots/fixed/film-trip-at12500-*.png |
| Dates range picker open (popover at 1280, sheet at 390) | shots/film-trip-at9000-*.png |
| Sent: picks under the message, still switches while the turn runs | shots/film-export-at12500-*.png, shots/film-trip-at18500-*.png |
| Agent asks mid-turn; blank to fill | shots/film-winback-at6000-*.png, shots/film-export-at12500-*.png |
| Done, picks line wraps at 390 | shots/fixed/film-winback-at30000-*.png, shots/fixed/film-site-at30000-*.png |
| Worst case | shots/turn-worst-*.png |

## Worst case

Story `agent-peeks--turn-worst` (long and unicode labels, eleven inboxes, open and blank states): shots/turn-worst-{390,1280}-{light,dark}.png. The winback film is the longest dock (7 rows); it fits under the 460 px cap.

## Transitions

Four films read frame by frame from 1 fps contact sheets (films/*-sheet.png): type → dock grows → tweak → send → dock closes, picks arrive under the message → mid-turn ask → done. Films: ~/Pictures/ui-proof/wren/intra-turn-films/films/{site,export,trip,winback}.mp4 (2560×1440, 25 fps, crf 16, yuv420p). Two takes were spoiled by a peer's HMR reload and a Vite error overlay; both shot again.

## Checks

box-fit: 1 finding kind (clip INPUT): false alarm, Base UI's 1 px hidden number input behind the stepper. tells: 1 FAIL (a shadow literal on the box focus ring), fixed with the `--ui-raise-focus` token. Story tests: agent-peeks 18/18, agent-thread 22/22. Unit: agent-peeks.test.ts 4/4.

## Review

~/Pictures/ui-proof/wren/intra-turn-films/review2.md (Sonnet, fresh). Fixed: #4 stepper rows touched; #5 a "·" hung at each wrapped line end of the picks line. Pushed back: #1 a popover floats over the rows below its word (Base UI popover, the Linear date picker); #2 turn-worst stacks every state on purpose; #3 the line under the message follows the person's last pick and the ack says so; #6 tiles ring by who set them (Decision 2), chips show the pick by fill; #7 tile edges are the `--ui-hair` token; #8 and #12 the dock-before-send story predates this change; #9 the "Done" footer is the turn status (WA-1600); #10 the chip words are the fixture's and read alone in the picks line; #11 the blank opens its field on click (Decision 1).

## Not checked

Hover previews; reduced motion on the new rows; a live model behind the pre-send picks (the fixture plays them).
