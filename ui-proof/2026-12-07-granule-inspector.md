---
title: Granule inspector from the granule package (0.1.2); size knobs on buttons and fields (WA-1618)
covers:
  - apps/portal/web/src/main.tsx 3d8579209de5ada6c52175f12420a3a5ee47f934
  - packages/ui/.storybook/frame.tsx ec16b1c158362fc8823eba5d31f88fadd2c618d8
  - packages/ui/src/granule.tsx 2f9f57bdb6a11517e085f3c6527773ce5355ae82
  - packages/ui/src/controls.tsx be158e5ed8ec9a448499467cd6f40b68476b4010
  - packages/ui/src/components/ui/input.tsx 2960629e4ef7526183868d1acbd3ccc9260d3ade
  - packages/ui/src/components/ui/textarea.tsx 3a047a3749ff4956bcc096493f52ed16ad4c189c
  - packages/ui/src/tune.css 9b94ed727f1b2e8828c75737bae8e08880a82364
  - packages/ui/src/tune.ts af8fb3d8cfcdb6b5692eb96ab6d89568d641c05e
  - packages/ui/tune.json 0599e0dfbe362ebe1505a60ea007e666b4e680cc
---

## Precedent

Agentation 3.1.2 (in our Storybook): click a part to comment on it, a hover outline with a name chip, a dark 44px toolbar and a 16px popover. William: "be inspired by their UI as much as possible" (12-07). Its values were read from its bundle CSS (vireo `designs/2026-12-07-granule.md`).

## States

Story `controls--default`, Storybook with `WREN_STORYBOOK=serve`. Each state at 1280 and 390, light and dark, in /Users/williamjin/Pictures/ui-proof/wren/2026-12-07-granule-inspector/.

| State | Shot |
|---|---|
| Closed | closed-{light,dark}-{1280,390}.png |
| Hover a part (outline, name chip) | hover-{light,dark}-{1280,390}.png |
| A Button's knobs (3 knobs, 5 fixed folded) | button-knobs-{light,dark}-{1280,390}.png |
| A part with one knob (Badge: 1 motion knob, agent note) | no-knobs-{light,dark}-{1280,390}.png |
| Fixed in code, open | fixed-open-{light,dark}-{1280,390}.png |
| Every knob, find "button" (11 of 57) | find-button-{light,dark}-{1280,390}.png |
| Every knob, no match | find-none-{light,dark}-{1280,390}.png |
| Moved knobs (the "12 moved" filter) | moved-{light,dark}-{1280,390}.png |
| The agent changed a person's value | agent-changed-{light,dark}-{1280,390}.png |

## Worst case

find-none at 390: a long query with no match. no-knobs at 390: a part low on a phone, where the popover goes above it and stops at the toolbar. moved: 12 moved knobs, with long agent whys.

## Transitions

Popover in (spring and 4px blur, 200ms) and out (150ms); the toolbar width; the fold caret turns 90°. A drag on a slider resizes the part live, and the release saves (scratchpad granule-wren/live.mjs, run before 0.1.2). Reduced motion: fades only.

## Checks

box-fit: not run. shoot.mjs runs with navigator.webdriver, and the overlay hides under webdriver (as Agentation does). The shots come from a script that unsets it. tells: 0 FAIL on the wren files. Unit: granule 34 tests (placement, moved filter, live count, no pre-bundle, "normal" not fixed); ui tune.test.ts (one home per value).

## Review

/Users/williamjin/Pictures/ui-proof/wren/2026-12-07-granule-inspector/review.md (shots of 0.1.1, kept in old/). 12 findings. Fixed in granule 0.1.2:
- 1: the popover never covers its part or the toolbar. Above the part when below has no room.
- 3, 4: "Fixed in code" is a fold, closed by default, with every row.
- 5: the property wraps. Reset is a 24px pill at ink-2.
- 6, 7: one note design (bold first line, "Why:", undo pill 28px).
- 8: sentence-case group labels.
- 9: track contrast up, 16px thumb, 24px hit row, "Drag a slider or a number", ring on the popover.
- 10: "N of 57 knobs", live. The native clear x follows a dark color scheme.
- 11: "12 moved" opens the moved knobs.
- 12: toolbar at bottom 60 in Storybook, 16px over Agentation's picker.

Pushed back:
- 2 at 1280: Every knob stays above its button. It is for finding a knob. The inspector is the way to watch a part while you tune it. At 390 the list is 50vh.
- 5, 7, 9 at 32px or 44px targets: a dense desktop dev tool. The targets meet 24px (WCAG 2.5.8).
- 6 ticket ids in the why: the why is the agent's own text, shown whole.
- 11 custom tooltips: every icon button has a title and an aria-label.
- 12 the look-alike trigger: the look follows Agentation on purpose.

Stale bundle: the 0.1.1 shots showed a "translate" row. Vite had pre-bundled granule 0.1.0. Since 0.1.2, the plugin keeps granule out of the pre-bundle, so an upgrade shows at once.

## Not checked

The portal dev page live. Scrub (drag the number) in a real browser. Firefox range styles.
