---
title: "Classifier seam: `decide()` logs every machine label beside the human call"
status: current
date: 2026-10-16
area: Outside
replaces: []
replaced_by: []
covers: [packages/core/src/decide/decide.ts, packages/core/src/decide/backends.ts]
verified: 7afacfa8b
sources: [designs/2026-10-16-decide.md]
---
## Problem

Label drafts and items by model, keep every answer and every human call, and distill from the pairs later.

## Options

Not recorded.

## Choice

A kind names its questions; `decide` asks a backend and writes a `decisions` row. Backends: Jev (default), Laya (same shape), the gateway, Claude Code on the desk. Human calls go to `decision_calls`; a call against the machine's pick is an `override`. Modes per kind: off, shadow, recommend, gate. Gate needs 95% agreement over 200 calls and William's yes. A loop scores; nothing waits inline. $1/day cap.

## When to switch

Not recorded.
