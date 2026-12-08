/**
 * Schema `rt` (designs/2026-11-09-own-runtime.md): queue, journal, object state, awakeables, cache.
 * Own migrations table; `migrate()` is idempotent and safe to run from every process at start.
 */
import type postgres from "postgres";

const V1 = `
CREATE TABLE rt.invocations (
  id text PRIMARY KEY,
  service text NOT NULL,
  handler text NOT NULL,
  key text,
  exclusive boolean NOT NULL DEFAULT false,
  holds boolean NOT NULL DEFAULT false,
  input bytea NOT NULL,
  headers jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'suspended', 'done', 'paused', 'killed')),
  run_at timestamptz NOT NULL DEFAULT now(),
  wake boolean NOT NULL DEFAULT false,
  attempt int NOT NULL DEFAULT 0,
  failures int NOT NULL DEFAULT 0,
  lease_until timestamptz,
  cancel boolean NOT NULL DEFAULT false,
  build text,
  idem_key text,
  parent_id text,
  parent_seq int,
  result bytea,
  error jsonb,
  last_failure jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);
CREATE UNIQUE INDEX invocations_idem ON rt.invocations (service, handler, coalesce(key, ''), idem_key)
  WHERE idem_key IS NOT NULL;
CREATE UNIQUE INDEX invocations_holder ON rt.invocations (service, key) WHERE holds;
CREATE INDEX invocations_due ON rt.invocations (run_at) WHERE status IN ('pending', 'suspended');
CREATE INDEX invocations_lease ON rt.invocations (lease_until) WHERE status = 'running';
CREATE INDEX invocations_key_queue ON rt.invocations (service, key, created_at)
  WHERE exclusive AND status = 'pending' AND NOT holds;
CREATE INDEX invocations_parent ON rt.invocations (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX invocations_open ON rt.invocations (status) WHERE status IN ('paused', 'killed');

CREATE TABLE rt.journal (
  invocation_id text NOT NULL REFERENCES rt.invocations (id) ON DELETE CASCADE,
  seq int NOT NULL,
  kind text NOT NULL,
  name text NOT NULL DEFAULT '',
  done boolean NOT NULL DEFAULT false,
  value bytea,
  error jsonb,
  wake_at timestamptz,
  ref text,
  tries int NOT NULL DEFAULT 0,
  first_at timestamptz,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invocation_id, seq)
);

CREATE TABLE rt.state (
  service text NOT NULL,
  key text NOT NULL,
  name text NOT NULL,
  value bytea NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service, key, name)
);

CREATE TABLE rt.awakeables (
  id text PRIMARY KEY,
  invocation_id text NOT NULL,
  seq int NOT NULL,
  value bytea,
  error jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX awakeables_invocation ON rt.awakeables (invocation_id);

CREATE UNLOGGED TABLE rt.cache (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  expires_at timestamptz
);

-- what each handler is, written by every process that serves it (exclusive decides key locking)
CREATE TABLE rt.handlers (
  service text NOT NULL,
  handler text NOT NULL,
  object boolean NOT NULL,
  exclusive boolean NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service, handler)
);

-- a child finished, an awakeable resolved, a cancel came: run the invocation again now
CREATE FUNCTION rt.wake(p_id text, p_now timestamptz) RETURNS void
LANGUAGE sql AS $$
  UPDATE rt.invocations SET wake = true,
    status = CASE WHEN status = 'suspended' THEN 'pending' ELSE status END,
    run_at = CASE WHEN status = 'suspended' THEN p_now ELSE run_at END
  WHERE id = p_id AND status IN ('pending', 'running', 'suspended');
  SELECT pg_notify('rt_wake', '');
$$;

CREATE FUNCTION rt.cancel(p_id text, p_now timestamptz) RETURNS void
LANGUAGE sql AS $$
  UPDATE rt.invocations SET cancel = true WHERE id = p_id AND status NOT IN ('done', 'killed');
  SELECT rt.wake(p_id, p_now);
$$;

-- every write of a turn starts here: renews the lease, or aborts the transaction if the turn lost it
CREATE FUNCTION rt.fence(p_id text, p_attempt int, p_lease_ms int) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE rt.invocations SET lease_until = now() + make_interval(secs => p_lease_ms / 1000.0)
    WHERE id = p_id AND attempt = p_attempt AND status = 'running';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rt fenced: % attempt %', p_id, p_attempt USING ERRCODE = 'RT001';
  END IF;
END $$;
`;

