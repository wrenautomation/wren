---
title: "Render Lambda: headless Chromium for page reads and slide paints"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [apps/render/src/lambda.ts]
verified: 7afacfa8b
sources: [designs/2026-11-09-render-lambda.md]
---
## Problem

browserless shared the Postgres box's RAM (1.8 GB cap) and had 0 sessions in 21 days.

## Options

- A: render Lambda, `@sparticuz/chromium` (picked).
- B: Chromium inside the worker Lambda: +65 MB on every cold start; box lane has none.
- C: keep browserless capped at 600 MB: box RAM still shared with Postgres; one browser for every caller.
- D: Browserbase: paid, hosted.

## Choice

`wren-prod-render`, 2 GB, x86_64. Ops `read` (url → html) and `paint` (html → JPEGs + PDF). Box and worker invoke it. ~35k free renders a month.

## When to switch

Renders past the free tier, or arm64 binaries: revisit.
