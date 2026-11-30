// rt migrations 15-16 (wren designs/2026-11-30-shared-job-runtime.md, phase 1): public.job_pauses
// moves to rt.pauses with its rows, ids and sequence; a view keeps the old name for one deploy.
import { startTestPostgres } from "@wren/db/testing";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { migrate } from "../../src/pg/index.js";

const stops: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const s of stops) await s();
});
async function db() {
  const pg = await startTestPostgres();
  const sql = postgres(pg.url, { max: 2, onnotice: () => {} });
  stops.push(async () => {
    await sql.end({ timeout: 5 });
    await pg.stop();
  });
  return sql;
}

// pauseJob's upsert (packages/core/src/job-pauses.ts), on either table
const upsert = (sql: postgres.Sql, table: string, job: string, why: string) => sql`
  insert into ${sql(table)} (job, why, held_by, until) values (${job}, ${why}, 'cli', 'infinity')
  on conflict (job) where released_at is null do update set why = excluded.why
  returning id`;
const oldPause = (sql: postgres.Sql, job: string, why: string) =>
  upsert(sql, "job_pauses", job, why);
const newPause = (sql: postgres.Sql, job: string, why: string) =>
  upsert(sql, "rt.pauses", job, why);

describe("rt migration 15", () => {
  it("moves public.job_pauses with its rows, ids, sequence and open-job index", async () => {
    const sql = await db();
    await sql`insert into job_pauses (job, why, held_by, until, released_at, released_by)
      values ('AuditLogSeal/all', 'drill', 'cli', now() + interval '30 minutes', now(), 'cli')`;
    await oldPause(sql, "creator-refresh", "held");
    await oldPause(sql, "desk:linkedin", "all LinkedIn");
    const before = await sql`select * from job_pauses order by id`;

    await migrate(sql);

    // the previous build reads the hand-over view
    const [kind] = await sql<{ v: string }[]>`
      SELECT relkind::text v FROM pg_class WHERE oid = 'public.job_pauses'::regclass`;
    expect(kind?.v).toBe("v");
    expect(await sql`select * from rt.pauses order by id`).toEqual(before);
    expect(await sql`select * from job_pauses order by id`).toEqual(before);

    // the sequence goes on; one open row per job
    const [again] = await newPause(sql, "desk:linkedin", "still off");
    expect(again?.id).toBe(3);
    const [next] = await newPause(sql, "capture", "drill");
    expect(next?.id).toBe(5); // the upsert above took 4 (nextval runs before the conflict)
    await sql`update rt.pauses set released_at = now(), released_by = 'cli'
      where job = 'capture' and released_at is null`;
    const open = await sql<{ job: string; why: string }[]>`
      select job, why from rt.pauses where released_at is null order by id`;
    expect(open).toEqual([
      { job: "creator-refresh", why: "held" },
      { job: "desk:linkedin", why: "still off" },
    ]);
    await expect(
      sql`insert into rt.pauses (job, why, held_by, until) values ('creator-refresh', 'x', 'cli', 'infinity')`,
    ).rejects.toThrow(/uq_pauses_open_job/);

    await migrate(sql); // a second start changes nothing
    expect(await sql`select count(*)::int n from rt.pauses`).toEqual([{ n: 4 }]);
  });

  it("makes rt.pauses on a database without job_pauses", async () => {
    const sql = await db();
    await sql`DROP TABLE public.job_pauses`;
    await migrate(sql);
    const [r] = await sql<{ id: number }[]>`
      insert into rt.pauses (job, why, held_by, until) values ('NsJob', 'x', 'cli', 'infinity') returning id`;
    expect(r?.id).toBe(1);
    expect(await sql`SELECT to_regclass('public.job_pauses') r`).toEqual([{ r: null }]);
  });
});