/** Phase 3: Restate proxies wait on a Restate awakeable (`reply`); bridge rows keep Restate's id. */
const V2 = `
ALTER TABLE rt.invocations ADD COLUMN reply text, ADD COLUMN replied_at timestamptz, ADD COLUMN remote text;
CREATE INDEX invocations_unreplied ON rt.invocations (completed_at)
  WHERE reply IS NOT NULL AND replied_at IS NULL AND status IN ('done', 'killed');
`;

/**
 * Phase 3: views shaped like Restate's admin SQL tables, so the watchdog, the dead-letter queue
 * and the console read pg loops with the same queries. Timestamps as ISO text, as Restate sends.
 */
const V3 = `
-- when the status last changed: Restate's modified_at (the watchdog's "stuck since", a letter's paused at)
ALTER TABLE rt.invocations ADD COLUMN moved_at timestamptz NOT NULL DEFAULT now();
CREATE FUNCTION rt.moved() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN NEW.moved_at := now(); RETURN NEW; END $$;
CREATE TRIGGER invocations_moved BEFORE UPDATE OF status ON rt.invocations
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION rt.moved();

CREATE SCHEMA rt_admin;
CREATE FUNCTION rt_admin.iso(t timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT to_char(t AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
CREATE FUNCTION rt_admin.failure(e jsonb) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN e IS NULL THEN NULL
  ELSE '[' || coalesce(e->>'code', '500') || '] ' || coalesce(e->>'message', '') END $$;
CREATE FUNCTION rt_admin.target(service text, key text, handler text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT service || coalesce('/' || key, '') || '/' || handler $$;

CREATE VIEW rt_admin.sys_invocation AS
SELECT i.id,
  rt_admin.target(i.service, i.key, i.handler) AS target,
  i.service AS target_service_name, i.key AS target_service_key, i.handler AS target_handler_name,
  CASE
    WHEN i.status IN ('done', 'killed') THEN 'completed'
    WHEN i.status <> 'pending' THEN i.status
    WHEN i.run_at > now() AND NOT i.wake THEN 'scheduled'
    WHEN i.exclusive AND NOT i.holds AND EXISTS (
      SELECT 1 FROM rt.invocations h WHERE h.holds AND h.service = i.service AND h.key = i.key)
      THEN 'pending'
    WHEN i.failures > 0 THEN 'backing-off'
    ELSE 'ready'
  END AS status,
  CASE WHEN i.parent_id IS NULL THEN 'ingress' ELSE 'service' END AS invoked_by,
  i.parent_id AS invoked_by_id,
  rt_admin.target(p.service, p.key, p.handler) AS invoked_by_target,
  rt_admin.failure(i.last_failure) AS last_failure,
  CASE WHEN i.status = 'killed' THEN 'killed' WHEN i.status = 'done' THEN
    CASE WHEN i.error IS NULL THEN 'success' ELSE 'failure' END END AS completion_result,
  rt_admin.failure(i.error) AS completion_failure,
  i.attempt AS retry_count,
  i.build AS pinned_deployment_id,
  rt_admin.iso(i.created_at) AS created_at,
  rt_admin.iso(i.moved_at) AS modified_at,
  CASE WHEN i.status = 'pending' AND i.run_at > i.created_at THEN rt_admin.iso(i.run_at) END AS scheduled_at,
  CASE WHEN i.status = 'pending' AND i.run_at > i.created_at THEN rt_admin.iso(i.run_at) END AS scheduled_start_at,
  rt_admin.iso(i.completed_at) AS completed_at
FROM rt.invocations i LEFT JOIN rt.invocations p ON p.id = i.parent_id;

CREATE VIEW rt_admin.state AS
SELECT service AS service_name, key AS service_key, name AS key,
  convert_from(value, 'UTF8') AS value_utf8, value
FROM rt.state;

CREATE VIEW rt_admin.sys_service AS
SELECT DISTINCT service AS name, bool_or(object) OVER (PARTITION BY service) AS object FROM rt.handlers;

CREATE VIEW rt_admin.sys_journal AS
SELECT invocation_id AS id, seq AS index, kind AS entry_type, name,
  CASE WHEN error IS NOT NULL THEN '{"Failure":{"code":' || coalesce(error->>'code', '500')
    || ',"message":' || to_json(coalesce(error->>'message', ''))::text || '}}' END AS entry_json,
  done AS completed, rt_admin.iso(at) AS appended_at
FROM rt.journal;

-- a paused row's last failure as Restate's Paused event
CREATE VIEW rt_admin.sys_journal_events AS
SELECT id, 'Paused' AS event_type, rt_admin.iso(moved_at) AS appended_at,
  json_build_object('last_failure', json_build_object(
    'error_code', coalesce((last_failure->>'code')::int, 500),
    'error_message', last_failure->>'message'))::text AS event_json
FROM rt.invocations WHERE status = 'paused' AND last_failure IS NOT NULL;
`;

