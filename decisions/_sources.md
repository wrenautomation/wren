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
- designs/2026-10-11-push-not-poll.md → [](2026-11-01-row-trigger-wakes.md)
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
