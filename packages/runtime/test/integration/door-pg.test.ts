// The door's path rules (designs/2026-11-09-own-runtime.md, "Phase 3"): a handler named `send` is
// a handler, and `/send` after it is still Restate's one-way suffix. Found by the pg suite run.
import { startTestPostgres } from "@wren/db/testing";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as clients from "../../src/clients.js";
import * as sdk from "../../src/index.js";
import { putService, serveDoor, startPgTestEnvironment } from "../../src/pg/index.js";

const sent: string[] = [];
const mail = sdk.service({
  name: "Mail",
  handlers: {
    send: async (_ctx: sdk.Context, to: string) => {
      sent.push(`svc:${to}`);
      return `sent ${to}`;
    },
  },
});
const box = sdk.object({
  name: "Box",
  handlers: {
    send: async (ctx: sdk.ObjectContext, to: string) => {
      sent.push(`${ctx.key}:${to}`);
      return `${ctx.key} sent ${to}`;
    },
  },
});

// a call whose child keeps failing: the output's 470 names the child's error
const leaf = sdk.service({
  name: "Leaf",
  handlers: {
    boom: async (_ctx: sdk.Context) => {
      throw new Error("leaf down: token=abc");
    },
  },
});
const top = sdk.service({
  name: "Top",
  handlers: {
    run: async (ctx: sdk.Context) => ctx.serviceClient(leaf).boom(),
  },
});

let base = "";
// a second door on the same rt, with grants: the tenant routes
let granted = "";
let sql: postgres.Sql;
const H = "x-wren-grant";
let stop = async () => {};
beforeAll(async () => {
  const pg = await startTestPostgres();
  const rt = await startPgTestEnvironment({ url: pg.url, services: [mail, box, leaf, top] });
  base = rt.baseUrl();
  sql = postgres(pg.url, { max: 4, onnotice: () => {} });
  await putService(sql, { service: "CareersJob", namespace: "careers", by: "test" });
  await putService(sql, { service: "WrenJob", namespace: "wren", by: "test" });
  const door = await serveDoor({
    sql,
    grants: {
      header: H,
      fallback: "wren",
      byName: {
        wren: { namespaces: ["wren"], pulls: [] },
        careers: { namespaces: ["careers"], pulls: [] },
      },
    },
  });
  granted = door.url;
  stop = async () => {
    await door.close();
    await sql.end({ timeout: 5 });
    await rt.stop();
    await pg.stop();
  };
}, 60_000);
afterAll(() => stop());

const post = (path: string, body: unknown) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const until = async (f: () => boolean) => {
  for (let i = 0; i < 100 && !f(); i++) await new Promise((ok) => setTimeout(ok, 30));
  expect(f()).toBe(true);
};

describe("a handler named send", () => {
  it("is called on a service and on an object", async () => {
    const ingress = clients.connect({ url: base });
    expect(await ingress.serviceClient(mail).send("ada")).toBe("sent ada");
    expect(await ingress.objectClient(box, "k1").send("bo")).toBe("k1 sent bo");
  });

  it("takes Restate's /send suffix after it", async () => {
    expect((await post("/Mail/send/send", "cy")).status).toBe(202);
    expect((await post("/Box/k2/send/send", "di")).status).toBe(202);
    await until(() => sent.includes("svc:cy") && sent.includes("k2:di"));
  });

  it("a path too long or too short for the kind is a 404", async () => {
    expect((await post("/Mail/send/other", "x")).status).toBe(404);
    expect((await post("/Box/send", "x")).status).toBe(404);
  });
});

describe("output while a call is tried again", () => {
  it("answers 470 with the deepest failing call's count and error", async () => {
    const r = await post("/Top/run/send", null);
    const { invocationId } = (await r.json()) as { invocationId: string };
    let body: { message?: string; retry?: { count: number; reason: string } } = {};
    for (let i = 0; i < 100 && !body.retry; i++) {
      const out = await fetch(`${base}/restate/invocation/${invocationId}/output`);
      expect(out.status).toBe(470);
      body = (await out.json()) as typeof body;
      if (!body.retry) await new Promise((ok) => setTimeout(ok, 50));
    }
    expect(body.message).toBe("not ready");
    expect(body.retry?.count).toBeGreaterThan(0);
    expect(body.retry?.reason).toContain("leaf down");
  }, 30_000);

  it("a call that is not failing has no retry", async () => {
    const r = await post("/Mail/send/send?delay=2s", "late");
    const { invocationId } = (await r.json()) as { invocationId: string };
    const out = await fetch(`${base}/restate/invocation/${invocationId}/output`);
    expect(out.status).toBe(470);
    expect(await out.json()).toEqual({ message: "not ready" });
    const plain = await fetch(`${base}/calls/${invocationId}/output`);
    expect(plain.status).toBe(470);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });
});

