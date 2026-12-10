/**
 * Subject dead letters (wren designs/2026-12-01-subject-dead-letters.md): the same unknown failure
 * `deadAfter` times in a row on one (service, subject) kills the run and holds the subject dead
 * until someone closes it. `rt.strikes` counts; `rt.dead_subjects` holds. The door, the
 * `DeadLetterFile` loop and `wren dlq` all act through here.
 */

import type { RetryPolicy } from "@william_jin/durable";
import { newInvocationId } from "@william_jin/durable";
import type postgres from "postgres";
import { submit } from "./store.js";

type Sql = postgres.Sql | postgres.TransactionSql;

const FINGERPRINT_MAX = 200;

/** The error a dead subject's run ends with at claim. */
export const DEAD_SUBJECT = "dead subject";

/**
 * An error message as a strike key (Sentry-style grouping): URLs → `<url>`, UUIDs and hex runs
 * of 8+ → `<id>`, numbers → `<n>`, whitespace collapsed, lowercased, first 200 chars.
 */
export function fingerprintOf(message: string): string {
  return message
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi, "<url>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
    .replace(/\b[0-9a-f]{8,}\b/gi, "<id>")
    .replace(/\d+(?:\.\d+)?/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .slice(0, FINGERPRINT_MAX);
}

/** A host's own `wren:fingerprint` text: trimmed and cut, not normalized. */
export const ownFingerprint = (s: string) =>
  s.replace(/\s+/g, " ").trim().slice(0, FINGERPRINT_MAX);

/** The policy's dead rule, or null: absent or not a whole number ≥ 1 = no strikes. */
export function deadRule(p: RetryPolicy | undefined): { after: number; total: number } | null {
  const after = p?.deadAfter;
  if (typeof after !== "number" || !Number.isInteger(after) || after < 1) return null;
  const t = p?.deadTotal;
  const total = typeof t === "number" && Number.isInteger(t) && t >= 1 ? t : 3 * after;
  return { after, total };
}

/** One unknown failure: same fingerprint → streak + 1, else streak 1; total + 1 either way. */
export async function strike(
  tx: Sql,
  s: { service: string; subject: string; fingerprint: string; error: string },
): Promise<{ streak: number; total: number }> {
  const [r] = await tx<{ streak: number; total: number }[]>`
    INSERT INTO rt.strikes (service, subject, fingerprint, streak, total, last_error)
    VALUES (${s.service}, ${s.subject}, ${s.fingerprint}, 1, 1, ${s.error})
    ON CONFLICT (service, subject) DO UPDATE SET
      streak = CASE WHEN rt.strikes.fingerprint = excluded.fingerprint THEN rt.strikes.streak + 1 ELSE 1 END,
      first_at = CASE WHEN rt.strikes.fingerprint = excluded.fingerprint THEN rt.strikes.first_at ELSE now() END,
      fingerprint = excluded.fingerprint, total = rt.strikes.total + 1,
      last_error = excluded.last_error, last_at = now()
    RETURNING streak, total`;
  return r as { streak: number; total: number };
}

export interface DeadRow {
  id: string;
  service: string;
  subject: string;
  fingerprint: string;
  why: string;
  by: string;
  invocation_id: string | null;
  at: string;
  closed_at: string | null;
  closed_by: string | null;
  /** The dead run's handler (`listDead`, `deadRow`); null when parked by hand. */
  handler?: string | null;
}

const COLS = (sql: Sql) =>
  sql`id::text, service, subject, fingerprint, why, by, invocation_id, rt_admin.iso(at) AS at,
    rt_admin.iso(closed_at) AS closed_at, closed_by`;
/** COLS and the dead run's handler. */
const READ = (sql: Sql) =>
  sql`${COLS(sql)}, (SELECT i.handler FROM rt.invocations i WHERE i.id = d.invocation_id) AS handler`;

/** Open a dead row; the open one already there stands. */
export async function openDead(
  tx: Sql,
  d: {
    service: string;
    subject: string;
    fingerprint: string;
    why: string;
    by: string;
    invocationId: string | null;
  },
): Promise<DeadRow> {
  const [row] = await tx<DeadRow[]>`
    INSERT INTO rt.dead_subjects (service, subject, fingerprint, why, by, invocation_id)
    VALUES (${d.service}, ${d.subject}, ${d.fingerprint}, ${d.why}, ${d.by}, ${d.invocationId})
    ON CONFLICT (service, subject) WHERE closed_at IS NULL DO NOTHING
    RETURNING ${COLS(tx)}`;
  if (row) return row;
  const [had] = await tx<DeadRow[]>`
    SELECT ${COLS(tx)} FROM rt.dead_subjects
    WHERE service = ${d.service} AND subject = ${d.subject} AND closed_at IS NULL`;
  if (!had) throw new Error(`rt: dead row for ${d.service} ${d.subject} lost`);
  return had;
}

/** Park by hand: `why` is the fingerprint too. */
export const park = (
  sql: Sql,
  p: { service: string; subject: string; why: string; by: string },
): Promise<DeadRow> =>
  openDead(sql, {
    ...p,
    fingerprint: ownFingerprint(`parked: ${p.why}`),
    invocationId: null,
  });

/** Open dead rows; `services`: only these (a grant's). */
export async function listDead(
  sql: Sql,
  o: { prefix?: string; services?: readonly string[] } = {},
): Promise<DeadRow[]> {
  if (o.services?.length === 0) return [];
  return sql<DeadRow[]>`
    SELECT ${READ(sql)} FROM rt.dead_subjects d
    WHERE closed_at IS NULL
      ${o.prefix ? sql`AND starts_with(service, ${o.prefix})` : sql``}
      ${o.services ? sql`AND service IN ${sql(o.services as string[])}` : sql``}
    ORDER BY at, id`;
}

export async function deadRow(sql: Sql, id: string | number): Promise<DeadRow | undefined> {
  const [r] = await sql<DeadRow[]>`
    SELECT ${READ(sql)} FROM rt.dead_subjects d WHERE id = ${String(id)}::bigint`;
  return r;
}

/** `deadRow` and the dead run's `last_failure` (null when parked by hand). */
export async function deadDetail(
  sql: Sql,
  id: string | number,
): Promise<(DeadRow & { last_failure: unknown }) | undefined> {
  const [r] = await sql<(DeadRow & { last_failure: unknown })[]>`
    SELECT ${READ(sql)},
      (SELECT i.last_failure FROM rt.invocations i WHERE i.id = d.invocation_id) AS last_failure
    FROM rt.dead_subjects d WHERE id = ${String(id)}::bigint`;
  return r;
}

/** The error `closeDead` throws on a row already closed. */
export const NOT_OPEN = /^rt: no open dead row/;

/**
 * Close an open dead row: the hold lifts. `release`: its strikes go too (a retry); else they stay
 * and the next same failure dies at once (a drop). `resend`: the last run's input again, new id,
 * this idempotency key; in the same transaction, so the hold never ends the new run.
 */
export async function closeDead(
  sql: postgres.Sql,
  c: { id: string | number; by: string; release: boolean; resend?: { idem: string } },
): Promise<{ row: DeadRow; sent: string | null }> {
  return sql.begin(async (tx) => {
    const [row] = await tx<DeadRow[]>`
      UPDATE rt.dead_subjects SET closed_at = now(), closed_by = ${c.by}
      WHERE id = ${String(c.id)}::bigint AND closed_at IS NULL
      RETURNING ${COLS(tx)}`;
    if (!row) throw new Error(`rt: no open dead row ${c.id}`);
    if (c.release)
      await tx`DELETE FROM rt.strikes WHERE service = ${row.service} AND subject = ${row.subject}`;
    if (!c.resend || !row.invocation_id) return { row, sent: null };
    const [last] = await tx<
      {
        service: string;
        handler: string;
        key: string | null;
        input: Buffer;
        headers: Record<string, string>;
        subject: string | null;
      }[]
    >`SELECT service, handler, key, input, headers, subject FROM rt.invocations WHERE id = ${row.invocation_id}`;
    if (!last) return { row, sent: null };
    const { id } = await submit(tx, {
      id: newInvocationId(),
      service: last.service,
      handler: last.handler,
      key: last.key,
      input: last.input,
      headers: last.headers,
      idemKey: c.resend.idem,
      runAt: new Date(),
      subject: last.subject ?? row.subject,
    });
    return { row, sent: id };
  });
}
