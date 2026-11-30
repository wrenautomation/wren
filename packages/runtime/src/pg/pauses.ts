/**
 * A person's pause on a job (`rt.pauses`, `jobs pause`): one open row per job name. The one copy of
 * the pause SQL. Who reads a name:
 * - a namespace (`careers`) or one of its services: the claim holds its rows (`Lane.pauses`)
 * - anything else: the namespace's own code (wren: a loop per pass, a desk call at the door's
 *   claim, a schedule at its tick)
 */
import type postgres from "postgres";

type Sql = postgres.Sql;

export interface PauseRow {
  id: number;
  job: string;
  why: string;
  held_by: string;
  held_at: string;
  /** `infinity` until resumed. */
  until: string;
}

/** The open-pause test on an `rt.pauses` row, unqualified, for a subquery. */
export const pauseOpen = (sql: Sql | postgres.TransactionSql) =>
  sql`released_at IS NULL AND until > now()`;

/** The open pause on any of these names (the longest one first); null = run. */
export async function pauseOn(
  sql: Sql,
  jobs: readonly string[],
): Promise<{ job: string; why: string; by: string; until: string } | null> {
  if (!jobs.length) return null;
  const [r] = await sql<{ job: string; why: string; by: string; until: string }[]>`
    SELECT job, why, held_by AS by, until::text FROM rt.pauses
    WHERE ${pauseOpen(sql)} AND job IN ${sql(jobs as string[])}
    ORDER BY until DESC LIMIT 1`;
  return r ?? null;
}

/** Open a pause, or replace the open one's why and end. */
export async function pause(
  sql: Sql,
  p: { job: string; why: string; by: string; forMs?: number | undefined },
): Promise<PauseRow> {
  const until = p.forMs
    ? sql`now() + make_interval(secs => ${Math.round(p.forMs / 1000)})`
    : sql`'infinity'::timestamptz`;
  const [row] = await sql<PauseRow[]>`
    INSERT INTO rt.pauses (job, why, held_by, until) VALUES (${p.job}, ${p.why}, ${p.by}, ${until})
    ON CONFLICT (job) WHERE released_at IS NULL DO UPDATE SET
      why = excluded.why, held_by = excluded.held_by, until = excluded.until
    RETURNING id, job, why, held_by, held_at::text, until::text`;
  return row as PauseRow;
}

/** End the open pause on a job; [] when none was open. */
export async function resume(sql: Sql, job: string, by: string): Promise<PauseRow[]> {
  return sql<PauseRow[]>`
    UPDATE rt.pauses SET released_at = now(), released_by = ${by}
    WHERE job = ${job} AND released_at IS NULL
    RETURNING id, job, why, held_by, held_at::text, until::text`;
}

/** Every open pause still in force. */
export async function openPauses(sql: Sql): Promise<PauseRow[]> {
  return sql<PauseRow[]>`
    SELECT id, job, why, held_by, held_at::text, until::text FROM rt.pauses
    WHERE ${pauseOpen(sql)} ORDER BY held_at`;
}

/** `2h`, `30m`, `1d` → ms. */
export function durationMs(text: string): number {
  const m = /^(\d+)\s*(m|h|d)$/.exec(text.trim());
  if (!m) throw new Error(`--for takes 30m, 2h or 1d, not "${text}"`);
  return Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "m" | "h" | "d"];
}