describe("tenant routes: dead subjects and paused runs", () => {
  const call = (method: string, path: string, grant: string, body?: unknown) =>
    fetch(`${granted}${path}`, {
      method,
      headers: { "content-type": "application/json", [H]: grant },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  /** A killed run on `service` and its open dead row; the row's id. */
  const dead = async (service: string, subject: string) => {
    const run = `inv_dead_${subject}`;
    await sql`INSERT INTO rt.invocations (id, service, handler, input, status, subject, last_failure)
      VALUES (${run}, ${service}, 'run', ${Buffer.from('{"job":"apply"}')}, 'killed', ${subject},
        ${sql.json({ message: "selector gone" })})`;
    await sql`INSERT INTO rt.strikes (service, subject, fingerprint, streak, total, last_error)
      VALUES (${service}, ${subject}, 'selector gone', 3, 3, 'boom')`;
    const [r] = await sql<{ id: string }[]>`
      INSERT INTO rt.dead_subjects (service, subject, fingerprint, why, by, invocation_id)
      VALUES (${service}, ${subject}, 'selector gone', 'boom', 'runtime', ${run}) RETURNING id::text`;
    return r?.id as string;
  };
  const paused = async (service: string, id: string) =>
    sql`INSERT INTO rt.invocations (id, service, handler, input, status, failures, subject, last_failure)
      VALUES (${id}, ${service}, 'run', ${Buffer.from("{}")}, 'paused', 5, 'p-1', ${sql.json({ message: "down" })})`;
  const status = async (id: string) =>
    (await sql<{ status: string }[]>`SELECT status FROM rt.invocations WHERE id = ${id}`)[0]
      ?.status;

  it("GET /rt/dead/:id: the row and its run's last failure; 403 on another namespace; 404", async () => {
    const id = await dead("CareersJob", "post-1");
    const r = await call("GET", `/rt/dead/${id}`, "careers");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      id,
      service: "CareersJob",
      subject: "post-1",
      handler: "run",
      last_failure: { message: "selector gone" },
    });
    expect((await call("GET", `/rt/dead/${id}`, "wren")).status).toBe(403);
    expect((await call("GET", "/rt/dead/999999", "careers")).status).toBe(404);
    expect((await call("GET", "/rt/dead/abc", "careers")).status).toBe(404);
  });

  it("POST /rt/dead/:id/retry: closes, clears strikes, resends once under retry:rt:<id>; 409 after", async () => {
    const id = await dead("CareersJob", "post-2");
    expect((await call("POST", `/rt/dead/${id}/retry`, "wren")).status).toBe(403);
    const r = await call("POST", `/rt/dead/${id}/retry`, "careers", { by: "william" });
    expect(r.status).toBe(200);
    const b = (await r.json()) as { closed: { closed_by: string }; invocationId: string };
    expect(b.closed.closed_by).toBe("careers:william");
    expect(b.invocationId).toMatch(/^inv_/);
    const sent = await sql<{ id: string; idem_key: string; input: Buffer; subject: string }[]>`
      SELECT id, idem_key, input, subject FROM rt.invocations
      WHERE service = 'CareersJob' AND idem_key = ${`retry:rt:${id}`}`;
    expect(sent.map((x) => [x.id, x.subject, x.input.toString()])).toEqual([
      [b.invocationId, "post-2", '{"job":"apply"}'],
    ]);
    expect(
      await sql`SELECT 1 FROM rt.strikes WHERE service = 'CareersJob' AND subject = 'post-2'`,
    ).toHaveLength(0);
    const again = await call("POST", `/rt/dead/${id}/retry`, "careers");
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ message: `dead row ${id} already closed` });
    expect((await call("POST", "/rt/dead/999999/retry", "careers")).status).toBe(404);
  });

  it("POST /rt/dead/:id/drop: closes, strikes kept, nothing sent; 409 on a double close", async () => {
    const id = await dead("CareersJob", "post-3");
    expect((await call("POST", `/rt/dead/${id}/drop`, "wren")).status).toBe(403);
    const r = await call("POST", `/rt/dead/${id}/drop`, "careers");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ closed: { closed_by: "careers" } });
    expect(
      await sql`SELECT 1 FROM rt.strikes WHERE service = 'CareersJob' AND subject = 'post-3'`,
    ).toHaveLength(1);
    expect(
      await sql`SELECT 1 FROM rt.invocations WHERE idem_key = ${`retry:rt:${id}`}`,
    ).toHaveLength(0);
    expect((await call("POST", `/rt/dead/${id}/drop`, "careers")).status).toBe(409);
    expect((await call("POST", "/rt/dead/999999/drop", "careers")).status).toBe(404);
  });

  it("GET /rt/paused: only the grant's services", async () => {
    await paused("CareersJob", "inv_paused_c1");
    await paused("WrenJob", "inv_paused_w1");
    const r = await call("GET", "/rt/paused", "careers");
    expect(r.status).toBe(200);
    const b = (await r.json()) as { paused: Record<string, unknown>[] };
    expect(b.paused.map((p) => p.id)).toEqual(["inv_paused_c1"]);
    expect(b.paused[0]).toMatchObject({
      service: "CareersJob",
      handler: "run",
      subject: "p-1",
      failures: 5,
      last_failure: { message: "down" },
    });
    const w = (await (await call("GET", "/rt/paused?service=Wren", "wren")).json()) as {
      paused: { id: string }[];
    };
    expect(w.paused.map((p) => p.id)).toEqual(["inv_paused_w1"]);
  });

  it("POST /rt/calls/:id/retry | kill: a paused run resumes or ends; 403, 404, 409 not paused", async () => {
    await paused("CareersJob", "inv_paused_c2");
    await paused("CareersJob", "inv_paused_c3");
    expect((await call("POST", "/rt/calls/inv_paused_c2/retry", "wren")).status).toBe(403);
    expect((await call("POST", "/rt/calls/inv_nope/retry", "careers")).status).toBe(404);
    expect((await call("POST", "/rt/calls/inv_paused_c2/retry", "careers")).status).toBe(200);
    expect(await status("inv_paused_c2")).toBe("pending");
    expect((await call("POST", "/rt/calls/inv_paused_c2/retry", "careers")).status).toBe(409);
    expect((await call("POST", "/rt/calls/inv_paused_c3/kill", "careers")).status).toBe(200);
    expect(await status("inv_paused_c3")).toBe("killed");
    expect((await call("POST", "/rt/calls/inv_paused_c3/kill", "careers")).status).toBe(409);
  });
});
