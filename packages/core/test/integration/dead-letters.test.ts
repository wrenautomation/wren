/** The dead-letter queue: a sweep files the runtime's paused calls, tells once, closes what left. */
import { startTestPostgres, type TestPostgres } from "@wren/db/testing";
import { migrate, putService, submit } from "@wren/runtime/pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminQuery } from "../../src/console.js";
import {
  deadLetterList,
  deadLetterPass,
  endDeadLetter,
  parkSubject,
} from "../../src/dead-letters.js";
import type { Notifier } from "../../src/notify.js";

let pg: TestPostgres;
beforeAll(async () => {
  pg = await startTestPostgres();
});
afterAll(() => pg.stop());

const NOW = new Date("2026-10-11T12:00:00Z");
const paused = (id: string, target = "ContentPublish/comments") => ({
  id,
  target,
  target_service_key: null,
  last_failure: null,
  invoked_by: "service",
  invoked_by_target: "ConsolePortal/call",
  modified_at: "2026-10-08T22:27:01.224Z",
});

/** Restate as the sweep sees it: the paused rows, and one journal failure per call. */
function fakeAdmin(rows: () => Record<string, unknown>[]): AdminQuery {
  return async (q) =>
    q.includes("sys_journal")
      ? [
          {
            entry_json:
              '{"Notification":{"Completion":{"Call":{"completion_id":4,"result":{"Failure":{"code":400,"message":"Too big: expected number to be <=100"}}}}}}',
          },
        ]
      : rows();
}

function fakeNotifier() {
  const said: string[] = [];
  const n: Notifier = {
    name: "test",
    notify: async (title, body) => {
      said.push(`${title}\n${body}`);
      return true;
    },
  };
  return { n, said };
}

describe("deadLetterPass", () => {
  it("files paused calls with the journal's failure, tells once, closes what left", async () => {
    let restate = [paused("inv_a"), paused("inv_b", "ReachDesk/commentThread")];
    const admin = fakeAdmin(() => restate);
    const { n, said } = fakeNotifier();

    const first = await deadLetterPass({ main: pg.db, admin, notifier: n }, NOW);
    expect(first).toMatchObject({ paused: 2, filed: 2, cleared: 0, told: 2 });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("2 dead letters");
    expect(said[0]).toContain("[400] Too big");

    // The same two again: nothing new is said.
    expect(await deadLetterPass({ main: pg.db, admin, notifier: n }, NOW)).toMatchObject({
      filed: 0,
      told: 0,
    });
    expect(said).toHaveLength(1);

    // inv_b was resumed by hand: its letter closes.
    restate = [paused("inv_a")];
    expect((await deadLetterPass({ main: pg.db, admin }, NOW)).cleared).toBe(1);
    const open = await deadLetterList(pg.db);
    expect(open.map((l) => l.invocationId)).toEqual(["inv_a"]);
    expect(open[0]?.error).toBe("[400] Too big: expected number to be <=100");
  });

  it("retry resumes through the admin API; a letter paused again opens again", async () => {
    const restate = [paused("inv_c")];
    const admin = fakeAdmin(() => restate);
    await deadLetterPass({ main: pg.db, admin }, NOW);
    const row = (await deadLetterList(pg.db)).find((l) => l.invocationId === "inv_c");
    if (!row) throw new Error("not filed");

    const patched: string[] = [];
    const patch = async (path: string) => {
      patched.push(path);
    };
    const ended = await endDeadLetter({ main: pg.db, patch }, row.id, "retry", "ada", NOW);
    expect(ended).toMatchObject({ end: "retried", endedBy: "ada" });
    expect(patched).toEqual(["/invocations/inv_c/resume?deployment=latest"]);
    await expect(endDeadLetter({ main: pg.db, patch }, row.id, "kill", "ada")).rejects.toThrow(
      /already ended/,
    );

    // Still paused at the next sweep: the retry failed the same way, the letter is back.
    const { n, said } = fakeNotifier();
    expect((await deadLetterPass({ main: pg.db, admin, notifier: n }, NOW)).filed).toBe(1);
    const back = (await deadLetterList(pg.db)).find((l) => l.invocationId === "inv_c");
    expect(back).toMatchObject({ id: row.id, end: null });
    expect(said.join()).toContain(`#${row.id}`);
  });

  it("drop closes the row and leaves Restate alone; kill needs the admin API", async () => {
    const admin = fakeAdmin(() => [paused("inv_d"), paused("inv_e")]);
    await deadLetterPass({ main: pg.db, admin }, NOW);
    const of = async (inv: string) => {
      const row = (await deadLetterList(pg.db)).find((l) => l.invocationId === inv);
      if (!row) throw new Error(`${inv} not filed`);
      return row.id;
    };
    expect((await endDeadLetter({ main: pg.db }, await of("inv_d"), "drop", "ada")).end).toBe(
      "dropped",
    );
    await expect(endDeadLetter({ main: pg.db }, await of("inv_e"), "kill", "ada")).rejects.toThrow(
      /needs the runtime admin/,
    );
  });
});

