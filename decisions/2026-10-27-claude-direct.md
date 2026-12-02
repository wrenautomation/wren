---
title: "AI SDK: prod calls Claude direct; the gateway keeps free models"
status: current
date: 2026-10-27
area: Outside
replaces: [2026-10-06-free-key-gateway]
replaced_by: []
covers: [packages/llm/src/client.ts, apps/llm-gateway/src/catalog.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-llm-gateway.md]
---
## Problem

Every production LLM call must land, capped at $200 a month.

## Options

- A: Anthropic through the gateway's OpenAI-compatible endpoint: no caching or structured output.
- B: a Messages translator in the Worker: ~200 lines of our own risk.
- C: Bifrost or LiteLLM on the VPS: the ideal shape, but a new service that can take prod down.
- D: Claude direct through `@ai-sdk/anthropic` (picked).

## Choice

`makeLlm` is the one LLM facade. Prod `WREN_LLM=anthropic:haiku`; `effort` and adaptive thinking pass through. The dollar cap is the Anthropic console's workspace limit, one key per caller. The Worker keeps `free` (OpenRouter `:free`), `cohere`, and Gemini embeddings until they move. A client's own key goes to its provider (`llmForKey`).

## When to switch

Not recorded.
