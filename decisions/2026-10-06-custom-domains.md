---
title: "Custom domains: Cloudflare for SaaS certs; sign-in handoff by one-time code"
status: current
date: 2026-10-06
area: Outside
replaces: []
replaced_by: []
covers: [apps/portal/src/worker.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-custom-domains.md]
---
## Problem

A client wants the portal on its own host, with no cert or proxy code of ours.

## Options

- Cloudflare for SaaS on the main zone (picked).
- A separate SaaS zone: better isolation, needs a second domain.
- CORS with credentials: the sign-in cookie is third-party on a client host; Safari and Firefox block it.

## Choice

The client CNAMEs its host to `customers.wrenautomation.com`; Cloudflare issues and renews the cert. The portal Worker maps the host to a client and pins every request to it. Sign-in stays on `auth.`; a one-time code moves the session into a first-party cookie, only for members of that client.

## When to switch

Not recorded.
