---
title: "assistant-ui external store: the chat thread, approvals and streaming"
status: current
date: 2026-11-04
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/agent-thread.tsx, packages/ui/src/agent-cards.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-04-multi-user-runtime.md]
---
## Problem

Use a vetted chat UI for the thread's states and stream, styled to wren.

## Options

- A: assistant-ui `ExternalStoreRuntime` (picked).
- B: AI SDK `useChat`: ends a turn at an approval; `canUseTool` waits inside the turn.
- C: shadcn AI patterns only: visuals; the state stays ours.
- D: CopilotKit + AG-UI: runs the node SDK on a server, replacing the relay.

## Choice

One adapter folds SDK frames into thread messages (tested on recorded relay captures). Streamdown renders streaming markdown. An approval is a tool part with status `requires-action`, so `canUseTool` stays one turn. assistant-ui 0.15.32 pinned exact (0.x).

## When to switch

Not recorded.
