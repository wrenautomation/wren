---
title: "Cloudflare Worker + Durable Object: one LLM gateway over free keys"
status: replaced
date: 2026-10-06
area: Outside
replaces: []
replaced_by: [2026-10-27-claude-direct]
covers: [apps/llm-gateway/src/ledger.ts, apps/llm-gateway/src/guard.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-llm-gateway.md]
---
## Problem

Lambdas lost key-rotation state per cold start and held no Gemini or OpenRouter keys.

## Options

- Worker + Durable Object ledger (picked): $0, no box memory.
- A container on the box or the Mac: both out of memory.

## Choice

OpenAI-compatible `/v1`. `KeyLedger` counts each key per model per minute and provider-day; round robin over keys with room. 429 cools 2→4→8→15 min, 401/403 benches 24 h, then the next model. Per-caller hashed bearer tokens and per-caller limits. Prod `WREN_LLM=gateway`.

## When to switch

Free keys die: on 10-27, 53 of 88 Gemini keys were suspended.
