---
title: "One write path: per-press request id as idempotency key"
status: current
date: 2026-10-15
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/save/writes.ts, packages/core/src/portal.ts]
verified: 7afacfa8b
sources: [designs/2026-10-15-one-write-path.md, designs/2026-10-14-save-paths.md]
---
## Problem

A write's state lived in the component that sent it. Unmount, hide or reload lost the outcome; a held-open request was the only report.

## Options

Not recorded.

## Choice

Every portal write goes through `WRITES`. One request id per press, kept in session storage and reused on retry or reload; the Worker turns it into the runtime's idempotency key, so the server runs it once. Optimistic list removals are an overlay dropped only after the server answers. Visibility, focus and online events resend lost calls and re-read. A box reads its press from the store, so a remount still shows its state. Sends are async request-reply: accept (202), then track.

## When to switch

Not recorded.
