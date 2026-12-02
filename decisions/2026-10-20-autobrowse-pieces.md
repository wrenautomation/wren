---
title: "npm library: autobrowse pieces for OAuth, Gmail and IMAP; service for browsers"
status: current
date: 2026-10-20
area: Outside
replaces: []
replaced_by: []
covers: [packages/core/package.json, packages/starling/inbound/package.json]
verified: 7afacfa8b
sources: [designs/2026-10-20-autobrowse-pieces.md]
---
## Problem

wren held its own copies of vendor code (OAuth, Gmail, IMAP) that autobrowse also had.

## Options

- A piece: a pure function from `@wrenautomation/autobrowse/<sub>`, run in wren's Lambda (picked for non-browser work).
- The autobrowse service for everything: a new hop, and the Mac sleeps.
- wren's own copies: two versions drift.

## Choice

Pieces `./mail`, `./google`, `./oauth`, exact npm pin. A piece takes `fetch`; each caller keeps its own timeout and retry. The service (desk) is only for work that needs the Mac's browser or profiles. A client's token never reaches the desk. Route `api` legs (posting) stay in wren: autobrowse's import Playwright.

## When to switch

Install weight hurts: split the pieces into their own package. Route `api` legs move to a pure module: move posting too.
