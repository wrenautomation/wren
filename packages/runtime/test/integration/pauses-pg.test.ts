// rt migration 15 (wren designs/2026-11-30-shared-job-runtime.md, phase 1): public.job_pauses
// moves to rt.pauses with its rows; the previous build's SQL still works through the view.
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

// the old build's queries (packages/core/src/job-pauses.ts, apps/worker/src/rt.ts before V15)
const oldPause = (sql: postgres.Sql, job: string, why: string) => sql`
  insert into job_pauses (job, why, held_by, until) values (${job}, ${why}, 'cli', 'infinity')
  on conflict (job) where released_at is null do update set why = excluded.why
  returning id`;
const oldOpen = (sql: postgres.Sql) => sql<{ job: string }[]>`
  SELECT job FROM public.job_pauses WHERE released_at IS NULL AND until > now() ORDER BY id`;

describe("rt migration 15", () => {
  it("moves public.job_pauses with its rows, ids and sequence; the view serves old SQL", async () => {
    const sql = await db();
    await sql`insert into job_pauses (job, why, held_by, until, released_at, released_by)
      values ('AuditLogSeal/all', 'drill', 'cli', now() + interval '30 minutes', now(), 'cli')`;
    await oldPause(sql, "creator-refresh", "held");
    await oldPause(sql, "desk:linkedin", "all LinkedIn");
    const before = await sql`select * from job_pauses order by id`;

    await migrate(sql);

    const [kind] = await sql<{ t: string; v: string }[]>`
      SELECT (SELECT relkind::text FROM pg_class WHERE oid = 'rt.pauses'::regclass) t,
             (SELECT relkind::text FROM pg_class WHERE oid = 'public.job_pauses'::regclass) v`;
    expect(kind).toEqual({ t: "r", v: "v" });
    expect(await sql`select * from rt.pauses order by id`).toEqual(before);
    expect((await oldOpen(sql)).map((r) => r.job)).toEqual(["creator-refresh", "desk:linkedin"]);

    // writes through the view land in rt.pauses; the sequence goes on; one open row per job
    const [again] = await oldPause(sql, "desk:linkedin", "still off");
    expect(again?.id).toBe(3);
    const [next] = await oldPause(sql, "capture", "drill");
    expect(next?.id).toBe(5); // the upsert above took 4 (nextval runs before the conflict)
    await sql`update job_pauses set released_at = now(), released_by = 'cli'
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

  it("makes rt.pauses on a database without job_pauses, and no view", async () => {
    const sql = await db();
    await sql`DROP TABLE public.job_pauses`;
    await migrate(sql);
    const [r] = await sql<{ id: number }[]>`
      insert into rt.pauses (job, why, held_by, until) values ('NsJob', 'x', 'cli', 'infinity') returning id`;
    expect(r?.id).toBe(1);
    expect(await sql`SELECT to_regclass('public.job_pauses') r`).toEqual([{ r: null }]);
  });
});
