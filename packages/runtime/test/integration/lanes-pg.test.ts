// Lanes (designs/2026-11-09-own-runtime.md, "Phase 3"): which rows a dispatcher takes, and the
// build each row pins to on first claim.
import { startTestPostgres } from "@wren/db/testing";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, Registry, runTurn } from "../../src/pg/index.js";
import {
  boxStarted,
  claim,
  type Lane,
  newestBox,
  nextDue,
  release,
  submit,
  UNPIN_MAX,
} from "../../src/pg/store.js";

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
const add = async (service: string, build: string | null = null, handler = "h") => {
  const id = `inv_lane${String(n++).padStart(22, "0")}`;
  await submit(sql, {
    id,
    service,
    handler,
    key: null,
    input: new Uint8Array(),
    headers: {},
    idemKey: null,
    runAt: new Date(0),
  });
  if (build) await sql`UPDATE rt.invocations SET build = ${build} WHERE id = ${id}`;
  return id;
};
const take = (lane: Lane) => claim(sql, 50, 60_000, Date.now(), lane);

describe("lanes", () => {
  it("only / except split services", async () => {
    const a = await add("LaneA");
    const b = await add("LaneB");
    expect((await take({ only: [] })).length).toBe(0);
    expect(await nextDue(sql, { only: [] })).toBeNull();
    expect((await take({ only: ["LaneA"] })).map((c) => c.id)).toEqual([a]);
    expect((await take({ except: ["LaneA", "LaneC", "LaneD"] })).map((c) => c.id)).toEqual([b]);
  });

  it("routes / exceptRoutes split one service by handler", async () => {
    const read = await add("LaneR", null, "list");
    const write = await add("LaneR", null, "save");
    expect((await take({ routes: [] })).length).toBe(0);
    expect(await nextDue(sql, { routes: [] })).toBeNull();
    expect(
      (await take({ only: ["LaneR"], exceptRoutes: ["LaneR/list"] })).map((c) => c.id),
    ).toEqual([write]);
    expect((await take({ routes: ["LaneR/list", "LaneZ/list"] })).map((c) => c.id)).toEqual([read]);
  });

  it("the first claim pins the lane's build; a loose lane takes any build", async () => {
    const fresh = await add("LaneC");
    const old = await add("LaneC", "arn:1");
    const got = await take({ only: ["LaneC"], build: "arn:2" });
    expect(Object.fromEntries(got.map((c) => [c.id, c.build]))).toEqual({
      [fresh]: "arn:2",
      [old]: "arn:1",
    });
  });

  it("strict takes its own build and unpinned rows; fresh: false only its own", async () => {
    const mine = await add("LaneD", "b1");
    const other = await add("LaneD", "b0");
    const open = await add("LaneD");
    const closing = await take({ only: ["LaneD"], build: "b1", strict: true, fresh: false });
    expect(closing.map((c) => c.id)).toEqual([mine]);
    const live = await take({ only: ["LaneD"], build: "b2", strict: true });
    expect(live.map((c) => [c.id, c.build])).toEqual([[open, "b2"]]);
    const [row] = await sql<
      { status: string }[]
    >`SELECT status FROM rt.invocations WHERE id = ${other}`;
    expect(row?.status).toBe("pending");
  });
});

describe("box builds", () => {
  it("the build that started last is the newest; a restart of an older one takes it back", async () => {
    expect(await newestBox(sql)).toBeUndefined();
    await boxStarted(sql, "build-1");
    await new Promise((r) => setTimeout(r, 5));
    await boxStarted(sql, "build-2");
    expect(await newestBox(sql)).toBe("build-2");
    await new Promise((r) => setTimeout(r, 5));
    await boxStarted(sql, "build-1");
    expect(await newestBox(sql)).toBe("build-1");
  });
});

describe("release", () => {
  it("release gives a claim back unrun: pending, no failure, due after the delay; a stale attempt is refused", async () => {
    const id = await add("Throttled");
    const [c] = await take({ only: ["Throttled"] });
    expect(c?.id).toBe(id);
    expect(await release(sql, id, (c?.attempt ?? 0) + 1, 0)).toBe(false);
    expect(await release(sql, id, c?.attempt ?? 0, 60_000)).toBe(true);
    const [row] =
      await sql`SELECT status, failures, lease_until FROM rt.invocations WHERE id = ${id}`;
    expect(row).toMatchObject({ status: "pending", failures: 0, lease_until: null });
    expect((await take({ only: ["Throttled"] })).length).toBe(0);
    expect((await claim(sql, 5, 60_000, Date.now() + 50_000, { only: ["Throttled"] })).length).toBe(
      0,
    );
    // now() has µs, the claim's clock ms: within one ms the row is not due yet
    await sql`UPDATE rt.invocations SET run_at = now() - interval '1 second' WHERE id = ${id}`;
    const [again] = await take({ only: ["Throttled"] });
    expect(again?.attempt).toBe((c?.attempt ?? 0) + 1);
  });
});

describe("a build without the row's handler", () => {
  const none = new Registry([]);
  const row = async (id: string) =>
    (
      await sql<{ status: string; build: string | null; failures: number; error: unknown }[]>`
        SELECT status, build, failures, error FROM rt.invocations WHERE id = ${id}`
    )[0];
  const due = (id: string) =>
    sql`UPDATE rt.invocations SET run_at = now() - interval '1 second' WHERE id = ${id}`;
  const lane = { only: ["LaneGone"], build: "arn:new" };

  it("unpins a row that has not started, so the next claim pins the lane's build", async () => {
    const id = await add("LaneGone", "arn:old");
    const [c] = await take(lane);
    expect(c?.build).toBe("arn:old");
    expect(await runTurn({ sql, registry: none }, c as never)).toBe("unpinned");
    expect(await row(id)).toMatchObject({ status: "pending", build: null, failures: 1 });
    await due(id);
    const [again] = await take(lane);
    expect(again?.build).toBe("arn:new");
  });

  it("fails a row that started, and one unpinned too often", async () => {
    const started = await add("LaneGone", "arn:old");
    await sql`INSERT INTO rt.journal (invocation_id, seq, kind, name) VALUES (${started}, 1, 'run', 'x')`;
    const often = await add("LaneGone", "arn:old");
    await sql`UPDATE rt.invocations SET failures = ${UNPIN_MAX} WHERE id = ${often}`;
    const hit: string[] = [];
    for (const c of await take(lane)) {
      if (c.id !== started && c.id !== often) continue;
      hit.push(c.id);
      expect(await runTurn({ sql, registry: none }, c)).toBe("failed");
      expect((await row(c.id))?.build).toBe("arn:old");
    }
    expect(hit.sort()).toEqual([started, often].sort());
  });
});
