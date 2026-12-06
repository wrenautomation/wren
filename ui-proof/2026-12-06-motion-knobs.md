---
title: Motion literals onto Granule knobs, so a tune reaches each part (WA-1610)
covers:
  - apps/portal/web/src/map/TodayTasks.tsx e4c276650e2535387fc825e768188fe5e0736d30
  - apps/portal/web/src/modules/aerie/decisions.tsx c8ac4f4abdd71900bc04acedda2042b35322ef0c
  - apps/portal/web/src/modules/aerie/history.tsx 0e9a645695feebf7d617908b63a3ceaeaaa6e5c4
  - apps/portal/web/src/modules/aerie/intake.tsx 512bfb7477f3afce3502947b3e2bff72e3f5eacf
  - apps/portal/web/src/modules/canon/explorer.tsx a2a9561709ea39ea7c33f20f45f8725ecf86f93d
  - apps/portal/web/src/modules/canon/gallery.tsx 8d7bd3c4979de72ef811d3296f3e127210669102
  - apps/portal/web/src/modules/research/board.tsx 926a2019f811b7a3448d699ec1b5222a74e0d1f4
  - apps/portal/web/src/modules/research/explorer.tsx 008081fa13029fc60c4cd823ea59b09071273911
  - apps/portal/web/src/modules/research/page.tsx b960063e7f0e3625edd0169cfebc0e22b5159e60
  - apps/portal/web/src/modules/variants/batch-grid.tsx eb909493ee448fc63b3c523b4a527107d9324172
  - packages/ui/src/board.tsx 00e235d3371c0c1be8ac383b635866b1c2ea643c
  - packages/ui/src/explorer.tsx 5940717e7feaa3ac3a698524da418f81f79ef20c
  - packages/ui/src/folders.tsx 49bd1dce259051086f0ec163f129f855273faaa4
  - packages/ui/src/graph/frame.tsx bc7b0b7ea3b83d714042f5438664df0d5223b895
  - packages/ui/src/motion.tsx 5f7ac7a71c360b473f82127924c60d3da930dfbc
  - packages/ui/src/pin-board/canvas.tsx ba6e82dc01b502716d56f1a278d3bd1f97f4c34e
  - packages/ui/src/shell.tsx 0a36338bffc5f12ef39555bcf3ade3ec105dce19
  - packages/ui/src/side-panel.tsx 4bfee6a886f868c81b3e63ba842fc11361412a04
  - packages/ui/src/tailwind.css 9d0c7db0031d6c4695dd65397e7900820c760671
  - packages/ui/src/tune.css 3fc4528489e7f386cb2c32338fd16a2849c0fb27
  - packages/ui/tune.json b311a2cdb12a8f83cfa0a7587803405f5f84dcec
---

## Precedent

None: no new layout. Timings move onto the D6 vocabulary (designs/2026-12-05-design-palette.md, log line 12-06 WA-1610).

## States

| State | Shot |
|---|---|
| Shell, light and dark, 390 and 1280 | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/iframe-html-viewMode-story-id-shell--default-light-390.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/iframe-html-viewMode-story-id-shell--default-dark-1280.png |
| Explorer | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/iframe-html-viewMode-story-id-explorer--default-light-1280.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/iframe-html-viewMode-story-id-explorer--default-dark-390.png |
| Graph at rest (camera knob) | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/graph-3s.png |
| Panel story (panel knobs now 160/140) | /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/iframe-html-viewMode-story-id-motion--panel-light-1280.png, /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-knobs/iframe-html-viewMode-story-id-motion--panel-dark-390.png |

## Worst case

None: no part's data or layout changed; only transition times now read knobs.

## Transitions

Live tune: explorer--default framed in a parent page. Posting state.ms 300 and settle.ms 500 changed --ui-motion-state from 150 to 300 ms and --ui-motion-settle from 300 to 500 ms. A moved part's transition-duration went from 0.15s to 0.3s with no reload. Time changes are in the D6 log line. The graph camera stays 180 ms (keyboard zoom, MV-1).

## Checks

box-fit: 0 on shell, explorer and panel. Graph-map 7 to 8 is a false alarm: the shot caught the graph's entrance fade, and graph-3s.png at rest is clean. tells: not rerun; only duration values changed.

## Review

No fresh-eye review: nothing changes at rest. The motion vocabulary's animation review is /Users/williamjin/Pictures/ui-proof/wren/2026-12-06-motion-v2/animation-review.md.

## Not checked

The portal pages live (variants batch grid, research board, Today tasks); their classes compile to the same vars. wren v2's agent-* parts (WA-1614). Canon post-detail, post-parts, creator-posts and studio projects are held by WA-1582 and stay on literals for now.
