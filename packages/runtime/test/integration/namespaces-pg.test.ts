// Namespaces (wren designs/2026-11-30-shared-job-runtime.md, Option 2 C): `rt.services` + door
// grants. A token's grant reaches only its own namespace's services, on every route.
import { startTestPostgres } from "@wren/db/testing";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as sdk from "../../src/index.js";
import {
  listServices,
  migrate,
  putService,
  Registry,
  register,
  serveDoor,
} from "../../src/pg/index.js";

const H = "x-wren-grant";
let sql: postgres.Sql;
let base = "";
let stop = async () => {};
beforeAll(async () => {
  const pg = await startTestPostgres();
  sql = postgres(pg.url, { max: 6, onnotice: () => {} });
  await migrate(sql);
  for (const [service, namespace] of [
    ["desk", "wren"],
    ["NsJob", "careers"],
  ] as const)
    await putService(sql, { service, namespace, by: "test" });
  // a handler row with no namespace row
  await sql`INSERT INTO rt.handlers (service, handler, object, exclusive, private)
    VALUES ('Ghost', 'run', false, false, false)`;
  const door = await serveDoor({
    sql,
    pull: { pulled: [], leaseMs: 5_000, pauses: { except: ["wren"] } },
    grants: {
      header: H,
      fallback: "wren",
      byName: {
        wren: { namespaces: ["wren"], pulls: ["desk", "Ghost"], events: true },
        careers: { namespaces: ["careers"], pulls: [] },
        mac: { namespaces: [], pulls: ["namespace:careers"] },
      },
    },
  });
  base = door.url;
  stop = async () => {
    await door.close();
    await sql.end({ timeout: 5 });
    await pg.stop();
  };
}, 60_000);
afterAll(() => stop());

const post = (path: string, body: unknown, grant?: string) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(grant ? { [H]: grant } : {}) },
    body: JSON.stringify(body),
  });
const sent = async (path: string, grant?: string) => {
  const r = await post(path, "x", grant);
  return { status: r.status, id: ((await r.json()) as { invocationId?: string }).invocationId };
};

describe("door grants", () => {
  it("registers only what the grant pulls, and only listed services", async () => {
    const reg = (name: string, grant?: string) =>
      post("/rt/register", { services: [{ name, handlers: [{ name: "run" }] }] }, grant);
    expect((await reg("desk")).status).toBe(200);
    expect((await reg("NsJob", "mac")).status).toBe(200);
    expect((await reg("NsJob")).status).toBe(403);
    expect((await reg("desk", "mac")).status).toBe(403);
    // pulled by the wren grant, but no rt.services row: in no namespace
    expect((await reg("Ghost")).status).toBe(403);
    expect((await reg("desk", "nobody")).status).toBe(403);
  });

  it("calls reach only the grant's namespace", async () => {
    expect((await sent("/desk/run/send")).status).toBe(202);
    expect((await sent("/desk/run/send", "careers")).status).toBe(403);
    expect((await sent("/NsJob/run/send", "careers")).status).toBe(202);
    expect((await sent("/NsJob/run/send", "wren")).status).toBe(403);
    expect((await sent("/NsJob/run/send", "mac")).status).toBe(403);
    expect((await sent("/Ghost/run/send")).status).toBe(403);
  });

  it("reads, awakeables and events check the run's namespace", async () => {
    const { id } = await sent("/desk/run/send");
    const out = (grant?: string) =>
      fetch(`${base}/restate/invocation/${id}/output`, { headers: grant ? { [H]: grant } : {} });
    expect((await out()).status).toBe(470);
    expect((await out("careers")).status).toBe(403);
    const awk = await post(`/restate/a/awk.${id}.1/resolve`, "v", "careers");
    expect(awk.status).toBe(403);
    const ev = await fetch(`${base}/rt/events`, { headers: { [H]: "careers" } });
    expect(ev.status).toBe(403);
  });

  it("claims, renews and finishes only pulled services", async () => {
    const { id } = await sent("/NsJob/run/send", "careers");
    const wrenClaim = (await (
      await post("/rt/claim", { services: ["NsJob", "desk"], max: 8 })
    ).json()) as { calls: { id: string; attempt: number; service: string }[] };
    expect(wrenClaim.calls.map((c) => c.service)).not.toContain("NsJob");
    const desk = wrenClaim.calls[0];
    expect(desk?.service).toBe("desk");
    const mac = (await (
      await post("/rt/claim", { services: ["NsJob"], max: 8 }, "mac")
    ).json()) as {
      calls: { id: string; attempt: number }[];
    };
    expect(mac.calls.map((c) => c.id)).toContain(id);
    const job = mac.calls.find((c) => c.id === id) as { id: string; attempt: number };
    expect((await post("/rt/renew", job)).status).toBe(403);
    expect((await post("/rt/renew", job, "mac")).status).toBe(200);
    expect((await post("/rt/renew", desk, "mac")).status).toBe(403);
    expect((await post("/rt/finish", { ...desk, value: "" }, "mac")).status).toBe(403);
    expect((await post("/rt/finish", { ...job, value: "" }, "mac")).status).toBe(200);
  });
});

