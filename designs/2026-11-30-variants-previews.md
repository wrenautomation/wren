# Variants: see every sample fast, move between levels fast (WA-1476)

2026-11-30. William: "i rememebr the original mockups had hovers and the ability to see every piece fo every variant or do some sort of nested lickcs / previews ... i have to click aroudn a lot just to see the deisgns when iw atn tobe able toquickly mvoe into diff level sfast".

## Goal

- A batch card (Batches list) and an Explorer batch tile show up to 8 stills with no click. A batch with more shows 7 and "+k". The batch page shows all.
- A resting pointer on a still shows it large.
- One click reaches any level. One key steps sideways between a subject's batches.

## What prod does now (shots 11-30)

| Place | Now | Why |
|---|---|---|
| Tree (Explorer › Vireo › subject) | Hover card and arrow keys exist. Image samples draw "Aa"; the card shows text. Rail labels already link to the batch (`tree-stage.tsx:62`). | Image samples have `poster` null. The tree reads `poster` raw (`console.ts` subject). |
| Batches cards | Open image batches show no picture. Video batches show one still. | `records.ts` `thumbs` keeps `poster is not null` and, with `distinct on`, only the first. |
| One batch | Full sample cards. Only a "Batches" back button. | No prev/next batch, no way to the tree. |
| Explorer batch column | One picture per batch: the first sample's. | `vireo-tree.ts` `batchRow`. |

The largest gap is data: image samples have no still. Every view that reads `poster` already draws one.

## Decision 1: where an image sample's still comes from

Priorities, in order: (1) the page loads fast with 10–30 stills on screen; (2) one rule, so no view draws its own fallback; (3) no new infra or spend; (4) old samples get stills too.

Images are 200–450 KB (marks at 1024 px). Measured: one mark is 233 KB as png and 12 KB as a 640 px webp. A Batches page of 20 cards × 8 full-size stills is ~50 MB.

| Option | How | For | Against |
|---|---|---|---|
| A. Read rule | `poster ?? (image media)` in every read | No write, no backfill | Full-size files as thumbs (~50 MB a page). Every read site must remember the rule. |
| B. Copy at add | `poster = media` when the sample is an image | One write; reads unchanged | Same weight as A. Plus a backfill. |
| **C. Thumb at write (pick)** | Vireo host hook `thumb(bytes) → webp`. `add`, `append` and `edit` make one when an image sample has no poster; `posters` backfills. | ~12 KB a still. Reads unchanged. Same shape as the live-page `shoot` hook. The Vireo CLI is the only writer of samples (`console.ts:497-520` has no add route), so every new sample gets one. | Vireo publish + pin bump. |
| D. Resize at read | Self-hosted imgproxy, or a resize route on the Lambda | Any size, no stored thumbs | A new service or a cold start on every still; signed S3 URLs need a proxy. |

Pick C. Explorer's own fallback (`poster ?? image media`, `packages/paths/src/vireo.ts`) goes in the same change: `poster` is the one rule.

Build:

- Vireo 0.20.0 (`vireo/src`):
  - `CliHost.thumb?(bytes, ext) → webp bytes`; `Bucket.get(uri)`.
  - `posterless()` takes image media (`IMAGE_MEDIA`, `schema.ts`) as well as https pages.
  - `posters` thumbs images and shoots pages.
  - `setPoster(id, poster, by, from)` writes only while the sample has no poster and still has the media `from`; else it skips and `posters` lists it as skipped. A slow backfill never puts back an old still.
  - Any media edit with no poster makes a new still (image: thumb; https: shot). When none can be made (a video), the old still stays, as before.
  - An https image is read with `fetchBytes`; the bucket reads only `s3://`.
  - `batch()` orders samples by `position`, then id. Today it is id, so a closed batch's "Sample 3" is not the #3 he marked while open.
  - `batch()` returns `batches: {n, title, state, ref}[]`, the subject's, n ascending.
