---
title: "Default-deny egress: Wrenfile compiles to smokescreen proxies and agent sandboxes"
status: current
date: 2026-11-08
area: Trust
replaces: []
replaced_by: []
covers: [Wrenfile, packages/egress/src/index.ts]
verified: 7afacfa8b
sources: [designs/2026-11-08-egress.md]
---
## Problem

Agents read untrusted pages, hold data and can send; open-web readers can reach this Mac's own ports.

## Options

- Agents: Claude Code's sandbox per setup (picked) or `srt` around `claude` (Seatbelt cannot nest).
- Daemons: smokescreen per role (picked), srt, Envoy or Squid, LuLu.
- Role identity: a port per role (picked), proxy user name, mTLS.
- Policy: one `Wrenfile` in wren (picked) or each enforcer by hand.

## Choice

`wren egress apply` writes one smokescreen ACL and launchd job per role; every role blocks loopback, private and metadata IPs. Modes `open`, `report`, `enforce`. Agent shells run in Seatbelt with `denyRead` on secret paths. CLIs that run outside the sandbox get a Seatbelt lock (loopback only) and reach prod Postgres through a loopback relay. Keys go through credvault's gate as stand-ins. The proxy is soft for daemons: a package can skip `HTTPS_PROXY`.

## When to switch

A daemon needs a hard lock: its own macOS user plus a `pf` rule (needs sudo; loses his Keychain). Lambda egress: a VPC NAT and proxy (~$32/mo).
