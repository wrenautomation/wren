---
title: Settings page and the day/night switch (WA-1602)
status: built
---

# Settings page and the day/night switch (WA-1602)

## Goal

William 12-06: "this settings page is comepltely obsolete w huold sremov this" (the Layout popover at the sidebar's foot). "the actual https://app.wrenautomation.com/settings shudl be a mroe sntadard settings apge right now its not that". "ANd the sidebar shoudl have a night day toggle".

Target: /settings opens on one Preferences page shaped like Linear's: titled groups, each a framed list of rows, each row a label and a one-line note on the left and its control on the right. The popover is gone. The sidebar's foot has one sun/moon button.

## Precedent (PT-1)

No PT line covers settings. Linear › Preferences (its docs shot, `linear.app/docs/account-preferences`): groups General and Interface and theme; rows "Font size: Adjust the size of text across the app" with a select on the right; "App sidebar: Customize sidebar item visibility…" with a Customize link; "Interface theme" with Light, Dark or System. Hairlines between rows (ST-3), one frame per group.

## Decision: where the day/night choice lives (hard to change: a stored pref)

| | Option | For | Against |
|---|---|---|---|
| A | `scheme` in the viewer's display pref: `light`, `dark`, `system` or unset (the look's own). Applied over any look: a preset swaps Light and Night; a brand look flips its brand's scheme | Per person, synced to every device; a client's brand stays theirs, only darker or lighter | Typed colors in a look beat it (they are exact on purpose) |
| B | The switch writes the person's look (`LOOK_PREF`) | No new field | Only Wren's workspace has a per-person look; a client user gets no switch |
| C | Browser only, as `?theme=night` | No server field | Replaces the whole look with a preset: a client's brand is lost at night; not synced |

**Pick: A.** Priorities: the client's brand survives, then the choice follows the person, then less code. Unset keeps today's look for everyone until they touch the switch.

## The page

| Group | Row | Control |
|---|---|---|
| Appearance | Theme: "Light, dark, or as your device is set" | Light / Dark / System |
| | Text size: "Text in the page, not the sidebar" | Small / Normal / Large |
| | Rows: "How tight lists and tables sit" | Roomy / Snug |
| | Reduce motion: "Turns off slides and fades" | switch |
| Sidebar | Sidebar: "Full, its icons, or a bar on top. \\ swaps it" | Full / Icons / Top bar |
| | App's pages: "The open app's page list. ] hides it" | switch |
| | Counts: "What waits in each app, beside its name" | switch |
| | Frame: "The canvas around the window" | switch |
| Workspace (Wren only) | Colors and type: "Wren's workspace look; a client's keeps theirs" | Customize → /settings/look |
| Keyboard | Shortcuts: "Every key the portal knows" | Show keys |

Under the groups: "Reset to defaults", disabled while nothing differs. A client's Your settings page draws the same groups (no Workspace group).

Dropped with the popover: the "Open <app> by itself" link (the `|` key stays, listed in All keys).

## State table (SV-1 to SV-6)

| State | Shows | Enters on | Motion |
|---|---|---|---|
| Loading | skeleton rows | no frame control yet | fade in |
| Default | every row at its default, Reset disabled | load | |
| Changed | the new choice; the page reflows (text, rows) | a segment | the Seg pick slides; frame changes cross-fade (view transition) |
| Theme flipped | the whole page in the other scheme | the sidebar button or the Theme row | cross-fade of the page (view transition), 250 ms |
| Narrow (390) | each row stacks: label and note, control under | width | |
| Long words | a label or note wraps; the control keeps its size | data | |
| Sidebar folded | the sun/moon button in the icon column | `[` | |
| Top bar | the button in the bar's right end | `\\` | |

## Log

- 12-06: Draft and build. Decision A. Precedent Linear Preferences.
- 12-06: On/off rows are switches (Base UI `Switch`, Linear's control), not On/Off segments; a switch stays at the row's right at 390. Motion became "Reduce motion". `lookInScheme` writes `scheme` itself: the Light preset has none, so a page that was dark kept `data-scheme="dark"`. The file is `preferences.tsx`: `settings.ts` already names a part's settings in words.
