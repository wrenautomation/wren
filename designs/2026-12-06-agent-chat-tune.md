---
title: Agent chat tune: contrast and answer parts fitted to the value (WA-1600)
status: draft
date: 2026-12-06
---

# Agent chat tune (WA-1600)

William, 12-05, on turn-peeks batch 3: "the UI just looks really gray and dreary and not clean. no contrast, just muddy." "the ui needs to be smarter better components (ex. range selectors, other stuff whatever). just doesn't seem well thought out." "we need like a full canon deep dive to make it look better." The demo (WA-1590) waits on this.

## Goal

A turn reads at a glance: the agent's sentence in full ink, each call a clear word, and the one thing that needs you stands out. A call opens the control that fits its value: a slider for a range, a stepper for a count, day chips for a date, a switch for yes or no, a list for a set. The value shows large while you change it. Same tokens; the chat parts use them better.

## What the references do (measured 12-06)

Precedent: no `patterns` line covers answer parts inside a turn. The references are Bruce Liu's intra-turn page (`web-demos-liubruce-me-intra-turn`) and the Shapeshift X demo (`x-2102327334485557422`). Measured with `extract-taste/measure.mjs`. Shots and digests: scratchpad `taste/` and `refs/` (filed to Canon at the proof).

| | Bruce (night) | Shapeshift (light) | Ours, night | Ours, light |
|---|---|---|---|---|
| Ground | #000 | soft blue-to-warm wash (#e7edf6, #ece7de) | #08080a | wash (#e2e6ef) |
| Panel | oklch 0.155 | #fdfdfd card | #161619 | #fff |
| Text levels | 2: white, grey 72% | 2: near-black, grey | 3: #f2f2f2, 71%, #bdbdc2 | 3: #16161a, #3a3a42, ink-3 |
| Colour | green = the agent's guesses, blue = you | blue ring on the live card; solid #181818 primary | none | none |
| The value | a word in the sentence | set large (32 px "3:00 PM", "₹600.09") with its control | 14.5 px word, grey fill when picked | same |
| Controls | chips, a field | stepper, timer ring, swatches + slider, dice, checklist, day chips | chips, a field | chips, a field |
| Key hints | none | "Esc to clear", "Add split ↵" | none | none |

## Why ours reads muddy

1. Three grey text levels; the notes, state words and dock head sit in ink-3. Both references use two.
2. No colour role. The agent's pick, your set value and an open blank differ only by underline style and a grey fill.
3. The value is never the largest thing. Shapeshift sets the value large next to its control.
4. Every call is chips or a field. AG-18 already asks for a slider for a range and a pick-any list for a set; the build skipped them.
5. The clips added a scrim and the night look at 480 px. That is a film fault (WA-1590), not the palette.

Not the tokens: the light palette matches Shapeshift's closely. This tune changes the chat parts only. DESIGN.md gains the colour roles below.

## Decision 1: the slot data shape (hard to change)

A call today is `choice` (options) or `blank` (text). A typed control needs to know the value's type and limits. The agent emits this shape mid-turn, so it is a contract with every agent and fixture.

| Option | How | For | Against |
|---|---|---|---|
| A. Closed kind | `kind: "options" \| "range" \| "count" \| "date" \| "toggle" \| "multi" \| "text"` plus fields per kind | Simple; each kind typed in TS | Every new control is a schema change in wren and in each agent prompt |
| B. JSON Schema per call | `value` plus a JSON Schema fragment (`type`, `enum`, `minimum`, `maximum`, `multipleOf`, `format`, `items`); the UI maps the schema to a control; `x-control` overrides | The agent already speaks JSON Schema (tool `input_schema`); one validator checks the value; a new control is a mapping line, not a contract change | Mapping rules must be clear (when is an integer a slider, when a stepper) |
| C. Named component | the agent names a part (`"RangePicker"`) and its props | Any look | The agent must know our part names and props; no shared validation; drift |

Priorities, in order: the agent drives (it picks the type, code maps), one contract for all agents, validation, then TS ergonomics. **Pick: B.** A is B with a closed set; C couples the agent to our part names. The map lives in one function, `controlFor(schema)`, with a test per row of the table below.

