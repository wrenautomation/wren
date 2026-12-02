---
title: "DuckLake on S3: nightly snapshots of every database, all history kept"
status: current
date: 2026-10-11
area: Data
replaces: []
replaced_by: []
covers: [apps/cli/src/lake-sync.ts]
verified: 7afacfa8b
sources: [designs/2026-10-11-lake.md]
---
## Problem

Time-travel queries: any table as it was on any day, and keep every row, without a warehouse service.

## Options

- Databricks-style hosted stack: costs money.
- DuckLake: Parquet in S3, catalog in Postgres `wren_lake`, DuckDB in process (picked).
- 11-27: ClickHouse, ScyllaDB, partitions: a second store or no gain yet.

## Choice

`wren lake sync` (CI nightly) writes each changed table as a snapshot; snapshots never expire. `wren lake sql --at <time>`. `lake/models/*.sql` build `warehouse.*`. Kept and tuned on 11-27 after 5 failed nights.

## When to switch

A dashboard needs live raw events, or a table passes ~100M rows: ClickHouse.
