---
title: Colors and type folded into Preferences; a client's Look page on the same rows (WA-1603)
covers:
  - packages/ui/src/look.tsx a178ec546f8b2c9b84b0e5d6d523412f2d0c11be
  - packages/ui/src/preferences.tsx f43a3e0536360c1173bf85abb67f8d3a8bb75fed
  - packages/ui/src/preferences.stories.tsx 3cd56f7dc125f7c92a2f3bb26ffc4cb31d8d2585
  - packages/ui/src/components/ui/select.tsx 2cd09f3d67343cdbb8ce9452e1336bc7692d0bb9
  - apps/portal/web/src/modules/settings/Display.tsx 2da7a636631943d3ef9b890c65214194e7ea0e15
  - apps/portal/web/src/modules/settings/index.ts c6b322c4bf92a69a09fefd0be91972d07fb0c70d
  - apps/portal/web/src/modules/account/Look.tsx 0f1d60d89baf771a6b26b029eee37e7fb810be7a
  - apps/portal/web/src/stories/wren/settings/settings.stories.tsx a24e27d8cfc50133a4b2730a77e885f938a56058
---

## Precedent

Linear Preferences and its custom theme (base, accent and contrast as rows; the app itself shows the theme). Shot: `/private/tmp/claude-502/s/469788429624/scratchpad/settings-ref/linear-prefs.png`. No PT line covers settings.

## States

| State | Shot |
|---|---|
| Wren colors, in the app | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/iframe-html-viewMode-story-id-app-wren-settings--preferences-light-1280.png (and dark, 390) |
| Brand (rows, contrast check folded) | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/iframe-html-viewMode-story-id-preferences--brand-light-1280.png (and dark, 390); real page: /Users/williamjin/Pictures/ui-proof/wren/settings-fold/real-brand-light.png |
| Brand, Theme dark (the app wears the dark brand) | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/real-brand-dark.png |
| Style list open (hint per option) | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/real-style-open.png |
| Custom (a row per color) | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/iframe-html-viewMode-story-id-preferences--custom-light-390.png (and 1280, dark); real page dark: /Users/williamjin/Pictures/ui-proof/wren/settings-fold/real-custom-dark.png |
| Client Look (Default theme, rows, preview beside) | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/iframe-html-viewMode-story-id-preferences--client-look-light-1280.png (and 390, dark); in the app: /Users/williamjin/Pictures/ui-proof/wren/settings-fold/iframe-html-viewMode-story-id-app-client-back-office-team--look-light-1280.png |
| Client's Your settings (no Colors) | /Users/williamjin/Pictures/ui-proof/wren/settings-fold/iframe-html-viewMode-story-id-preferences--client-light-1280.png |
| Typed text that is no color | story preferences--brand-typing (play test: aria-invalid, no save, then one save) |

## Worst case

Preferences rows: story preferences--worst (long label, email, non-Latin), from WA-1602. The client Look in the app runs with the worst client name (shot above). A bad hex: preferences--brand-typing.

## Transitions

Played in the real page (scratchpad fold/flow.mjs): Wren → Brand, a hex typed, Theme → Dark, Style picked, Custom, back to Wren. Each change wrote one save (6 setPref calls, none per keystroke). The Seg pill, the Select popup and the details chevron use the kit's existing motion; nothing new moves.

## Checks

box-fit: 0 findings on all shots. tells: 0 FAIL on 5 files.

## Review

/Users/williamjin/Pictures/ui-proof/wren/settings-fold/review.md. Fixed: the preview sat far below the controls and in boxes within boxes (own page: no preview, the app is the preview; client page: a sticky pane beside the rows); custom labels crushed at 390 (hex box narrower); Style jargon (a hint per option); the contrast report as a long ruled table (one summary line that opens); "needs" token unnamed; cream fixture. Push-backs: dark Seg pill contrast is the shared Seg, out of scope here; the dark story shots show Theme "Light" because the story's held frame is light under a dark story canvas (the real-page dark shots prove dark); the off switch was measured in WA-1602; the page column's left alignment is the shell's, every page shares it; the preview's sample data is the editor's fixed specimen, not data.

## Not checked

From a logo with a real image (the picks row was not shot). A failed save (the inline "Not saved" line). Keyboard focus rings. The live app after deploy is checked separately (signed in).