const V4 = `
-- the services the newest box runs on pg; every bridge lane skips them, so a slot that has not
-- yet seen it was superseded never sends a newly moved or renamed service back to Restate
CREATE TABLE rt.pg_services (
  service text PRIMARY KEY,
  build text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
`;

const V5 = `
-- the door refuses a handler marked ingressPrivate, as Restate's ingress does
ALTER TABLE rt.handlers ADD COLUMN private boolean NOT NULL DEFAULT false;
`;

const V6 = `
-- attach: a finished invocation settles the journal rows waiting on it
CREATE INDEX journal_attach ON rt.journal (ref) WHERE kind = 'attach' AND NOT done;

-- idempotency_key, as Restate's: a bridge row's id is its Restate twin's key (dead-letters pausedUnder)
CREATE OR REPLACE VIEW rt_admin.sys_invocation AS
SELECT i.id,
  rt_admin.target(i.service, i.key, i.handler) AS target,
  i.service AS target_service_name, i.key AS target_service_key, i.handler AS target_handler_name,
  CASE
    WHEN i.status IN ('done', 'killed') THEN 'completed'
    WHEN i.status <> 'pending' THEN i.status
    WHEN i.run_at > now() AND NOT i.wake THEN 'scheduled'
    WHEN i.exclusive AND NOT i.holds AND EXISTS (
      SELECT 1 FROM rt.invocations h WHERE h.holds AND h.service = i.service AND h.key = i.key)
      THEN 'pending'
    WHEN i.failures > 0 THEN 'backing-off'
    ELSE 'ready'
  END AS status,
  CASE WHEN i.parent_id IS NULL THEN 'ingress' ELSE 'service' END AS invoked_by,
  i.parent_id AS invoked_by_id,
  rt_admin.target(p.service, p.key, p.handler) AS invoked_by_target,
  rt_admin.failure(i.last_failure) AS last_failure,
  CASE WHEN i.status = 'killed' THEN 'killed' WHEN i.status = 'done' THEN
    CASE WHEN i.error IS NULL THEN 'success' ELSE 'failure' END END AS completion_result,
  rt_admin.failure(i.error) AS completion_failure,
  i.attempt AS retry_count,
  i.build AS pinned_deployment_id,
  rt_admin.iso(i.created_at) AS created_at,
  rt_admin.iso(i.moved_at) AS modified_at,
  CASE WHEN i.status = 'pending' AND i.run_at > i.created_at THEN rt_admin.iso(i.run_at) END AS scheduled_at,
  CASE WHEN i.status = 'pending' AND i.run_at > i.created_at THEN rt_admin.iso(i.run_at) END AS scheduled_start_at,
  rt_admin.iso(i.completed_at) AS completed_at,
  i.idem_key AS idempotency_key
FROM rt.invocations i LEFT JOIN rt.invocations p ON p.id = i.parent_id;
`;

const V7 = `
-- a caller waits on this row (a door call, a proxy call, a call from such a row): the Lambda
-- lane runs these first (design doc "Group 4")
ALTER TABLE rt.invocations ADD COLUMN caller_waits boolean NOT NULL DEFAULT false;
`;

const V8 = `
-- each box build that started (apps/worker/src/box-slot.ts): the newest takes new rows; an older
-- one sees it was superseded and finishes only the rows pinned to it. rt.pg_services is unused
-- from here (the bridge to Restate is gone); dropping it waits on William's yes.
CREATE TABLE rt.box_builds (
  build text PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now()
);
`;

const V9 = `
-- the Restate bridge's skip list; unused since V8 (William's yes, 11-09)
DROP TABLE rt.pg_services;
`;

