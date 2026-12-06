---
title: Granule bar in local dev replaces the portal tune page (WA-1615)
covers:
  - apps/portal/web/src/main.tsx 59f75d825540e2975046c26edefe6b5e78c5e432
  - packages/ui/.storybook/frame.tsx e35b7971e0707d394f63ff04f85f0ba547c593fc
  - packages/ui/src/granule/bar.tsx ff791a5c454ea47fbd1f5f0c21899eac046bc455
  - packages/ui/src/granule/route.ts 8fad67f059a8638d51858aa381ea4678eed92d85
  - packages/ui/src/granule/vite.ts 3aacc68dade6fdb3552a30262f048a6682919a6f
  - packages/ui/src/motion.tsx 97698b49ed19dd4846bc6946ba9bf86fc9f00942
  - packages/ui/src/tune.css 25158e231eb1e4fa80e60fb2f3434845ed8745ad
  - packages/ui/src/tune.ts 668a519a93af7a14c5f19075a2e71c864d9dd3a7
  - packages/ui/tune.json 65ccc3737dcffd166ded39eb4ffaeb0c94358d0e
---

## Precedent

Agentation's toolbar in our Storybook (packages/ui/.storybook/feedback.tsx): a dev-only bar over the page. William picked it over a Storybook panel tab (12-06).

## States

| State | Shot |
|---|---|
| Closed | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/closed-light-1280.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/closed-dark-390.png |
| Open | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/open-light-1280.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/open-dark-390.png |
| Find "blur" | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/find-blur-light-1280.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/find-blur-dark-390.png |
| Find, no match | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/find-none-light-1280.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/find-none-dark-390.png |
| Agent changed a value | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/agent-note-light-1280.png |
| Portal dev page | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/portal-dev-light-1280.png |

## Worst case

/Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/find-none-dark-390.png: a long query with no match at 390, dark.

## Transitions

The panel opens and closes with .ui-pop from the button (data-side top). Live test (scratchpad granule-bar/live.mjs): a slider key step set --ui-motion-press 100 to 110 ms at once. The file saved in 90 ms, and the page did not reload. wren tune set put 100 back. The open bar took it with no reload.

## Checks

box-fit: not run. shoot.mjs runs with navigator.webdriver, and the bar hides under webdriver (as Agentation does). The shots above come from a script that unsets it. tells: 0 FAIL on bar.tsx.

## Review

/Users/williamjin/Pictures/ui-proof/wren/2026-12-06-granule-bar/review.md: 10 findings, 7 applied in full, 2 applied in part, 3 pushed back.

## Not checked

Drag to move the bar (pointer capture), live on a signed-in portal dev page.
