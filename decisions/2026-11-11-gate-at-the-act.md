---
title: "Policy at the act: risky agent commands stop for a person's yes"
status: current
date: 2026-11-11
area: Trust
replaces: []
replaced_by: []
covers: [packages/core/src/agent-gate.ts]
verified: 7afacfa8b
sources: [designs/2026-11-11-agent-panel.md]
---
## Problem

An agent must not send, spend, delete or publish past a client's autonomy setting.

## Options

- A: each risky act calls `gate(act, client)` (picked).
- B: a PreToolUse hook matches shell text: a script or a new command passes.
- C: both: two lists to keep in step.

## Choice

Under `approve`, the act stores a pending row and exits `needs-confirm <id>`; the chat draws a card. Yes comes only from a signed-in person in the portal; `wren confirm` refuses inside Claude Code. Dial per client (`autonomy.send|spend|delete|publish`). Default: an admin's agent runs `auto`, anyone else's `approve`. Worker engines are out of scope.

## When to switch

Not recorded.
