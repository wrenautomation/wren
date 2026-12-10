// Subject dead letters (wren designs/2026-12-01-subject-dead-letters.md): the same unknown failure
// `deadAfter` times on one subject kills the run and holds the subject; a glitch, a known end or
// a new fingerprint never adds up; no `deadAfter` = no strikes.
import { startTestPostgres } from "@wren/db/testing";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as sdk from "../../src/index.js";
import { closeDead, migrate, park, serveDoor, startPgTestEnvironment } from "../../src/pg/index.js";

let sql: postgres.Sql;
let base = "";
const stops: (() => Promise<void>)[] = [];
beforeAll(async () => {
  const pg = await startTestPostgres();
  sql = postgres(pg.url, { max: 6, onnotice: () => {} });
  await migrate(sql);
  const door = await serveDoor({ sql, pull: { pulled: ["Jobs"], leaseMs: 5_000 } });
  base = door.url;
  stops.push(async () => {
    await door.close();
    await sql.end({ timeout: 5 });
    await pg.stop();
  });
  const reg = await rt("register", { services: [{ name: "Jobs", handlers: [{ name: "run" }] }] });
  expect(reg.status).toBe(200);
}, 60_000);
afterAll(async () => {
  for (const s of stops) await s();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
async function rt(op: string, body: unknown) {
  const r = await post(`/rt/${op}`, body);
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
}
type Call = { id: string; attempt: number; input: string };
const send = async (
  subject: string | null,
  input: unknown = { job: "apply" },
  header = "wren-subject",
) => {
  const r = await post("/Jobs/run/send", input, subject ? { [header]: subject } : {});
  expect(r.status).toBe(202);
  return ((await r.json()) as { invocationId: string }).invocationId;
};
const take = async (waitMs = 1_500) =>
  (await rt("claim", { services: ["Jobs"], waitMs, max: 16 })).body.calls as Call[];
const fail = (c: Call, extra: Record<string, unknown>) =>
  rt("finish", { id: c.id, attempt: c.attempt, error: { message: "boom" }, ...extra });
const row = async (id: string) =>
  (
    await sql<{ status: string; error: { message: string } | null; failures: number }[]>`
      SELECT status, error, failures FROM rt.invocations WHERE id = ${id}`
  )[0];
const strikes = (subject: string) =>
  sql`SELECT fingerprint, streak, total FROM rt.strikes WHERE service = 'Jobs' AND subject = ${subject}`;
const openDead = (subject: string) =>
  sql`SELECT fingerprint, why, by, invocation_id FROM rt.dead_subjects
    WHERE service = 'Jobs' AND subject = ${subject} AND closed_at IS NULL`;
const policy = { maxAttempts: 9, deadAfter: 2 };

describe("subject dead letters", () => {
  it("a send keeps its subject (either header name); none without the header", async () => {
    const a = await send("posting-a");
    const b = await send(null);
    const j = await send("posting-j", undefined, "job-subject");
    expect(
      await sql`SELECT id, subject FROM rt.invocations WHERE id IN (${a}, ${b}, ${j}) ORDER BY id`,
    ).toEqual(
      [
        { id: a, subject: "posting-a" },
        { id: b, subject: null },
        { id: j, subject: "posting-j" },
      ].sort((x, y) => x.id.localeCompare(y.id)),
    );
    for (const c of await take()) await rt("finish", { id: c.id, attempt: c.attempt, value: "" });
  });

  it("no deadAfter: no strikes, the retry as before", async () => {
    const id = await send("posting-b");
    const [c] = await take();
    await fail(c as Call, { retry: { maxAttempts: 9 }, fingerprint: "x" });
    expect(await row(id)).toMatchObject({ status: "pending", failures: 1 });
    expect(await strikes("posting-b")).toEqual([]);
    await sql`UPDATE rt.invocations SET status = 'done' WHERE id = ${id}`;
  });

  it("the same unknown failure deadAfter times: killed, dead row, the next send held", async () => {
    const id = await send("posting-c");
    let [c] = await take();
    await fail(c as Call, { retry: policy, retryAfterMs: 0, fingerprint: "selector gone" });
    expect(await row(id)).toMatchObject({ status: "pending", failures: 1 });
    expect(await strikes("posting-c")).toEqual([
      { fingerprint: "selector gone", streak: 1, total: 1 },
    ]);
    [c] = await take();
    await fail(c as Call, { retry: policy, fingerprint: "selector gone" });
    expect(await row(id)).toMatchObject({
      status: "killed",
      error: { message: "dead: selector gone" },
    });
    expect(await openDead("posting-c")).toEqual([
      { fingerprint: "selector gone", why: "boom", by: "runtime", invocation_id: id },
    ]);

    const again = await send("posting-c");
    expect(await take(500)).toEqual([]);
    expect(await row(again)).toMatchObject({ status: "done", error: { message: "dead subject" } });

    const listed = await fetch(`${base}/rt/dead?service=Jo`).then((r) => r.json());
    expect((listed as { dead: { subject: string }[] }).dead.map((d) => d.subject)).toContain(
      "posting-c",
    );
    const none = await fetch(`${base}/rt/dead?service=Other`).then((r) => r.json());
    expect(none).toEqual({ dead: [] });
  });

  it("a retry closes the row, clears strikes and sends the last input again, once", async () => {
    const [d] = await sql<{ id: string }[]>`
      SELECT id::text FROM rt.dead_subjects WHERE subject = 'posting-c' AND closed_at IS NULL`;
    const r = await closeDead(sql, {
      id: d?.id as string,
      by: "test",
      release: true,
      resend: { idem: "retry:1" },
    });
    expect(r.sent).toMatch(/^inv_/);
    expect(await strikes("posting-c")).toEqual([]);
    expect(await openDead("posting-c")).toEqual([]);
    const [c] = await take();
    expect(c?.id).toBe(r.sent);
    expect(JSON.parse(Buffer.from((c as Call).input, "base64").toString())).toEqual({
      job: "apply",
    });
    await rt("finish", { id: c?.id, attempt: c?.attempt, value: "" });
    await expect(
      closeDead(sql, { id: d?.id as string, by: "test", release: true }),
    ).rejects.toThrow(/no open dead row/);
  });

  it("a glitch never strikes; a new fingerprint restarts the streak; ok clears it", async () => {
    const id = await send("posting-d");
    const step = async (extra: Record<string, unknown>) => {
      const [c] = await take();
      await fail(c as Call, { retry: policy, retryAfterMs: 0, ...extra });
    };
    await step({ fingerprint: "a" });
    await step({ class: "glitch", fingerprint: "a" });
    await step({ fingerprint: "b" });
    expect(await strikes("posting-d")).toEqual([{ fingerprint: "b", streak: 1, total: 2 }]);
    // no fingerprint sent: the message, normalized
    await step({});
    expect(await strikes("posting-d")).toEqual([{ fingerprint: "boom", streak: 1, total: 3 }]);
    expect(await row(id)).toMatchObject({ status: "pending", failures: 3 }); // a glitch uses no try
    const [c] = await take();
    await rt("finish", { id: c?.id, attempt: c?.attempt, value: "" });
    expect(await strikes("posting-d")).toEqual([]);
  });

  it("a glitch retries for 3 h without using up maxAttempts; past the window, the normal rule", async () => {
    const id = await send("posting-j");
    const glitch = async () => {
      const [c] = await take();
      await fail(c as Call, {
        retry: { maxAttempts: 1, deadAfter: 1 },
        retryAfterMs: 0,
        class: "glitch",
      });
    };
    for (let i = 0; i < 3; i++) await glitch();
    const lf = async () =>
      (
        await sql<
          { l: Record<string, unknown> }[]
        >`SELECT last_failure AS l FROM rt.invocations WHERE id = ${id}`
      )[0]?.l;
    expect(await row(id)).toMatchObject({ status: "pending", failures: 0 });
    expect(await lf()).toMatchObject({ message: "boom", glitches: 3 });
    expect(await strikes("posting-j")).toEqual([]);
    // the streak began 4 h ago: this glitch takes the normal rule (maxAttempts 1 → dead)
    await sql`UPDATE rt.invocations SET last_failure = jsonb_set(last_failure, '{glitchSince}',
      to_jsonb(${new Date(Date.now() - 4 * 3_600_000).toISOString()}::text)) WHERE id = ${id}`;
    await glitch();
    expect(await row(id)).toMatchObject({ status: "killed", error: { message: "dead: boom" } });
  });

  it("deadTotal backstops fingerprints that never repeat", async () => {
    const id = await send("posting-e");
    for (const fp of ["a", "b", "c"]) {
      const [c] = await take();
      await fail(c as Call, {
        retry: { maxAttempts: 9, deadAfter: 3, deadTotal: 3 },
        retryAfterMs: 0,
        fingerprint: fp,
      });
    }
    expect(await row(id)).toMatchObject({ status: "killed", error: { message: "dead: c" } });
    expect(await openDead("posting-e")).toHaveLength(1);
  });

  it("maxAttempts used up with a subject: dead, never paused; a known end never strikes", async () => {
    const id = await send("posting-f");
    for (const fp of ["a", "b"]) {
      const [c] = await take();
      await fail(c as Call, {
        retry: { maxAttempts: 2, deadAfter: 5 },
        retryAfterMs: 0,
        fingerprint: fp,
      });
    }
    expect(await row(id)).toMatchObject({ status: "killed", error: { message: "dead: b" } });
    expect(await openDead("posting-f")).toHaveLength(1);

    const k = await send("posting-g");
    const [c] = await take();
    await fail(c as Call, { retry: policy, class: "known" });
    expect(await row(k)).toMatchObject({ status: "done", error: { message: "boom" } });
    expect(await strikes("posting-g")).toEqual([]);
  });

  it("a bad finish body is refused", async () => {
    const id = await send("posting-h");
    const [c] = await take();
    expect((await fail(c as Call, { class: "odd" })).status).toBe(400);
    expect((await fail(c as Call, { retry: { deadAfter: 0 } })).status).toBe(400);
    expect((await fail(c as Call, { retryAfterMs: -1 })).status).toBe(400);
    await rt("finish", { id: c?.id, attempt: c?.attempt, value: "" });
    expect(await row(id)).toMatchObject({ status: "done" });
  });

  it("POST /rt/dead parks a subject by hand", async () => {
    expect((await post("/rt/dead", { service: "Jobs", subject: "posting-i" })).status).toBe(400);
    const r = await post("/rt/dead", { service: "Jobs", subject: "posting-i", why: "broken form" });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ subject: "posting-i", by: "door", closed_at: null });
    const id = await send("posting-i");
    expect(await take(500)).toEqual([]);
    expect(await row(id)).toMatchObject({ status: "done", error: { message: "dead subject" } });
    // parked twice: the open row stands
    const again = await park(sql, { service: "Jobs", subject: "posting-i", why: "x", by: "me" });
    expect(again.by).toBe("door");
  });
});

