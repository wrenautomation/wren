---
title: Agent parts on the motion v2 knobs
covers:
  - packages/ui/src/agent-cards.tsx 23fffe92fca79b10128139b57629f452dc194dfb
  - packages/ui/src/agent-chats.tsx 3282ab624d1177cb7da1fe7e27c343304df39416
  - packages/ui/src/agent-confirm.tsx 0541d405cf9d69bc365026cbf64eab10ae2c0694
  - packages/ui/src/agent-parts.tsx d00541b749ce7e33b425c30cb4acd94ca5bfa0f0
  - packages/ui/src/agent-peeks.tsx b64868c8892e0c2a7f469b13b60c852f6a6f1b84
  - packages/ui/src/agent-picks.tsx 8a8683075b75dc457e2c617816ee4d7bae3d96ad
  - packages/ui/src/agent-queued.tsx 1f0c3bbbc416afe1ded192958085bbad64c49fb4
  - packages/ui/src/agent-sees.tsx b0f97651f1b1660c3f8c70951629b20a80af5d2d
  - packages/ui/src/agent-steps.tsx bedce9e31931299eae56e50957877106b29dc7e3
  - packages/ui/src/agent-thread.tsx ba1368d2f5de760db90ca7f2cf56eca19ad8c176
  - packages/ui/src/agent-changes.tsx f547ba98e7a90ee225790832601ad2e28c146719
---

## Precedent

D6 in designs/2026-12-05-design-palette.md (motion v2, Agentation feel, William 12-06; WA-1612). No layout change: timings and classes only.

## States

| State | Shot |
|---|---|
| Open choice (390, 1280, light, dark) | ~/Pictures/ui-proof/wren/motion-v2-agent/iframe-html-id-agent-thread--choice-viewMode-story-{light,dark}-{390,1280}.png |
| Confirm card (390, 1280, light, dark) | ~/Pictures/ui-proof/wren/motion-v2-agent/iframe-html-id-agent-panel-parts--confirm-send-viewMode-story-{light,dark}-{390,1280}.png |

## Worst case

No data change; the parts' worst-case stories (agent-peeks turn-worst, agent-thread) pass their story tests.

## Transitions

- Pick in a choice card: `.ui-confirm` squish (0.94 → 1.06 → 1) on a live pick only, not on answers read back. Frames: motion-v2-agent/pick-sheet.png.
- Approve: busy, then the decided line; its icon squishes when answered here. Frames: motion-v2-agent/approve-sheet.png.
- A tile the person sets squishes; the agent's guess does not.
- Hover, colour and shadow changes: `--ui-motion-state`. Content that lands: `.ui-enter`. Button swaps in the composer: fade on `--ui-motion-enter`. JS height changes: `MOTION.settle.ms`; JS fades: `MOTION.enter.ms` / `MOTION.exit.ms`; streamed words: `MOTION.enter.ms`. Presses: `--ui-motion-press-scale`.

## Checks

box-fit: 0. tells: 2 FAIL on old lines, not motion (agent-cards:303 shadow literal, agent-steps:354 border literal); 1 REFLEX (agent-picks:437 font-mono). Story tests: agent-thread 22/22, agent-peeks 18/18, agent-panel 12/12, agent-chats 5/5.

## Review

No fresh-eye review: timings and classes only, no layout or copy change.

## Not checked

Reduced motion by hand (the CSS classes follow the kit's rule). The confirm card's swap from buttons to the decided line is one frame, as before this change.