describe("subject letters", () => {
  const none = fakeAdmin(() => []);
  const sql = () => pg.db.$client;
  beforeAll(async () => {
    await migrate(sql());
    // a run the runtime killed as dead, its subject held
    await submit(sql(), {
      id: "inv_s1",
      service: "Jobs",
      handler: "run",
      key: null,
      input: Buffer.from('{"job":"apply"}'),
      headers: { "wren-subject": "posting-1" },
      idemKey: null,
      runAt: NOW,
      subject: "posting-1",
    });
    await sql()`UPDATE rt.invocations SET status = 'killed' WHERE id = 'inv_s1'`;
    await sql()`INSERT INTO rt.strikes (service, subject, fingerprint, streak, total)
      VALUES ('Jobs', 'posting-1', 'selector gone', 3, 3)`;
    await sql()`INSERT INTO rt.dead_subjects (service, subject, fingerprint, why, by, invocation_id)
      VALUES ('Jobs', 'posting-1', 'selector gone', 'exit 1: boom', 'runtime', 'inv_s1')`;
  });
  const letterOf = async (subject: string) => {
    const row = (await deadLetterList(pg.db)).find((l) => l.subject === subject);
    if (!row) throw new Error(`${subject} not filed`);
    return row;
  };

  it("a sweep files an open dead row once, as a subject letter, and tells", async () => {
    const { n, said } = fakeNotifier();
    const first = await deadLetterPass({ main: pg.db, admin: none, notifier: n }, NOW);
    expect(first.dead).toEqual({ open: 1, filed: 1, cleared: 0 });
    expect(await letterOf("posting-1")).toMatchObject({
      kind: "subject",
      target: "Jobs/run",
      key: "posting-1",
      service: "Jobs",
      fingerprint: "selector gone",
      error: "exit 1: boom",
      invokedBy: "runtime",
      end: null,
    });
    expect(said.join()).toContain("1 dead subject");
    // the paused-call sweep leaves it open
    const again = await deadLetterPass({ main: pg.db, admin: none }, NOW);
    expect(again.dead).toEqual({ open: 1, filed: 0, cleared: 0 });
    expect((await letterOf("posting-1")).end).toBeNull();
  });

  it("kill is refused; retry lifts the hold, clears strikes and sends the last input once", async () => {
    const l = await letterOf("posting-1");
    await expect(endDeadLetter({ main: pg.db }, l.id, "kill", "ada")).rejects.toThrow(
      /subject letter/,
    );
    const ended = await endDeadLetter({ main: pg.db }, l.id, "retry", "ada", NOW);
    expect(ended).toMatchObject({ end: "retried", endedBy: "ada" });
    expect(ended.sent).toMatch(/^inv_/);
    const [sent] = await sql()<{ input: Buffer; subject: string; idem_key: string }[]>`
      SELECT input, subject, idem_key FROM rt.invocations WHERE id = ${ended.sent as string}`;
    expect(sent).toMatchObject({ subject: "posting-1", idem_key: `retry:${l.id}` });
    expect(sent?.input.toString()).toBe('{"job":"apply"}');
    expect(await sql()`SELECT 1 FROM rt.strikes WHERE subject = 'posting-1'`).toHaveLength(0);
    expect(await sql()`SELECT closed_by FROM rt.dead_subjects WHERE subject = 'posting-1'`).toEqual(
      [{ closed_by: "ada" }],
    );
  });

  it("park files a letter at once; drop lifts the hold, keeps strikes, sends nothing", async () => {
    await sql()`INSERT INTO rt.strikes (service, subject, fingerprint, streak, total)
      VALUES ('Jobs', 'posting-2', 'x', 1, 1)`;
    const parked = await parkSubject(
      pg.db,
      { service: "Jobs", subject: "posting-2", why: "form is broken", by: "ada" },
      NOW,
    );
    expect(parked).toMatchObject({ kind: "subject", target: "Jobs", invokedBy: "ada" });
    const ended = await endDeadLetter({ main: pg.db }, parked.id, "drop", "ada", NOW);
    expect(ended).toMatchObject({ end: "dropped", sent: null });
    expect(await sql()`SELECT 1 FROM rt.strikes WHERE subject = 'posting-2'`).toHaveLength(1);
    expect(
      await sql()`SELECT 1 FROM rt.dead_subjects WHERE subject = 'posting-2' AND closed_at IS NULL`,
    ).toHaveLength(0);
  });

  it("a row closed elsewhere clears its letter, by whoever closed it", async () => {
    const parked = await parkSubject(
      pg.db,
      { service: "Jobs", subject: "posting-3", why: "hold", by: "ada" },
      NOW,
    );
    await sql()`UPDATE rt.dead_subjects SET closed_at = now(), closed_by = 'careers'
      WHERE subject = 'posting-3'`;
    const r = await deadLetterPass({ main: pg.db, admin: none }, NOW);
    expect(r.dead).toMatchObject({ cleared: 1 });
    const all = await deadLetterList(pg.db, true);
    expect(all.find((l) => l.id === parked.id)).toMatchObject({
      end: "cleared",
      endedBy: "careers",
    });
  });
});

