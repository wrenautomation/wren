---
title: "Information architecture: a few lean places by object, products as grants"
status: current
date: 2026-11-04
area: UI
replaces: []
replaced_by: []
covers: [apps/portal/web/src/areas.ts]
verified: 7afacfa8b
sources: [designs/2026-11-04-portal-places.md]
---
## Problem

About 35 apps in 3 areas, most unused: the portal is where a person sees, approves and annotates.

## Options

- By object (picked): Map, Today, Campaigns, Research, People, Back office.
- A product shell with Clients and Results places (mock): dropped William's Campaigns place.

## Choice

Team: Map, Today · Campaigns, Research · People, Back office. Client: Today, Project · Campaigns · People, Back office. Campaigns holds content and outreach together. Products are grants over the same places, with in-place teasers for upsell. Workflows and loops leave the portal (the CLI runs them).

## When to switch

Not recorded.