const V10 = `
-- portal speed (designs/2026-11-13-portal-speed.md): waited calls per route and lane over the last
-- day and week, in seconds. started_at = first start, so a retry's wait counts as run.
CREATE INDEX invocations_created ON rt.invocations (created_at);
CREATE VIEW rt_admin.call_speed AS
WITH calls AS (
  SELECT i.service, i.handler,
    CASE WHEN i.build LIKE 'arn:%' THEN 'lambda' WHEN i.build LIKE 'worker/%' THEN 'box' ELSE 'desk' END AS lane,
    i.created_at,
    extract(epoch FROM i.completed_at - i.created_at)::float8 AS total_s,
    extract(epoch FROM coalesce(i.started_at, i.completed_at) - i.created_at)::float8 AS wait_s,
    extract(epoch FROM i.completed_at - coalesce(i.started_at, i.completed_at))::float8 AS run_s,
    i.error IS NOT NULL AS failed
  FROM rt.invocations i
  WHERE i.caller_waits AND i.completed_at IS NOT NULL AND i.created_at > now() - interval '7 days'
)
SELECT s.span, c.service, c.handler, c.lane,
  count(*)::int AS calls,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY c.total_s) AS p50,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY c.total_s) AS p90,
  percentile_cont(0.99) WITHIN GROUP (ORDER BY c.total_s) AS p99,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY c.wait_s) AS wait_p90,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY c.run_s) AS run_p90,
  (count(*) FILTER (WHERE c.failed))::int AS failed,
  rt_admin.iso(max(c.created_at)) AS last_at
FROM calls c
JOIN (VALUES ('day', interval '1 day'), ('week', interval '7 days')) AS s (span, width)
  ON c.created_at > now() - s.width
GROUP BY s.span, c.service, c.handler, c.lane;
`;

const V11 = `
-- schedules make runs (wren designs/2026-11-27-central-queue.md, phase 2): one row per job; the
-- box's pass inserts one invocation per due tick, idem_key = the tick, key = the job's name
CREATE TABLE rt.schedules (
  name text PRIMARY KEY,
  cron text NOT NULL,
  tz text NOT NULL,
  service text NOT NULL,
  handler text NOT NULL,
  input jsonb NOT NULL DEFAULT '{}',
  why text NOT NULL,
  last_tick timestamptz,
  last_outcome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

const V12 = `
-- outbox (wren designs/2026-11-27-central-queue.md, phase 3): one row per run move, written by
-- trigger in the same transaction as the move. Append-only; CDC reads it later (phase 4). No
-- retention cap: runs are kept forever too (~12k rows a day)
CREATE TABLE rt.events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invocation_id text NOT NULL,
  service text NOT NULL,
  handler text NOT NULL,
  key text,
  status text NOT NULL,
  attempt int NOT NULL,
  failures int NOT NULL,
  -- the move's own failure: error on an end, last_failure on a retry
  failure jsonb,
  lease_until timestamptz,
  build text,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX events_invocation ON rt.events (invocation_id, seq);
CREATE INDEX events_key ON rt.events (service, key, seq);
CREATE INDEX events_at ON rt.events (at);
-- wren jobs trace <job>: a job's last runs
CREATE INDEX invocations_job ON rt.invocations (service, key, created_at);
CREATE FUNCTION rt.moved_event() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
  INSERT INTO rt.events (invocation_id, service, handler, key, status, attempt, failures, failure, lease_until, build)
  VALUES (NEW.id, NEW.service, NEW.handler, NEW.key, NEW.status, NEW.attempt, NEW.failures,
    CASE
      WHEN TG_OP = 'UPDATE' AND NEW.error IS DISTINCT FROM OLD.error THEN NEW.error
      WHEN TG_OP = 'UPDATE' AND NEW.last_failure IS DISTINCT FROM OLD.last_failure THEN NEW.last_failure
      WHEN TG_OP = 'INSERT' THEN NEW.error
    END,
    NEW.lease_until, NEW.build);
  RETURN NULL;
END $$;
CREATE TRIGGER invocations_event_new AFTER INSERT ON rt.invocations
  FOR EACH ROW EXECUTE FUNCTION rt.moved_event();
CREATE TRIGGER invocations_event_moved AFTER UPDATE OF status, attempt ON rt.invocations
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.attempt IS DISTINCT FROM NEW.attempt)
  EXECUTE FUNCTION rt.moved_event();
