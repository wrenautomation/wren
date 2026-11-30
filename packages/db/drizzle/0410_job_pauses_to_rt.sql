-- job_pauses moves to the runtime as rt.pauses: rt migration 15 runs ALTER TABLE ... SET SCHEMA
-- when the box starts (wren designs/2026-11-30-shared-job-runtime.md). drizzle-kit wrote
-- DROP TABLE here; it would delete the open pauses, so this file only marks the snapshot change
SELECT 1;