describe("alerts for another namespace", () => {
  it("a careers row names `durable dlq show` with the rt id; a paused careers run, `durable runs show`", async () => {
    const sql = pg.db.$client;
    await migrate(sql);
    for (const service of ["CareersJob", "CareersRun"])
      await putService(sql, { service, namespace: "careers", by: "test" });
    const [d] = await sql<{ id: string }[]>`
      INSERT INTO rt.dead_subjects (service, subject, fingerprint, why, by)
      VALUES ('CareersJob', 'acme-1', 'parked: cap', 'cap reached', 'careers') RETURNING id::text`;
    const { n, said } = fakeNotifier();
    const admin = fakeAdmin(() => [paused("inv_careers1", "CareersRun/run")]);
    await deadLetterPass({ main: pg.db, admin, notifier: n }, NOW);
    const subject = said.find((x) => x.includes("dead subject")) ?? "";
    expect(subject).toContain(`#${d?.id} CareersJob (acme-1): cap reached`);
    expect(subject).toContain("`durable dlq show <id>`, then `retry` or `drop`.");
    expect(subject).not.toContain("wren dlq");
    const call = said.find((x) => x.includes("CareersRun")) ?? "";
    expect(call).toContain("inv_careers1 CareersRun/run");
    expect(call).toContain("`durable runs show <id>`, then `retry` or `kill`.");
    expect(call).not.toContain("wren dlq");
  });
});
