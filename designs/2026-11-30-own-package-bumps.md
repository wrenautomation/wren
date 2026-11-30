# Our own package bumps (WA-1475)

Status: built 11-30. Runbook: `docs/operations.md`, "Our own package bumps (Renovate)".

## Goal

wren runs the newest tested version of each of our own npm packages (`@william_jin/*`), with no
session bumping pins by hand.

## Problem

wren pins our packages exact, in 11 `package.json` files. Nobody bumps them, so they drift:
on 11-30, `models` and `read` sat at 0.77.1 with 0.84.0 on npm, and `compaction` was pinned at
both 0.68.10 and 0.68.12. autobrowse published only by hand, so npm lagged its main.

## Options weighed

| | Option | For | Against |
|---|---|---|---|
| 1 | Renovate in our own Actions: a branch per new version, CI tests it, the bot merges it when green | every package, every bump tested; open source, self-hosted, free | a GitHub App for the token; a green bump deploys with no person in the loop |
| 2 | 1, plus each package repo publishes on every green main push | npm never lags the repo | many permanent public versions; the repo's CI must be green first |
| 3 | Link sibling repos (workspace or file links), no npm | no publish step | CI and the box cannot see sibling repos; one repo's unfinished work breaks wren; joins repos kept apart on purpose |
| 4 | A bump script sessions run by hand | no bot, no token | drifts again: the cause of today's drift |

Priorities, in order: every bump tested before prod; no drift; no extra cost; least new parts.

## Decision

1 for wren, plus 2 for autobrowse (William, 11-30). Engine keeps publishing on a `v*` tag.

- `renovate.json`: only `@william_jin/*`, exact pins, branch automerge (no pull request). Engine
  packages share one branch: one release carries them all.
- `renovate.yml`: hourly. The GitHub App `wren-renovate` (id 5997108, this repo only) signs the
  pushes. A `GITHUB_TOKEN` push starts no workflow, so CI would never test the branch.
- `ci.yml` runs on `renovate/**` without the report-only gates (`unit-ui`, stories): a red report
  would hold the merge. Deploy stays `main`-only, so the merge into `main` deploys.
- autobrowse `release.yml`: on a green `ci` run for a push to main. Version: package.json's when
  it is ahead of npm (a minor bump by hand), else npm latest + 1 patch. Set in the runner only;
  the tag `v<version>` marks the released commit. No package file changed since the last released
  tag: no release, so a test or doc push makes no version.

## Risks

- A bump that passes CI but breaks prod deploys on its own. Same as any green push to main; the
  deploy's handover and rollback cover it.
- A red bump branch waits, and the next version rebases it. A package bump that wren's code must
  follow stays red until a session fixes it: the branch is the signal.
- A bump changes the lockfile, so CI's install cache misses and `onnxruntime-node`'s postinstall
  downloads again. It timed out once on 11-30 (`schema` red, deploy held); the next push passed.
- Lost app key: make a new key on the app's settings page and set `RENOVATE_APP_KEY` again.

## Decision log

- 2026-11-30: William: option 1 for wren, option 2 for autobrowse once its CI is green. App
  token over a personal token: scoped to this repo, not tied to his login.
- 2026-11-30: autobrowse CI fixed (darwin launch case, live-view select-all, two overlay
  races). The overlay smoke had failed since 11-25 (the island became the default look), which
  would block every release; it now starts in the panel look.
- 2026-11-30: first run: `renovate/engine` bumped six engine pins to 0.84.0 (one `compaction`
  version again), CI green on the branch, the bot merged it (3831b3e3e), deployed in 3c5938f98.