- wren `apps/cli/src/variants.ts`: `thumb` = sharp (already in apps/cli), 640 px on the long side, webp q80; `get: s3.get` in `checked()`.
- Pin `@william_jin/vireo` 0.20.0 in `apps/cli`, `packages/variants` and `packages/paths`.
- Order: publish Vireo (tag) → bump the pin → deploy → `node scripts/prod-wren.mjs variants posters` from this Mac (99 image samples, 10 live pages through the render Lambda, under $0.01). Then the next `variants promote` diff must hold only `poster` lines (`knowledge.ts:94`).

## Decision 2: a batch card shows its stills

A strip in place of the one picture: `Thumb.stills` (`packages/core/src/records.ts`) holds the first 8 samples' stills in shown order (null = none yet) and `Thumb.total` the count. Card media `"strip"` (`packages/ui/src/card-grid.tsx`) draws `StillStrip` (`packages/ui/src/still-strip.tsx`).

- One 16:9 box at every count, so cards in a row line up: 1 whole; 2 side by side; 3–4 a 2×2; 5–8 two rows of 4.
- 9 or more: 7 stills, then "+k" (k = samples not shown).
- A null still is a fill tile with "#N".
- Order: `position`, then id (his shuffled order). Tile #N = the #N on the batch page, open or closed.
- Blind: `records.ts` `thumbs` is raw SQL. It selects `poster` and `position` only: no verdict, name or why.
- Explorer batch tiles: `Item.stills` (`packages/core/src/paths.ts`), filled in `packages/paths/src/vireo-tree.ts` `batchRow`; `explorer-panes.tsx` `DefaultTile` draws the same strip. Only Vireo batch items carry `stills`.
- Signed URLs are signed as of the hour (`s3MediaHost`, `packages/starling/inbound/src/media.ts`). A list that reads again on each Vireo write (`live: ["variants"]`) then gets the same URLs, and the browser cache hits.

## Decision 3: hover peek

A pointer that rests 250 ms on a still opens a float: the still at 320 px wide and "#N". The float moves at once between tiles of one page (no second wait). It takes the tree hover card's look (`.tip`, artifact pass 5: 12 px radius, `--raise`, 140 ms fade and 3 px rise). It is Base UI `PreviewCard` with one shared handle; `StillPeek` mounts once per grid.

Precedent: YouTube's grid (PT-6). A resting pointer on a thumbnail shows more of it in place; the page does not change. Mock v3 (`M3SGPx4W6jCcHBiGwet3tu`) is the email loop and has no preview.

- Tiles are no tab stops (8 a card × 20 cards). Keyboard: the card opens the batch.
- Touch: no peek. A tap opens the batch.
- A tile click opens the batch: the whole card is one link.

## Decision 4: level moves

Precedent: Linear's issue page. The header has ‹ › and "3 / 24"; K and J step to the previous and next issue. (From the live product; shoot one at proof and file it as a reference.)

| From | To | How |
|---|---|---|
| One batch | the previous or next batch of its subject | ‹ › around "3 / 6" (place, not n); K / J |
| One batch | any batch of the subject | "3 / 6" opens a menu of all (n, title, open) |
| One batch | the subject's tree | "Tree" link in the header |
| Tree | a batch | rail label link (exists) |
| Batches card | the batch | card click (exists) |

- "4 of 6" is the place in `batches[]`, never `n`: a merge deletes a batch and leaves a gap in n.
- K / J do nothing while a field has focus (`typing`), a sample is staged full screen or a dialog is open.
- The two neighbours read at page load (`readCall`), so a step shows at once.
- `OneBatch` no longer remounts per batch: `useCall` keeps the batch on screen while the next reads. "New samples" holds only a re-read of the same batch.
- An answer kept from before 0.20 has no `batches`: no arrows, no count; the Tree link stays.

## State table

Strip:

