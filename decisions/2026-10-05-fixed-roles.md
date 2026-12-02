---
title: "RBAC: three fixed roles per side, one `can()` check per route"
status: replaced
date: 2026-10-05
area: Trust
replaces: []
replaced_by: [2026-10-06-scoped-grants]
covers: [packages/core/src/access.ts]
verified: 7afacfa8b
sources: [designs/2026-10-05-access.md]
---
## Problem

One `operator` flag and ~60 scattered checks; clients need people with less than full access.

## Options

- Fixed roles (picked): three per side cover every case today.
- Custom roles and per-record sharing: left out until a client asks.

## Choice

Team: admin, operator (all or listed clients), viewer. Client: owner, member, viewer. Seven permissions in code. Every portal route declares one; one guard calls `can()` before the handler. The role is read fresh from Postgres per call, so a removal takes effect at once with no token blocklist. The web hides what a login cannot do.

## When to switch

A client asks for custom roles or per-record sharing: it did on 10-06.
