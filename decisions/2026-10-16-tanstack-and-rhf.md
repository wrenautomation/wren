---
title: "TanStack Router/Table + React Hook Form: one shared piece each"
status: current
date: 2026-10-16
area: UI
replaces: []
replaced_by: []
covers: [apps/portal/web/src/router.tsx, packages/ui/src/table.tsx, packages/ui/src/edit-form.tsx]
verified: 7afacfa8b
sources: [designs/2026-10-16-portal-libs.md]
---
## Problem

Routing, lists and forms were hand-rolled in each page.

## Options

Not recorded.

## Choice

TanStack Router with typed search (zod) and loaders that prefetch Query keys; old URLs still open. TanStack Table + Virtual in `useListTable` (virtual past 120 rows). React Hook Form + zod in `useEditForm`, which keeps unsent values across reloads and sends through the page's one write call. `@wren/ui` stays router-agnostic: plain `<a href>`, the router catches clicks.

## When to switch

Not recorded.
