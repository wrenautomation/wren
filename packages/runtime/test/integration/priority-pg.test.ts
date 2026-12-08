// Run priority: claim takes due rows by priority DESC, run_at; per key: priority DESC, then FIFO.
import { startTestPostgres } from "@wren/db/testing";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parsePriority } from "../../src/pg/door.js";
import { migrate } from "../../src/pg/index.js";
import { claim, release, submit } from "../../src/pg/store.js";

let sql: postgres.Sql;
let stop = async () => {};
beforeAll(async () => {
  const pg = await startTestPostgres();
  sql = postgres(pg.url, { max: 4, onnotice: () => {} });
  await migrate(sql);
  stop = async () => {
    await sql.end({ timeout: 5 });
    await pg.stop();
  };
}, 60_000);
afterAll(() => stop());

let n = 0;
const add = async (service: string, runAt: Date, priority?: number, key: string | null = null) => {
  const id = `inv_prio${String(n++).padStart(22, "0")}`;
  await submit(sql, {
    id,
    service,
    handler: "h",
    key,
    input: new Uint8Array(),
    headers: {},
    idemKey: null,
    runAt,
    ...(priority === undefined ? {} : { priority }),
  });
  return id;
};
// one claim at a time: RETURNING does not promise the CTE's order
const take = async (service: string, count = 50) => {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const [c] = await claim(sql, 1, 60_000, Date.now(), { only: [service] });
    if (!c) break;
    out.push(c.id);
  }
  return out;
};
const ago = (ms: number) => new Date(Date.now() - ms);

describe("priority", () => {
  it("a due priority-1 row claims before an older priority-0 row", async () => {
    const old = await add("PrioA", ago(60_000));
    const hi = await add("PrioA", ago(1_000), 1);
    expect(await take("PrioA", 1)).toEqual([hi]);
    expect(await take("PrioA", 1)).toEqual([old]);
  });

  it("a not-yet-due priority-1 row does not block a due priority-0 row", async () => {
    const later = await add("PrioB", new Date(Date.now() + 3_600_000), 1);
    const due = await add("PrioB", ago(1_000));
    expect(await take("PrioB")).toEqual([due]);
    expect(await take("PrioB")).toEqual([]);
    await sql`UPDATE rt.invocations SET run_at = now() WHERE id = ${later}`;
    expect(await take("PrioB")).toEqual([later]);
  });

  it("equal priority keeps run_at order; negative goes last", async () => {
    const low = await add("PrioC", ago(90_000), -1);
    const b = await add("PrioC", ago(2_000));
    const a = await add("PrioC", ago(5_000));
    expect(await take("PrioC")).toEqual([a, b, low]);
  });

  it("per key: higher priority first, then FIFO; one holder per key", async () => {
    const first = await add("PrioD", ago(9_000), 0, "k");
    const second = await add("PrioD", ago(8_000), 1, "k");
    const third = await add("PrioD", ago(7_500), 0, "k");
    const other = await add("PrioD", ago(7_000), 0, "j");
    expect(await take("PrioD")).toEqual([second, other]);
    await sql`UPDATE rt.invocations SET status = 'done', holds = false WHERE id = ${second}`;
    expect(await take("PrioD")).toEqual([first]);
    await sql`UPDATE rt.invocations SET status = 'done', holds = false WHERE id = ${first}`;
    expect(await take("PrioD")).toEqual([third]);
  });

  it("a release keeps the row's priority", async () => {
    const hi = await add("PrioE", ago(1_000), 5);
    const [c] = await claim(sql, 1, 60_000, Date.now(), { only: ["PrioE"] });
    expect(c?.id).toBe(hi);
    await release(sql, hi, c?.attempt ?? 0, 0);
    const [r] = await sql<
      { priority: number }[]
    >`SELECT priority FROM rt.invocations WHERE id = ${hi}`;
    expect(r?.priority).toBe(5);
  });
});

describe("parsePriority", () => {
  it("clamps to -10..10; absent is 0; junk is null", () => {
    expect(parsePriority(null)).toBe(0);
    expect(parsePriority("1")).toBe(1);
    expect(parsePriority("-3")).toBe(-3);
    expect(parsePriority("99")).toBe(10);
    expect(parsePriority("-99")).toBe(-10);
    expect(parsePriority("high")).toBeNull();
    expect(parsePriority("1.5")).toBeNull();
  });
});