describe("in-process handlers", () => {
  let door = "";
  let tries = 0;
  const flaky = sdk.service({
    name: "Flaky",
    handlers: {
      run: async (_ctx: sdk.Context) => {
        tries++;
        throw new Error(`row ${tries} failed at https://x.example/${tries}`);
      },
    },
    options: {
      retryPolicy: { maxAttempts: 9, deadAfter: 2, initialInterval: 10 } as never,
    },
  });
  beforeAll(async () => {
    const pg = await startTestPostgres();
    const env = await startPgTestEnvironment({ url: pg.url, services: [flaky] });
    door = env.baseUrl();
    stops.push(async () => {
      await env.stop();
      await pg.stop();
    });
  }, 60_000);
  const call = (subject: string) =>
    fetch(`${door}/Flaky/run`, {
      method: "POST",
      headers: { "content-type": "application/json", "wren-subject": subject },
      body: "{}",
    });

  it("strikes by the normalized message; the dead subject's next call ends unrun", async () => {
    const r = await call("s1");
    expect(r.status).toBe(500);
    expect(((await r.json()) as { message: string }).message).toBe("dead: row <n> failed at <url>");
    expect(tries).toBe(2);
    const held = await call("s1");
    expect(((await held.json()) as { message: string }).message).toBe("dead subject");
    expect(tries).toBe(2);
  });
});