| State | Shows | Enters on | Next | Motion out |
|---|---|---|---|---|
| Loading | placeholder card, 16:9 pulse | list read | typical | each tile fades in on load (200 ms) |
| No stills | no media box | batch of text samples | — | none |
| One | one 16:9 still | 1 sample | — | fade in |
| Typical | 2–8 tiles; no empty cell (3: one tall lead and two stacked, as X lays out 3 photos) | — | peek | — |
| Many | 7 tiles and "+k" | 9+ samples | peek | — |
| Partial | a tile with no still is a fill with "#N" | no thumb yet | typical after `posters` | fade in |
| Load failed | fill with "#N" | image 404, or 403 on a URL past its day | — | none |
| Re-read | same tiles, no fade | a Vireo write pushes `variants` | — | none (same URL, cached) |
| Narrow 390 | one card across; same box | width | — | — |

Peek:

| State | Shows | Enters on | Next | Motion out |
|---|---|---|---|---|
| Idle | — | — | opening | — |
| Opening | — | pointer rests 250 ms | open | 140 ms fade + 3 px rise |
| Open | still 320 px, "#N" | — | moved, closing | — |
| Moved | same float, new still; it sits off the whole strip, so it never covers a tile of it | pointer on another tile | open | none in one strip; position eases 120 ms to another strip |
| Closing | — | pointer leaves, Esc | idle | 140 ms fade |
| Touch | none | coarse pointer | — | — |

Batch switcher:

| State | Shows | Enters on | Next | Motion out |
|---|---|---|---|---|
| Middle | ‹ › on, "3 / 6", Tree | — | switching, menu | — |
| First / last | that arrow dim, no hover | first or last in `batches[]` | switching | opacity eases 150 ms |
| One batch | Tree only | 1 batch, or an old answer | — | — |
| Switching | the old batch stays | ‹ ›, K/J or a menu pick | shown, failed | new batch swaps in (prefetched: at once) |
| Failed | old batch stays; bar "Batch x did not load: <why>" + Retry | read fails | switching | — |
| Menu open | all batches, current ticked | click the count | switching, closed | popover 150 ms |

Motion (MV-1): K/J and ‹ › are frequent and keyboard. The batch swap is instant: a prefetched batch is already there, and a fade on a keyboard step slows him (named MO-4 exception, open conflict `conflict-ui-motion-frequency-gate`).

## Tests

- Vireo: `posterless` lists images and pages, not video; `setPoster` with `from` skips a sample that got a poster; `batch()` order with tied positions; `batch().batches`.
- wren: `vireo-tree` `batchRow` stills in order with nulls; strip stories at 0, 1, 2, 4, 8, 9 and 100 samples, partial, and failed; batch page stories: middle, first, one batch, failed.

## Out of scope

- Video samples: they keep their posters.
- Vireo `batches()` thumbs (the console's batches route) feed no portal page; it only gets the position order.

## Log

- 11-30: options for the still seam; pick C (thumb at write and backfill). A dropped: SQL filters at two reads.
- 11-30 advisor: re-thumb on media edit; `batch()` order by position; strip query blind by shape; strip is a new part, not pass 5's `.strip`.
- 2026-11-30: goldfish review: 44 findings (critic 15, reader 15, zoom-out 15, overlaps merged), 28 applied, 8 rejected; open: none. Blocker applied: no console add route exists, so C covers every write. Rejected: cut the batch menu (K/J steps one at a time); no cap on strip stills (kept 8 and a total: a 100-sample batch signed 100 URLs per live push).
- 2026-11-30: fresh-eye review of the proof shots, 10 findings, 4 applied: the peek anchors on the strip (it covered its own lower tiles); tiles fill every cell (3 left a hole); a failed tile shows "#N"; the count is "3 / 6" by place (it read "Batch 3 of 3" on batch 4). Rejected: one tile shape at every count (the fixed 16:9 box keeps a row of cards level; tiles crop); the card hover tint and its select circle (card-grid, older than this); the dim first/last arrow (disabled is exempt from contrast, and it keeps its place). Stale: the "opener:1" bar text and the menu focus ring (shots predate the fix).
