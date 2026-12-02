# Sources

Each design doc, with its cards or the reason it has none.

## Runtime

- designs/2026-09-17-platform-spec.md → [](2026-09-17-modular-monolith.md) [](2026-09-17-restate-cloud.md)
  - Stack pins and layout: a version list, in `package.json`.
- designs/2026-10-05-restate-self-host.md → [](2026-10-05-restate-self-host.md)
- designs/2026-11-09-own-runtime.md → [](2026-11-09-own-runtime.md) [](2026-11-09-caller-waits-first.md) [](2026-11-09-box-loads-turn.md) [](2026-11-09-desk-pulls-from-door.md) [](2026-11-09-caddy-front-door.md) [](2026-11-09-box-builds-handover.md) [](2026-11-09-door-call-shape.md) [](2026-11-13-portal-reads-on-box.md) [](2026-11-13-lazy-domains.md)
  - Phase 3 proxies and bridge rows: a move step, gone 11-09.
  - VPSs: hosts, in `docs/operations.md`.
- designs/2026-10-11-deployment.md → [](2026-10-11-three-homes.md)
- designs/2026-10-11-dead-letters.md → [](2026-10-11-no-broker.md) [](2026-10-11-dead-letter-rows.md) [](2026-09-17-modular-monolith.md)
- designs/2026-12-01-subject-dead-letters.md → [](2026-12-01-subject-dead-letters.md)
- designs/2026-10-16-maybe-sent.md → [](2026-10-16-maybe-sent.md)
- designs/2026-11-04-at-least-once.md → [](2026-11-04-at-least-once.md)
  - Restate's hourly disk snapshot: gone with Restate.
- designs/2026-10-16-loop-watchdog.md → [](2026-10-16-loop-watchdog.md)
- designs/2026-11-27-central-queue.md → [](2026-11-27-orchestrator-on-rt.md) [](2026-11-28-cdc-outbox-fanout.md)
- designs/2026-11-30-shared-job-runtime.md → [](2026-11-30-runtime-namespaces.md) [](2026-11-30-host-agent.md)
- designs/2026-11-01-loop-calls.md → [](2026-11-01-row-trigger-wakes.md)
- designs/2026-10-11-push-not-poll.md → [](2026-11-01-row-trigger-wakes.md) [](2026-10-11-push-wakes-poll-nets.md)
  - The loop template: a how-to in `docs/restate-durability.md`.
- designs/2026-11-09-render-lambda.md → [](2026-11-09-render-lambda.md)
- designs/2026-11-10-work-box.md → [](2026-11-10-work-box-runners.md)
- designs/2026-10-11-cache.md → [](2026-10-11-redis-cache.md)
  - Post-count cadence (`LOOK_TIERS`): a setting.
- designs/2026-10-26-limits.md → [](2026-10-26-limits-in-postgres.md)

## Data

- designs/2026-09-29-client-reactivation.md → [](2026-09-29-database-per-client.md)
  - The reactivation product (R5 and on): product scope, no system choice.
- designs/2026-09-30-client-isolation-and-audit.md → [](2026-09-29-database-per-client.md) [](2026-09-30-audit-log-seals.md)
- designs/2026-10-04-postgres-isolation.md → [](2026-10-04-isolation-by-job.md)
- designs/2026-10-06-db-design.md → [](2026-09-30-audit-log-seals.md)
  - FKs, indexes, shared views, `wren_settings`: reversible schema fixes.
- designs/2026-10-03-database-audit.md: no card: a read-only audit; its fixes are in `db-design`.
- designs/2026-10-07-key-store.md → [](2026-10-07-sealed-key-store.md)
- designs/2026-10-11-lake.md → [](2026-10-11-ducklake-history.md)
- designs/2026-10-06-edits-claude-templates.md → [](2026-10-07-templates-db-live.md)
  - Records declare their edits, Ask Claude on any record: UI behavior, no store choice.
