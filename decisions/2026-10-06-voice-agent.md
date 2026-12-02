---
title: "Voice agent: own call loop behind one interface; vendors are adapters"
status: current
date: 2026-10-06
area: Outside
replaces: []
replaced_by: []
covers: [packages/voice/src/call.ts, packages/voice/src/box/server.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-voice-agent.md]
---
## Problem

Market voice agents add latency, and buying one (Retell, Vapi) ties the call loop to a vendor.

## Options

- Buy Retell or Vapi: the earlier end-goal call.
- Own loop, vendors as adapters (picked).

## Choice

One input/output interface; the call loop and the agent's tools run on the box. Speech-to-text, the model and text-to-speech are each an adapter, with fakes and per-stage latency on every turn. Vendor accounts, numbers and live calls wait for William's yes.

## When to switch

Not recorded.