## The value to part map (Decision 1 B)

| Schema | Part | Base UI piece | Value shown |
|---|---|---|---|
| `enum`, 2 to 4 items | chips in a row (one selected) | Toggle group | the word |
| `enum`, 5 or more | a filter list | Combobox | the word |
| `integer`/`number` with `minimum` and `maximum`, span over 12 steps | slider with ticks at the ends | Slider | large number with its unit |
| `integer` span 12 steps or under, or no maximum | stepper (- n +) | Number field | large number |
| `type: array` of `enum` | pick-any list with checks | Checkbox group | "3 of 5" in the sentence |
| `boolean` | switch with its two words | Switch | "on" word ("Skip them") |
| `format: date` | day chips (Today, Tomorrow, Fri) plus "Pick a day" | Toggle group; a calendar only if asked | "Friday" |
| `format: time` or a duration | time chips plus stepper | Number field | "8:00 PM" |
| `string` | the field (today's blank) | Input | your words |

Each part: the question as its head, the value large on the right, the control under it, the agent's reason under that, then the state line. Enter applies, Esc closes (key hints shown, as Shapeshift does).

## Decision 2: colour roles in the chat (DESIGN.md)

Two text levels in the turn: `--ui-ink` for the sentence and values, `--ui-ink-2` for notes and state words. `ink-3` only for times and counts.

| What | Mark |
|---|---|
| The agent's pick (guess) | ink word, dotted underline in `--ui-ink-2` |
| Your value, set | ink word on `--ui-live` tint, solid underline in `--ui-live` |
| Open blank | `--ui-ink-2` words, dashed underline; the one that blocks gets the `--ui-live` ring in the dock |
| Applied | `--ui-good` check and word |
| The live card (open control) | 1 px `--ui-live` ring, as Shapeshift's input |
| Primary in a part | solid `--ui-accent` button with its key (↵) |

Blue means "yours or live" here, as `--ui-live` already means "a real event: running, new, just changed". Green stays "done". No new token.

## Decision 3: where the control opens (William picks; built as stories)

All three use Decisions 1 and 2 and the same parts. They differ in where the control lives.

| | Where | For | Against |
|---|---|---|---|
| D1. Under the word | tap the word; a popover holds the part (today's place) | The sentence stays the whole answer; Bruce's model | Hidden until tapped; a phone gets a sheet |
| D2. Card in the turn | the agent's turn ends with a card per open call, its part shown, as Shapeshift's card; the word links to it | Seen without a tap; the demo reads at once | Longer turns; the card repeats the sentence |
| D3. In the composer | open calls sit in the composer stack (today's dock), each with its part | The place you look while you type; one spot for all asks | Far from the word it changes |

**Pick: D1 for the agent's picks, D3 for a call that blocks the turn.** A pick the agent already made is low stakes and stays a word; a call the agent waits on goes where you type. D2 is the strongest for a demo but makes every turn longer.

## Decision 4: layout options drawn as skeletons (hard to change)

William 12-06: "for one case i want it to be 'make me a quick website for something' and it renders some skeleton like layouts". A choice whose options are page layouts shows each option as a small wireframe.

| | Shape on `PeekOption` | For | Against |
|---|---|---|---|
| A. Rows of blocks | `wire: WireBlock[][]`, a block is a kind (`nav`, `hero`, `text`, `image`, `card`, `form`, `footer`) | The agent describes any layout in a few words of JSON; we draw it in our tokens, both looks, no assets | Coarse: no exact sizes |
| B. An image | `preview: url` of a render | True to the real page | Slow and costly per option; one more store; a stale render lies |
| C. Named presets | `preview: "hero-grid"` | Least code | Closed: the agent cannot show a layout we did not draw |
| D. HTML | a sandboxed snippet | Exact | A security surface for a thumbnail |

**Pick: A.** Priorities: the agent drives (it must say any layout), then speed and safety, then fidelity. `controlFor` returns `layouts` when every option has a `wire`. The tiles draw blocks in ink at low alpha on paper. The pick's ring says who set it, as the word's line does: the agent's in ink-2, yours in `--ui-live`, open dashed. Rows arrive one after another when the part opens, so the layouts read as being drawn.

## Demo (WA-1590)

Each clip is one whole turn, filmed from Storybook in the light look: the ask, the work, the parts arriving, the person acting, the result. One still frame, no camera moves and no captions, modeled on the X post (an input that becomes the UI). 1280x720 css at 2x, so popovers open under their word (a sheet starts below 900 px). Single pane: the `Film*` stories play only the peeks side, on paper. The bento and the 5 s cut are dropped: William rejected the zoom and the snippets.

| Clip | Beats (SM-6) | Poster (SM-16) |
|---|---|---|
| Site | type "Make me a quick website for my pottery studio"; plan arrives with a card of three skeleton layouts, the agent's pick ringed; the files stream; click the Split skeleton; the ring moves and the hero is rebuilt; done | the card with the ring on Split and the redo line |
| Emails | type the ask; the plan sentence arrives with its words; the agent waits in the box on the inbox; open "a year", pick "6 months"; pick frontdesk@ in the box; fill the offer blank; done | the box question over the sentence |
| Export | the existing peeks flow: who opens the file, the format switch, the notes blank | the format popover open on its word |
| Name | the name the code lacks, settled before Enter | the name card before send |

Each beat: SM-42 (every change moves), SM-55 (no blank frames), SM-25 (the payoff holds 2 s). Curves are the shipped motion tokens (`--ui-motion-*`). The clips run 20 to 30 s. That is past SM-5's 10 to 16 s loop, by William's "whole flow" rule.

## Decision 5: the picks show before Enter (WA-1609)

William (12-06): "the intra turn ui stuff doens't show up ont he user message, which imo it shoudl that was a key part of the referencees is it shows up before you send the message in the first place". In the anishfn reference the text box grows into the thing as you type: a type icon, then fields with their controls, then Enter turns it into one short row. Bruce's Feedforward shows the plan over the box, updated every few words.

| Option | Before Enter | After Enter | Trade-off |
|---|---|---|---|
| A. The box grows (pick) | the dock over the box gets one row per call: its question and its part, open | the picks ride your message as one line of words under the bubble; each word still switches mid-turn | most visible; the dock holds 320 px, so a tall part (a date range, a long list) opens from a value button |
| B. Marks on your own words | the words in the box that drove a call get a dotted line; a click opens the call | as A | quiet and close to Feedforward, but nothing grows: on film it reads as "nothing happened" |
| C. The agent's sentence, early | the plan sentence with its marks sits over the box | as A | one place for every call, but text again: the gap William named |

A. The "Reads as" line stays as the dock's first row. On Enter the agent's plan names only the calls it adds (a blank, a wait); the calls you saw before Enter are not drawn twice. Today the rows come from the film fixture; live, a cheap model call every few words returns the same `PeekPlanData`.

New parts: a date range (a month grid, ours: no date library is installed, and deps stay as they are), a place list (the list part with a pin and a hint), and button styles drawn with the real `Button` as tiles, as the layout wireframes are.

## State table: a typed part (SV-1 to SV-6)

| State | Shows | Enters on | Next | Motion out |
|---|---|---|---|---|
| Closed, picked | the word, dotted | the agent's call | open | popover rises 6 px, fades in from blur, 180 ms |
| Open | head, large value, control, reason, key hints | tap or Enter on the word | dragging, closed | reverse, 140 ms |
| Dragging / stepping | the value rolls as it changes; the word in the sentence follows | pointer or arrow keys | open | number rolls (MO-3) |
| Pending | the word shimmers; "Lands at its next step" | Enter with a new value | applied, late, missed | shimmer stops; ink eases |
| Applied | solid blue word, green check line, redo line grows in | the agent's ack | closed | height grows, text unblurs |
| Late / missed | the old value, the reason line | the turn moved on | closed | the state word crossfades, 160 ms |
| Invalid | the field ring in `--ui-bad`, the limit stated | a typed value off the schema | open | colour eases |
| Narrow (390) | the part in a bottom sheet | width | | sheet rises |
| Disabled (log copy) | read-only part, no control | a closed turn | | |

Motion per transition: MO-1 to MO-4 hold. Seen tens of times a day: popover 180 ms (MV-1). The value roll has a purpose: it shows the change (MV-2).

## Plan

1. `controlFor(schema)` with tests; the parts in `agent-peeks.tsx` on Base UI pieces (Slider, Number field, Toggle group, Checkbox group, Switch, Combobox). A date calendar only on William's ask (react-day-picker).
2. Colour roles and two text levels in the peek parts and the dock.
3. Fixtures: each type at least once across the flows; the worst case per part (a 40-char option, 9 enum items, a range of 0 to 100 000, an empty multi).
4. Stories: one whole turn per direction (D1, D2, D3), each beside the reference shot. William picks.
5. Then the full proof (390 and 1280, light and dark, box-fit, tells, fresh-eye review), the Canon rule lines (AG-18 names the map), and the demo.

## Log

- 12-06: Draft. Decision 1 B, Decision 2 roles, Decision 3 D1 + D3 recommended; William picks D after the stories.
- 12-06: William picks D3 ("all of those have case by case basis uses tbh. but sure go with d3. as long as it looks good"). Built as a per-call choice, not one place for the page: a call that waits and is open sits in the box (D3); `card: true` puts one call in a card in the turn (D2); every other call stays a word (D1). The global place switch is gone. Why: his "case by case" means the agent picks the place per call, and the default keeps the sentence the answer.
- 12-06: Fresh-eye review. Fixed: the box question leads in ink at 14 px medium; option rows pad 6 px and line up with the question; the picked row gets a 4% ink tint; the slider thumb shadow is the `--ui-knob` token; the story sits on paper (the footer fade read as a pale column on the story ground). Pushed back: the sheet scrim is the shared `--ui-scrim`; the popover under a word follows Bruce's reference, and the word it changes stays in view; the Stop disc and checkboxes in ink follow DESIGN.md's primary; the grey fill on an open word is the reference's blank slot; marks already clone their box across lines.
- 12-06: Decision 4 A (rows of blocks) for layout options; the demo films whole turns in the light look, no zoom, no captions; bento dropped (WA-1590).
- 12-06: Layouts proof and review (WA-1590). Fixed: the pick ring followed one colour for every state, so an open suggestion and the agent's pick read as your choice; it now follows who set the value (AG-26, Decision 2). Four options go 2 x 2 when narrow (an orphan tile before). Tiles are 3:2 (4:3 left the bottom 40% empty). The plan and the card are named groups, not regions: axe failed a turn with two plans on duplicate landmarks. Film faults fixed: the why line, the card word, the sentence rewrap and the dock close now move (`Grow`, `ui-mark-swap`, `FitHeight`, words fade before the height closes on `SETTLE`). The site film was shot again after the ring change. Pushed back: pending and applied keep one ring and carry their state by icon and word (AG-5); the block fills stay at William's tuned values.
- 12-06: Decision 5 A: the picks show before Enter, in the dock as rows, and ride your message after it (WA-1609). Film 4 becomes a family trip (travellers, dates, place); film 3 adds button styles. The box: paper, a hair rim and a soft raise in place of the grey fill and the ink-3 focus ring ("make it look a little clenaer").
- 12-06: Films 1 to 4 shot again (WA-1609). Fixed from the read and the fresh-eye review: style faces wrapped in a 390 tile (a face now keeps one line and drops its icon first); the dock cut rows (cap 60dvh, 460 px); stepper rows touched (rows 40 px); the picks line under your message left a "·" at each wrapped line end (dots gone, the gap parts the pairs); the box's focus ring is the `--ui-raise-focus` token. Pushed back: a popover floats over the rows below its word; turn-worst stacks every state on purpose; the pick under the message follows the person's last change, and the ack line says so; the dock-before-send story and its backdrop predate this change.
