---
title: "Newsletter: Listmonk queues, then posts each message to Wren to send"
status: current
date: 2026-10-21
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/inbound/src/restate/listmonk.ts, deploy/scripts/box-listmonk.sh]
verified: 7afacfa8b
sources: [designs/2026-10-21-esign-and-newsletter.md]
---
## Problem

A newsletter needs lists and a send queue, but every send must pass Wren's consent gate and unsubscribe links.

## Options

- Listmonk over SMTP: loses `mayMarket`, the signed unsubscribe and the send record.
- Listmonk with a postback messenger (picked).

## Choice

Listmonk (~45 MB, on the box) holds lists, subscribers, campaigns and the rate (1/s, 1,500 a day). It never sends: it posts each message to `ListmonkIntake` on loopback, and Wren sends from portal@ after `mayMarket`. A re-send finds the campaign by tag.

## When to switch

Not recorded.
