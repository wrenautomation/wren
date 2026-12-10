---
name: wren-ui
description: Change how a portal screen or a @wren/ui part looks or lays out, and check it in a Storybook story before the portal. Use for UI tuning, a layout bug, a new state of a part, or a new part. For where a page lives in the portal (William's navigation), use the `portal` skill.
---

# Tuning the portal's UI

Run the `ui-design` skill with this one: it is the one door for UI work. It sets which source wins (the artifact, then `DESIGN.md`, then William's notes, then the rule sets), asks for a state table before the build, and its proof step is required (a shot per state, box-fit, the tells check, a fresh-eye review). This skill says where the parts, stories and servers are. The look's rules are `DESIGN.md` (repo root). The route from a screen to its part and story is the map's UI hub, `map/objects/ui/CONTEXT.md`. Where a page sits for William: the `portal` skill.

Reuse the running Storybook and stop it when done. Run heavy checks only through `./scripts/gates.sh`.

## Loop

1. Read the `DESIGN.md` section for the part (Colors, Typography, Layout, Components → Buttons, Lists and records, Tables, Cards, Navigation and shell, Phone, Charts, Motion).
2. Find the part and its story ids in `map/objects/ui/CONTEXT.md`. A `template` page is drawn by its template; tune the template.
3. Start Storybook in the background: `pnpm storybook` (repo root). It serves http://localhost:61000: the `@wren/ui` parts and the portal pages in one sidebar. If one already runs there, it says so and exits: use that one.
4. Open one story: `http://localhost:61000/?path=/story/<stem>--<state>`, for example `records--worst-case`. No chrome: `/iframe.html?id=<id>&viewMode=story`. Night look: add `&globals=theme:dark`, or use the toolbar.
5. Edit the part in `packages/ui/src/`. Storybook reloads it.
6. Screenshot what you changed, phone and desktop, both looks:
   `pnpm --filter @wren/ui stories:shot --width 390 --dark records--worst-case shell--default`
   It writes PNGs to `<tmp>/wren-ui-shots/` and exits 1 on a page error, a console error or a failed `play`. Read the PNGs.
7. Check before commit: `./scripts/gates.sh ui`. Biome on changed files, typecheck of ui + portal, the portal's source guards, the artifact match. No tests during the redesign (WA-917): a part's old test or story `play` that no longer fits is rewritten or deleted.
8. Stop Storybook: Ctrl-C, or `pkill -f .storybook/serve.mjs`. Then `lsof -i :61000` shows nothing.

Run the full gate (`./scripts/gates.sh all`) once, at hand-off. Not in the loop.

## Page loop

For a whole page, the shell, or how apps and pages are laid out. The real app runs on a fake server: no backend, no sign-in.

1. Use the same Storybook (Loop, step 3). The pages sit under Wren and Client.
2. Open a page. The sidebar puts the portal under `App/`, after its Intro: `App/Wren/<place>/<group>` (Wren's team) and `App/Client/<place>/<group>` (a client's owner). The kit's groups follow: Templates, Components, Lab. A story id follows its title, for example `/?path=/story/app-client-campaigns-reactivation--default`. The hub's Page stories table lists every file. Links move inside the story.
3. Edit the page or part. Storybook reloads it.
4. Screenshot: `pnpm --filter @wren/portal stories:shot --width 390 --dark app-client-people-lists--default`.
5. A new page story: `export const X = pageAt("/place/page?view=all")` in its group's file, `apps/portal/web/src/stories/<client|wren>/<place>/<group>.stories.tsx` (Wren's team: `{ me: ADMIN }`). Name it for what it shows, without the group's name (`Spend`, not `OfficeSpend`). States: `{ mode: "pending" }`, `{ mode: "fails" }`. One answer swapped: `{ answers: { "<service>/<route>": body } }`. `check` runs once the reads are in; `lands` fails a story that opens another page. Data is Messy unless the story pins `tidy(story)`. A page with no story fails `stories-cover.test.ts`.
6. The console says `unmocked: <service>/<route>` for a read with no answer. Its test fails too. Add the answer in `apps/portal/web/src/mocks/data/`, typed with `serve<Api>(service, {...})` where the server exports its API type. Synthetic data only.
7. Test one file: `pnpm --filter @wren/portal test:stories web/src/stories/<file>` (it takes the checks lock itself). Then `./scripts/gates.sh ui`.
8. Stop it as in the Loop, step 8.

Records pages get the server's own types (`virtual:record-types`, from `apps/worker/src/record-types.ts`). A column the server adds shows in the stories at the next start.

## William's notes on a story

Dev Storybook draws Granule's rail on the right edge. William marks a part and presses Send. The mark is stored as a vireo note (`apps/portal/.storybook/marks.ts`). It never wakes a session. When William says to read marks, run `wren tune marks packages/ui/tune.json --new <this session's name>`. It prints `{ marks, pins }`. Each mark names its story, part and shot. Fix it, check the story again, and answer it in vireo (`wren variants add`, answers). A pin is one element's own value (the "Only …" fold in a part's popover), stored in `packages/ui/pins.json` (dev only). Write each pin into the code as "Pins into code" says. Desktop browser only.

### Pins into code

A pin is a draft. The page draws it with a plain `!important` rule on a DOM path. That rule never ships. For each open pin:

1. Read its `source`: the rules that set the property on the element, with the file and the value as written (`var(--space-3)`). Edit there. No source means an inherited or default value: set it on the element's own part.
2. Pick the scope by what the element means, never by its place in the DOM. Ask why this one differs.
   - A look on one spot: a class on the element, or a scoped variable its part sets.
   - A reason in data or state (the latest row, an error): a prop or a variant on the component.
   - Never `nth-child` or a DOM path.
3. Snap the value to the scale: the token the source uses, or the nearest one. Off the scale: add a token or keep the literal, and say why in the answer.
4. A value with more numbers (`padding: 0 28px`) holds all of them: keep the ones William did not move.
5. Find every story that draws the part: `grep -rl "<Part" packages/ui/src apps/portal/src --include=*.stories.tsx`. Shoot them before and after (step 6). Only the pinned element may change.
6. Close it: `wren tune pin-done packages/ui/tune.json <id> --why "<what changed, plain words>"`. The pin stops drawing, and the code draws the value.

A pin under "Can't apply" matches no element, or several. Find it from its `name` and `where.box`, or ask William.

## Stories

- A story file sits beside its part: `packages/ui/src/<stem>.stories.tsx`, in CSF (`Meta`, `StoryObj` from `@storybook/react-vite`). Id = `<stem>--<export>` in kebab case.
- One story per state the part really has, named for what it shows: `Default`, `Empty`, `Loading`, `Failed`, `WorstCase` where the part has them, and named states (`PanelOpen`, `Bulk`, `NoWires`). A state the part does not have gets no story: the page that owns it draws it.
- No two stories show the same thing. A check at another width goes in the story's `play`: every story runs at 390 and 1280.
- Data comes from `packages/ui/src/fixtures/`, never inline in a story. A read's states: `answer`, `pending`, `fails` (`load.ts`). Long text and huge numbers: `WORST` (`worst.ts`). An address: `fakePlace`, or `usePlace` for a live one (`place.ts`). Records: `fakeRecords`, `useRecordsDemo` (`records.ts`).
- Fixtures are synthetic only. The repo is public: no real names, leads, amounts or clients.
- Unit tests import the same fixtures. A new fixture goes in the domain file, or a new one, and `fixtures/index.ts`.
- `parameters: { layout: "fullscreen" }` drops the 24px padding for a full-frame part (shell, records page).
- A story that shows an interaction does it in `play` (`storybook/test`: `userEvent`, `expect`, `fn`), not with a prop that fakes the end state.
- Widths: phone 390, tablet 820, desktop 1280 (the viewport toolbar, or `--width`).
- Long text never widens a page. `Button`, `Tag`, tab names and the workspace chip end in "…". A grid of parts gets `grid-cols-1` (or its items `min-w-0`). A count in a badge uses `short()` ("1.2B"); its hover keeps `num()`.

## Story tests

- `./scripts/gates.sh visual` runs every story as a test: it renders, its `play` runs, axe checks it. Light at 390, dark at 1280, one at a time, under the checks lock. About 20 s, peak 1.6 GB.
- No screenshot compare (off since 10-18): the look is yours to read with `stories:shot`, not a baseline's.
- An axe failure fails the story. A known gap gets `parameters: { a11y: { test: "todo" } }` with a one-line comment that says why. Fix the gap instead when it is small.
- `./scripts/gates.sh lint` builds every story (`stories:build`). A part's prop change that breaks a story fails there.

## When to leave the story

- **The preview**: the look depends on real data, past what the page story's fake data shows. Start the portal on your machine (`pnpm --filter @wren/portal preview`) and shoot it there. The preview is a build, not hot reload: run it again to see a change.
- **An HTML playground**: a new direction before any build, to compare looks fast. Throw it away after. Never keep it beside a part: it copies the code and drifts.
- **The live dev page** (`pnpm --filter @wren/portal dev`, :5173): `ui-design`'s `shoot.mjs` shows your own saved look, so both looks come out the same. Add `--light-js "document.documentElement.removeAttribute('style')"` for Wren's default light look.
- **Never** shoot or scan prod (`app.wrenautomation.com`): it spends the portal Worker's free request cap.

## Done

- Screens shot at 390 and 1280, light and dark, read by you.
- `gates.sh ui` passes. `DESIGN.md` changes in the same commit when a token or a rule moves.
- Storybook (61000) and any browser stopped.