describe("hold at claim", () => {
  type Claimed = { calls: { id: string; service: string }[] };
  const claimAs = async (services: string[], grant?: string) =>
    ((await (await post("/rt/claim", { services, max: 8 }, grant)).json()) as Claimed).calls;
  const pause = async (job: string) => {
    await sql`INSERT INTO rt.pauses (job, why, held_by, until) VALUES (${job}, 'test', 'test', 'infinity')`;
    return async () => {
      await sql`UPDATE rt.pauses SET released_at = now() WHERE job = ${job} AND released_at IS NULL`;
    };
  };
  const status = async (id?: string) =>
    (await sql<{ status: string }[]>`SELECT status FROM rt.invocations WHERE id = ${id ?? ""}`)[0]
      ?.status;

  for (const job of ["careers", "NsJob"])
    it(`a pause on ${job} keeps careers rows pending; resume lets them run`, async () => {
      const resume = await pause(job);
      const { id } = await sent("/NsJob/run/send", "careers");
      expect(await claimAs(["NsJob"], "mac")).toEqual([]);
      expect(await status(id)).toBe("pending");
      await resume();
      expect((await claimAs(["NsJob"], "mac")).map((c) => c.id)).toContain(id);
    });

  it("a wren pause is not held at claim: wren ends its own", async () => {
    const resume = await pause("desk");
    const { id } = await sent("/desk/run/send");
    expect((await claimAs(["desk"])).map((c) => c.id)).toContain(id);
    await resume();
  });
});

describe("rt.services", () => {
  it("moves a service only when asked", async () => {
    await expect(
      putService(sql, { service: "desk", namespace: "careers", by: "t" }),
    ).rejects.toThrow(/in namespace wren/);
    await putService(sql, { service: "Moved", namespace: "wren", by: "t" });
    const r = await putService(sql, {
      service: "Moved",
      namespace: "careers",
      by: "t",
      move: true,
    });
    expect(r.namespace).toBe("careers");
    expect((await listServices(sql)).find((s) => s.service === "Moved")?.namespace).toBe("careers");
  });

  it("register adds missing services to its namespace, and refuses another's", async () => {
    const def = (name: string) =>
      sdk.service({ name, handlers: { run: async (_c: sdk.Context, _x: string) => "ok" } });
    await register(sql, new Registry([def("BoxOwn")] as never), { namespace: "wren" });
    expect((await listServices(sql)).find((s) => s.service === "BoxOwn")?.namespace).toBe("wren");
    await expect(
      register(sql, new Registry([def("NsJob")] as never), { namespace: "wren" }),
    ).rejects.toThrow(/NsJob \(careers\)/);
  });
});