`;

const V13 = `
-- CDC (wren designs/2026-11-27-central-queue.md, phase 4): the relay's slot reads only rt.events
-- inserts. A publication needs no wal_level change; the slot does (the relay waits for it).
CREATE PUBLICATION rt_events FOR TABLE rt.events WITH (publish = 'insert');
`;

const V14 = `
-- namespaces (wren designs/2026-11-30-shared-job-runtime.md, Option 2 C): each service's namespace,
-- set by the operator; the door checks it against the caller's grant. A service with no row is refused
CREATE TABLE rt.services (
  service text PRIMARY KEY,
  namespace text NOT NULL CHECK (namespace ~ '^[a-z][a-z0-9-]*$'),
  set_by text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
-- every service known so far is wren's, before the door checks
INSERT INTO rt.services (service, namespace, set_by)
SELECT service, 'wren', 'rt migration 14' FROM rt.handlers
UNION SELECT service, 'wren', 'rt migration 14' FROM rt.schedules
ON CONFLICT DO NOTHING;
`;

const V15 = `
-- pauses join the runtime (wren designs/2026-11-30-shared-job-runtime.md, phase 1): wren's
-- public.job_pauses (drizzle 0409) moves with its rows, ids, sequence and open-job index. A view
-- keeps the old name for the previous build during the hand-over; V16 drops it
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('public.job_pauses') AND relkind = 'r') THEN
    ALTER TABLE public.job_pauses SET SCHEMA rt;
    ALTER TABLE rt.job_pauses RENAME TO pauses;
    ALTER SEQUENCE rt.job_pauses_id_seq RENAME TO pauses_id_seq;
    ALTER INDEX rt.pk_job_pauses RENAME TO pk_pauses;
    ALTER INDEX rt.uq_job_pauses_open_job RENAME TO uq_pauses_open_job;
    CREATE VIEW public.job_pauses AS SELECT * FROM rt.pauses;
  ELSE
    CREATE TABLE rt.pauses (
      id serial NOT NULL,
      job varchar(200) NOT NULL,
      why text NOT NULL,
      held_by varchar(320) NOT NULL,
      held_at timestamptz NOT NULL DEFAULT now(),
      until timestamptz NOT NULL,
      released_at timestamptz,
      released_by varchar(320),
      CONSTRAINT pk_pauses PRIMARY KEY (id)
    );
    CREATE UNIQUE INDEX uq_pauses_open_job ON rt.pauses (job) WHERE released_at IS NULL;
  END IF;
END $$;
`;

const V16 = `
-- every build reads rt.pauses (V15 is live since 3f3a00e51); the hand-over view goes
DROP VIEW IF EXISTS public.job_pauses;
`;

const V17 = `
-- subject dead letters (wren designs/2026-12-01-subject-dead-letters.md): the thing a run works on
-- (door header wren-subject), same-failure strikes per (service, subject), and open dead rows a
-- claim holds. Only a retry policy with deadAfter writes strikes or dead rows
ALTER TABLE rt.invocations ADD COLUMN subject text;
CREATE INDEX invocations_subject ON rt.invocations (service, subject, created_at)
  WHERE subject IS NOT NULL;
CREATE TABLE rt.strikes (
  service text NOT NULL,
  subject text NOT NULL,
  fingerprint text NOT NULL,
  -- unknown failures in a row with this fingerprint; total: any fingerprint since the last ok
  streak int NOT NULL,
  total int NOT NULL,
  last_error text,
  -- the streak's first strike
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service, subject)
);
CREATE TABLE rt.dead_subjects (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service text NOT NULL,
  subject text NOT NULL,
  fingerprint text NOT NULL,
  why text NOT NULL,
  -- 'runtime', or the person or grant that parked it
  by text NOT NULL,
  -- the run that died; null when parked by hand
  invocation_id text,
  at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by text
);
CREATE UNIQUE INDEX dead_subjects_open ON rt.dead_subjects (service, subject) WHERE closed_at IS NULL;
`;

const V18 = `
-- run priority (careers tier A before B): claim takes due rows by priority DESC, run_at. The door's
-- ?priority= sets it (-10..10); retries and releases keep the row. invocations_due stays for nextDue
ALTER TABLE rt.invocations ADD COLUMN priority smallint NOT NULL DEFAULT 0;
CREATE INDEX invocations_due_priority ON rt.invocations (priority DESC, run_at)
  WHERE status IN ('pending', 'suspended');
`;

const MIGRATIONS: readonly string[] = [
  V1,
  V2,
  V3,
  V4,
  V5,
  V6,
  V7,
  V8,
  V9,
  V10,
  V11,
  V12,
  V13,
  V14,
  V15,
  V16,
  V17,
  V18,
];

/** Bring schema `rt` up to date. One advisory lock, so parallel starts take turns. */
export async function migrate(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('rt.migrate'))`;
    await tx.unsafe(`CREATE SCHEMA IF NOT EXISTS rt;
      CREATE TABLE IF NOT EXISTS rt.migrations (version int PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`);
    const [row] = await tx<{ v: number | null }[]>`SELECT max(version) AS v FROM rt.migrations`;
    for (let v = (row?.v ?? 0) + 1; v <= MIGRATIONS.length; v++) {
      await tx.unsafe(MIGRATIONS[v - 1] as string);
      await tx`INSERT INTO rt.migrations (version) VALUES (${v})`;
    }
  });
}

/** Postgres error code `rt.fence` raises. */
export const FENCED = "RT001";
