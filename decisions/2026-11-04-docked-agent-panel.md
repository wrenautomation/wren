---
title: "Shell slot: one agent panel docked right, alive across pages"
status: current
date: 2026-11-04
area: UI
replaces: []
replaced_by: []
covers: [packages/ui/src/shell.tsx, packages/ui/src/side-panel.tsx]
verified: 7afacfa8b
sources: [designs/2026-11-04-multi-user-runtime.md, designs/2026-11-26-redesign.md]
---
## Problem

The agent must see the page it talks about and keep its chat across pages.

## Options

- A: a docked column in `AppShell`'s `aside`, outside the page's keyed tree (picked).
- B: a floating sheet: covers the page.
- C: a chat page per app: leaving ends the chat.
- D: a pop-out window: lost on a phone.

## Choice

⌘J opens it on any page; each turn carries a `[Page: <app> › <page> (<path>)]` line, shown as a chip. Under 900 px it is a full-screen sheet. Since 11-26 (Anton, redesign D3) it is its own card beside the page, opened by a 44 px circle at the lower right.

## When to switch

Not recorded.
