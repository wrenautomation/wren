---
title: Preferences settings page and the sidebar's day/night switch (WA-1602)
covers:
  - packages/ui/src/preferences.tsx 28ad28674de53b3cc0f13ce5730df58f91629d87
  - packages/ui/src/preferences.stories.tsx 5b4249e9cdf64a65c285236af56ef5eb0940bf83
  - packages/ui/src/components/ui/switch.tsx 87dd35d7c7c70b87b1bec9a041134498a364e380
  - packages/ui/src/shell.tsx 2811ed508986c8f4d02e0de4862f972cbc88a8d5
  - packages/ui/src/frame.tsx 270ef356b2ee52f4a0c874330e3cb5a91996aca4
  - packages/ui/src/display.ts 563851031b5b3d594a1d723f78e6bd183023f552
  - packages/ui/src/theme.tsx 350d386dfd18b2be8510aaa447e566d3c2d57d93
  - packages/ui/src/icons.tsx 305a9e7831ec33740b5753951961c3dc85a7f5d3
  - apps/portal/web/src/App.tsx df6af60656ce6f3992be00acbf0f5e38b4d847c9
  - apps/portal/web/src/modules/settings/Display.tsx a35e34a5fb76961e221a97bf607ee5eac9d54e75
  - apps/portal/web/src/modules/settings/Look.tsx 0f4aeec7e5fda779d8a4bcdbc7b66f2f1d790027
  - apps/portal/web/src/modules/settings/index.ts 72c94e3d8bdd4356cc84190de1f9c9315119aa11
  - apps/portal/web/src/stories/wren/settings/settings.stories.tsx 8d66d955037800fd3d0a4c985d823ac85cc553fd
---

## Precedent

Linear Preferences (no PT line covers settings): titled groups, one hairline frame of rows each, label and note left, control right, hairlines inset. Shot: `/private/tmp/claude-502/s/469788429624/scratchpad/settings-ref/linear-prefs.png` (from linear.app/docs/account-preferences).

## States

| State | Shot |
|---|---|
| Default (Wren, in the app) | /Users/williamjin/Pictures/ui-proof/wren/settings-page/app-wren-settings--preferences-light-1280.png (and dark, 390) |
| Changed (dark, large, snug, icons, counts off, less motion) | /Users/williamjin/Pictures/ui-proof/wren/settings-page/preferences--changed-light-390.png (and dark, 1280) |
| Client (no Workspace group) | /Users/williamjin/Pictures/ui-proof/wren/settings-page/preferences--client-light-1280.png (and dark, 390) |
| Theme flipped (moon clicked) | /Users/williamjin/Pictures/ui-proof/wren/settings-page/flip-dark.png; story app-wren-settings--theme-flip (play test) |
| Narrow 390: segments stack under the label, switches stay right | /Users/williamjin/Pictures/ui-proof/wren/settings-page/app-wren-settings--preferences-dark-390.png |
| Long words | /Users/williamjin/Pictures/ui-proof/wren/settings-page/preferences--worst-light-390.png (and dark, 1280) |
| Sidebar folded: moon in the icon column | /Users/williamjin/Pictures/ui-proof/wren/settings-page/shell--folded-light-1280.png |
| Top bar: moon at the bar's right end | /Users/williamjin/Pictures/ui-proof/wren/settings-page/shell--top-bar-light-1280.png |
| Loading | skeleton (`Loading`) while no frame control; not shot |

## Worst case

`preferences--worst`: a long label and note, an unbroken email as a label, mixed scripts as a note, a long segment word. First take: the email ran past its row; fixed with `overflow-wrap:anywhere` on label and note. /Users/williamjin/Pictures/ui-proof/wren/settings-page/preferences--worst-dark-390.png

## Transitions

Filmed at 1280 (/Users/williamjin/Pictures/ui-proof/wren/settings-page/films/flip.webm; beat sheets beat-moon.png, beat-sidebar.png, beat-sun.png at 20 fps): the theme flip cross-fades (view transition through `frameChange`), no blank frame, no jump. The switch thumb slides 150 ms; none under reduced motion. The Seg pill is the kit's. No new motion beyond the switch, so no animation-review run.

## Checks

box-fit: 0 findings on every shot. tells: 0 FAIL, 0 other (preferences.tsx, switch.tsx, shell.tsx). Story tests: preferences 4/4, wren settings 5/5, shell 9/9, each in all projects. Unit: display.test.ts and the lookInScheme tests pass; 3 theme.test.ts token-list tests fail without this change (tailwind.css tokens vs TOKENS).

## Review

Sonnet fresh-eye review (subagent, this session). Fixed: off switch contrast (track 20% to 40% ink), group gap 32 to 40 px. Push-backs:
- No moon in shell--default: that story passes no `display`, so it has no frame buttons, as before.
- No theme control at 390: a phone has no sidebar foot; the Theme row is on the page. The old Layout button was hidden on phones too.
- Foot "incoherent", tooltip over View as: the foot's layout is the shell's, unchanged here; the moon uses the same ICON_BUTTON as the panel button.
- Folded foot hairline from x=0: an older shell fault, not this change.
- Switch rows stay inline at 390 while segment rows stack: on purpose. A switch is small; iOS and Linear keep it at the right.
- Column left-aligned at 1280: every portal page starts at the left edge.
- Breadcrumb repeats the title: the house page head on every page.
- Dark Seg pill low contrast: the kit's Seg, out of scope.

## Not checked

Focus rings by keyboard; a client brand look flipped to dark in the real app (unit test only); System following a live OS switch outside a headless browser.
