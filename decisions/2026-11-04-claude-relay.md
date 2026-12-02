---
title: "WebSocket relay: page SDK `query()` drives the unmodified `claude` CLI"
status: current
date: 2026-11-04
area: UI
replaces: []
replaced_by: []
covers: [packages/agent/src/relay.ts, packages/agent/src/launch.ts, packages/agent/src/guard.ts]
verified: 7afacfa8b
sources: [designs/2026-11-04-multi-user-runtime.md]
---
## Problem

Run Claude Code in a wren page, multi-turn, on William's plan, never billing the API key.

## Options

- A: relay the CLI's stream-json over a local WebSocket to the SDK's browser `query()` (picked).
- B: host runs the node SDK and speaks our own JSON: we own a protocol, permissions and resume.
- C: hosted terminal (ttyd): the only path for a client's own plan; not our UI.
- D: Channels or Remote Control: research preview; the UI is claude.ai.

## Choice

The relay pipes frames and never parses turns. Plan guard: no Anthropic token vars in the child env; an init without `apiKeySource: none` ends the session. Lean child: no user settings, strict MCP config, the setup's own tools and skills. The page cannot widen a setup. Socket on 127.0.0.1, Origin allow list; the page's sign-in token is checked by `can(who, "run", {app})` at the portal (Decision 5). SDK pinned exact.

## When to switch

`./browser` drops its WebSocket transport: keep the CLI protocol with a ~100-line NDJSON client, or move to B.