- designs/2026-10-07-templates-live-copy.md → [](2026-10-07-templates-db-live.md)
- designs/2026-10-07-training-record.md → [](2026-10-07-draft-events.md)
- designs/2026-10-20-platform-objects.md → [](2026-10-20-platform-objects.md)
- designs/2026-10-09-custom-fields.md → [](2026-10-09-custom-fields.md)
- designs/2026-11-08-folders.md → [](2026-11-08-folder-tree.md)
- designs/2026-10-18-journeys.md → [](2026-10-18-pipeline-journeys.md)
- designs/2026-11-02-campaigns.md → [](2026-11-02-campaigns-on-map.md)
- designs/2026-10-07-per-client-runs.md: no card: which parts run per client; follows the database-per-client card.
- designs/2026-11-09-knowledge-repo.md: no card here: Canon's choice (markdown in git is the truth, Postgres the index); its record belongs in `canon/`.

## Outside

- designs/2026-09-21-content-channels.md → [](2026-09-21-content-port.md)
- designs/2026-10-20-autobrowse-pieces.md → [](2026-10-20-autobrowse-pieces.md)
- designs/2026-10-06-llm-gateway.md → [](2026-10-06-free-key-gateway.md) [](2026-10-27-claude-direct.md)
- designs/2026-10-18-fetch-ladder.md → [](2026-10-18-fetch-ladder.md)
- designs/2026-11-08-egress.md → [](2026-11-08-egress-allowlist.md)
- designs/2026-10-07-vendor-keys.md → [](2026-10-07-vendor-key-resolver.md)
  - `crm` handlers on the worker: where a CLI command runs, no system choice.
- designs/briefs/2026-10-19-api-keys-w2-accounts-rows.md → [](2026-10-19-vault-key-mirror.md)
- designs/2026-10-06-credential-links.md → [](2026-10-06-credential-links.md)
- designs/2026-10-05-access.md → [](2026-10-05-fixed-roles.md)
- designs/2026-10-06-scoped-access.md → [](2026-10-06-scoped-grants.md)
- designs/2026-10-07-mail-access.md → [](2026-10-07-mail-trusted-app.md)
- designs/2026-10-04-mailbox-fleet.md → [](2026-10-04-routed-mail-transport.md)
- designs/2026-10-06-mail-push.md → [](2026-10-11-push-wakes-poll-nets.md)
- designs/2026-10-04-webhooks-serverless-round-2.md → [](2026-10-11-push-wakes-poll-nets.md)
  - Lambda and Restate Cloud cost measures: facts of 10-04, superseded by the own runtime.
- designs/2026-10-04-booking-webhook.md: no card: round 1's push-or-poll table; round 2 and push-not-poll replace it.
- designs/2026-10-12-push-everywhere.md → [](2026-10-12-social-push-door.md) [](2026-12-02-inbound-events.md)
- designs/2026-10-06-calendar.md → [](2026-10-06-own-calendar.md)
- designs/2026-10-21-esign-and-newsletter.md → [](2026-10-21-documenso-esign.md) [](2026-10-21-listmonk-postback.md)
- designs/2026-10-15-wise-billing.md → [](2026-10-15-wise-billing.md)
- designs/2026-10-07-webhooks-out.md → [](2026-10-07-webhooks-out.md)
- designs/2026-10-16-decide.md → [](2026-10-16-decide-seam.md)
- designs/2026-11-30-username-probe.md → [](2026-11-30-username-probe.md)
- designs/2026-10-06-in-house-tools.md: no card: a list of what each tool replaces, for books and the panel.

## UI

- designs/2026-10-03-console-ui.md → [](2026-10-03-shadcn-on-base-ui.md)
  - React Flow for `RunView` and the per-page build steps: drawing code, no system choice.
- designs/2026-10-03-console-standard.md → [](2026-10-03-declarative-records.md)
- designs/2026-10-14-portal-requests.md → [](2026-10-14-portal-request-budget.md)
- designs/2026-10-16-portal-libs.md → [](2026-10-16-tanstack-and-rhf.md)
  - Menus open on hover: Base UI Popover settings, no system choice.
