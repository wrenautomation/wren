---
title: "Durable Object fan-out: signed webhook in, WebSocket topic hints out"
status: current
date: 2026-11-08
area: UI
replaces: []
replaced_by: []
covers: [apps/worker/src/wake.ts, packages/core/src/live.ts, apps/portal/src/topics.ts]
verified: 7afacfa8b
sources: [designs/2026-11-08-live-topics.md]
---
## Problem

A write anywhere must reach every open tab within a second, with no polling.

## Options

- A: HMAC-signed webhook into a `LiveRoom` Durable Object, WebSocket out (picked).
- B: a self-hosted SSE hub (Mercure, Centrifugo): a new process on a full box.
- C: Postgres LISTEN/NOTIFY to the tab: needs a long-lived listener.
- Poll every 15 s (before): 7.5 s average delay, 4 calls a minute per tab.

## Choice

Writers are table triggers that `pg_notify('wren_live')` after commit; the box LISTENs and calls `tellLive(topics, {client})`. The portal Worker checks the HMAC and timestamp, then the room per site (`app`, `client:<id>`) fans out over hibernating WebSockets. A frame is a thin event notification: `useCall({live})` refetches through the normal call. A missed push costs only delay: tabs refetch on reconnect and focus.

## When to switch

Not recorded.
