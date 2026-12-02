---
title: "shadcn/ui on Base UI + Tailwind v4: the shared component kit"
status: current
date: 2026-10-03
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/package.json, packages/ui/src/tailwind.css]
verified: 7afacfa8b
sources: [designs/2026-10-03-console-ui.md]
---
## Problem

`@wren/ui` was 5,800 lines of hand-written React and CSS with no charts, sortable tables or forms.

## Options

Not recorded.

## Choice

Copy-in shadcn/ui parts on Base UI, styled with Tailwind v4 (`@tailwindcss/vite`). shadcn chart (Recharts) for charts, cmdk for the command palette, TanStack Table under the data table. All MIT, bundled, nothing hosted. One part per job in `@wren/ui`; pages never copy a part.

## When to switch

Not recorded.