- designs/2026-10-17-ui-workbench-and-fast-ci.md → [](2026-10-17-ladle-stories.md) [](2026-10-17-turbo-cache-and-template-db.md)
  - `DESIGN.md` from impeccable: a doc, later replaced by the artifacts.
- designs/2026-10-17-storybook-visual-tests.md → [](2026-10-17-stories-as-tests.md)
- designs/2026-10-20-design-language.md → [](2026-10-21-artifact-spec.md)
  - Metro renderer and shape model: drawing code and the map's data; the map choice is [](2026-11-02-campaigns-on-map.md).
- designs/2026-10-21-artifact-match.md → [](2026-10-21-artifact-spec.md)
- designs/2026-11-04-portal-places.md → [](2026-11-04-lean-places.md)
- designs/2026-11-04-multi-user-runtime.md → [](2026-11-04-claude-relay.md) [](2026-11-04-setup-per-product.md) [](2026-11-04-assistant-ui-thread.md) [](2026-11-04-docked-agent-panel.md) [](2026-11-30-one-agent-setup.md)
  - Decision 1, where workers run: deferred; no cluster until the first multi-user load.
  - Decision 7, files in a chat: a chat feature.
  - Decision 8, a client's key through a gateway: not built.
  - Decisions 9 to 16: chat features (choices, steps, slash commands, link previews, context meter).
- designs/2026-11-08-live-topics.md → [](2026-11-08-live-topics.md)
- designs/2026-11-11-agent-panel.md → [](2026-11-11-agent-change-log.md) [](2026-11-11-gate-at-the-act.md)
  - D3, how a page says what is in view: the page line in [](2026-11-04-docked-agent-panel.md).
- designs/2026-11-12-explorer.md → [](2026-11-12-home-paths-and-edges.md) [](2026-11-12-adapter-where-data-lives.md) [](2026-11-12-lift-in-orrery.md)
  - D3 agent access and D5 cross-host routes: in the adapter card. D4 path grammar and D7 client overlays: in the home-path card.
- designs/2026-11-13-portal-speed.md → [](2026-11-13-speed-from-traffic.md)
- designs/2026-11-26-raycast-light.md → [](2026-11-26-raycast-showcase-look.md) [](2026-11-28-raycast-light-base.md)
  - D2 Aerie Tasks board and D3 To approve bento: page layouts, no system choice.
- designs/2026-11-26-redesign.md → [](2026-11-26-redesign-drafts.md) [](2026-11-26-top-nav-pills.md)
  - D3 Anton: in [](2026-11-04-docked-agent-panel.md). D4 Aerie Tasks: a page layout.

## Run

- designs/2026-11-30-own-package-bumps.md → [](2026-11-30-renovate-own-pins.md)
- designs/2026-10-27-test-audit.md → [](2026-10-27-integration-holds-deploy.md) [](2026-10-27-tests-report-only.md)
- designs/2026-11-15-test-trim.md → [](2026-11-16-tests-rearmed.md)
- designs/2026-10-11-load-testing.md → [](2026-10-11-k6-throwaway-stack.md)
- designs/2026-10-21-dev-loop.md → [](2026-10-21-dev-on-prod-data.md)
  - `wren-look`, layout read as text: a check tool, no system choice.
- designs/2026-10-24-code-quality-handoff.md → [](2026-10-24-layer-guard.md)
  - The big-file splits: pure moves, no system choice.
- designs/2026-10-06-flags-experiments-surveys-heatmaps.md → [](2026-10-06-own-feature-flags.md)
  - Heatmaps, experiments and surveys: product features on the same tables.
- designs/2026-12-02-architecture-record.md: no card: the plan for this record.
- Code, no design doc: `scripts/push.sh` → [](2026-10-17-one-push-path.md); `docs/operations.md` → [](2026-10-22-gated-deploy.md)
