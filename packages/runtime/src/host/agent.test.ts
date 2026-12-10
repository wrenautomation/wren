import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Load } from "./admission.js";
import { type Call, childEnv, type Door, failureOf, maxAttempts, startAgent } from "./agent.js";
import type { HostConfig, JobSpec } from "./config.js";

const TOKEN = "secret-door-token-123";

describe("childEnv", () => {
  it("never passes the door token, under its names or any other", () => {
    const env = childEnv(
      { PATH: "/bin", WREN_MAC_TOKEN: TOKEN, WREN_API_TOKEN: "a", SNEAKY: TOKEN },
      { argv: ["x"], env: { WREN_CAREERS_TOKEN: "c", OWN: "1" } },
      { JOB: "j" },
      TOKEN,
    );
    expect(env).toEqual({ PATH: "/bin", OWN: "1", JOB: "j" });
    expect(Object.values(env)).not.toContain(TOKEN);
  });
});

describe("failureOf", () => {
  const tail =
    "step 1\nwren:fingerprint old\nboom at row 7\nwren:fingerprint ats spam flag\nwren:retry-after 1800\n";
  it("unknown: message from the last plain line, the last fingerprint, retry-after in ms", () => {
    expect(failureOf(1, null, false, tail)).toEqual({
      error: { message: "exit 1: boom at row 7", tail: "step 1\nboom at row 7" },
      class: "unknown",
      fingerprint: "ats spam flag",
      retryAfterMs: 1_800_000,
    });
  });
  it("65 is known and terminal; 75 a glitch with no fingerprint", () => {
    expect(failureOf(65, null, false, "closed\n")).toEqual({
      error: { message: "exit 65: closed" },
      terminal: true,
      class: "known",
    });
    expect(failureOf(75, null, false, "wren:fingerprint x\nflaky\n")).toEqual({
      error: { message: "exit 75: flaky" },
      class: "glitch",
    });
  });
  it("reads the job: prefix as the old wren: one", () => {
    expect(
      failureOf(1, null, false, "boom\njob:fingerprint ats spam flag\njob:retry-after 60\n"),
    ).toEqual({
      error: { message: "exit 1: boom" },
      class: "unknown",
      fingerprint: "ats spam flag",
      retryAfterMs: 60_000,
    });
  });
  it("a timeout or a signal is unknown, whatever the code", () => {
    expect(failureOf(65, null, true, "")).toMatchObject({ class: "unknown" });
    expect(failureOf(null, "SIGKILL", false, "")).toEqual({
      error: { message: "exit SIGKILL: " },
      class: "unknown",
    });
  });
});

describe("failureOf tail", () => {
  it("keeps the last 30 plain lines, scrubbed; the message stays the last line", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `at frame ${i}`);
    const crash = `${lines.join("\n")}\nAuthorization: Bearer abc.def\npassword=hunter2 ok\n${"x".repeat(48)}\nNode.js v25.2.1\n`;
    const { error } = failureOf(1, null, false, crash) as {
      error: { message: string; tail: string };
    };
    expect(error.message).toBe("exit 1: Node.js v25.2.1");
    const kept = error.tail.split("\n");
    expect(kept).toHaveLength(30);
    expect(kept.at(-1)).toBe("Node.js v25.2.1");
    expect(error.tail).not.toMatch(/abc\.def|hunter2|x{40}/);
  });
});

describe("maxAttempts", () => {
  it("reads the spec's cap, nothing else", () => {
    expect(maxAttempts({ maxAttempts: 3 })).toBe(3);
    expect(maxAttempts(undefined)).toBeUndefined();
    expect(maxAttempts({ maxAttempts: "3" })).toBeUndefined();
    expect(maxAttempts({ maxAttempts: 0 })).toBeUndefined();
  });
});

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");

/** A door with a queue of calls; records every request. */
function fakeDoor(calls: Call[], renew = () => ({ status: 200, json: {} })) {
  const seen: Array<{ path: string; body: Record<string, unknown> }> = [];
  const door: Door = async (path, body, signal) => {
    seen.push({ path, body: body as Record<string, unknown> });
    if (path === "/rt/claim") {
      const out = calls.splice(0);
      if (!out.length)
        await new Promise((r) => {
          const t = setTimeout(r, 50);
          signal?.addEventListener("abort", () => {
            clearTimeout(t);
            r(null);
          });
        });
      return { status: 200, json: { calls: out } };
    }
    if (path === "/rt/renew") return renew();
    return { status: 200, json: {} };
  };
  return { door, seen };
}

describe("host agent", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const setup = (
    specs: Record<string, JobSpec>,
    loadOf: () => Load = () => idle,
    cpu = () => ({ load1: 1, cores: 10 }),
  ) => {
    dir = mkdtempSync(join(tmpdir(), "agent-"));
    const config: HostConfig = {
      door: "http://door",
      token: { file: "/none", key: "WREN_MAC_TOKEN" },
      budget: { chrome: 3, claude: 2, freePct: 25 },
      pools: [{ service: "CommandRun", size: 1, root: dir, specs: "s.json", uses: { chrome: 1 } }],
      logs: join(dir, "logs"),
      state: join(dir, "runs.json"),
    };
    return {
      config,
      specs: () => specs,
      load: async () => loadOf(),
      cpu,
      feeds: join(dir, "feeds"),
    };
  };
  const idle: Load = { memory: { level: "ok", freePct: 50 }, browsers: [] };
  const until = async (f: () => boolean, ms = 5_000) => {
    const end = Date.now() + ms;
    while (!f() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
    expect(f()).toBe(true);
  };

  it("runs a job with JOB_* names and its input on stdin; no token reaches it; finishes", async () => {
    const out = "env.json";
    const s = setup({
      dump: {
        argv: [
          process.execPath,
          "-e",
          `let i="";process.stdin.on("data",d=>i+=d).on("end",()=>require("fs").writeFileSync(${JSON.stringify(out)},JSON.stringify({env:process.env,input:i})))`,
        ],
      },
    });
    const input = { job: "dump", every: "daily 10:00", next: "2026-12-01T10:00:00.000Z" };
    const { door, seen } = fakeDoor([
      { id: "inv_1", attempt: 2, service: "CommandRun", handler: "run", input: b64(input) },
    ]);
    const agent = startAgent({
      ...s,
      door,
      token: TOKEN,
      env: { PATH: process.env.PATH ?? "", WREN_MAC_TOKEN: TOKEN },
      say: () => {},
    });
    await until(() => seen.some((x) => x.path === "/rt/finish"));
    agent.stop();
    await agent.done;
    const got = JSON.parse(readFileSync(join(dir, out), "utf8"));
    expect(got.env).toMatchObject({
      JOB: "dump",
      JOB_RUN: "inv_1",
      JOB_SLOT: "1",
      JOB_ATTEMPT: "2",
      JOB_EVERY: "daily 10:00",
      JOB_NEXT: "2026-12-01T10:00:00.000Z",
      AUTOBROWSE_JOB: "job:dump/inv_1",
      AUTOBROWSE_TOPIC: basename(dir),
    });
    expect(JSON.stringify(got.env)).not.toContain(TOKEN);
    expect(JSON.parse(got.input)).toEqual(input);
    const claim = seen.find((x) => x.path === "/rt/claim");
    expect(claim?.body).toMatchObject({
      services: ["CommandRun"],
      caps: { CommandRun: 1 },
      max: 1,
    });
    const fin = seen.find((x) => x.path === "/rt/finish");
    expect(fin?.body).toMatchObject({ id: "inv_1", attempt: 2 });
    expect(fin?.body.value).toBeTruthy();
  });

  it("a 403 on renew is a lost run: its group dies and nothing is finished", async () => {
    const s = setup({ slow: { argv: ["sleep", "30"] } });
    const { door, seen } = fakeDoor(
      [
        {
          id: "inv_2",
          attempt: 1,
          service: "CommandRun",
          handler: "run",
          input: b64({ job: "slow" }),
        },
      ],
      () => ({ status: 403, json: {} }),
    );
    const lines: string[] = [];
    const agent = startAgent({
      ...s,
      door,
      token: TOKEN,
      renewMs: 50,
      killGraceMs: 200,
      say: (m, o) => lines.push(`${m} ${JSON.stringify(o ?? {})}`),
    });
    await until(() => lines.some((l) => l.startsWith("end ") && l.includes('"lost"')));
    agent.stop();
    await agent.done;
    expect(seen.some((x) => x.path === "/rt/finish")).toBe(false);
  });

  it("a full host claims nothing until a Chrome closes", async () => {
    let browsers = 3;
    const s = setup({}, () => ({
      ...idle,
      browsers: Array.from({ length: browsers }, (_, i) => ({ pid: i, dir: `/p${i}`, job: null })),
    }));
    const { door, seen } = fakeDoor([]);
    const agent = startAgent({ ...s, door, token: TOKEN, idleMs: 30, say: () => {} });
    await new Promise((r) => setTimeout(r, 200));
    expect(seen.filter((x) => x.path === "/rt/claim")).toHaveLength(0);
    browsers = 2;
    await until(() => seen.some((x) => x.path === "/rt/claim"));
    agent.stop();
    await agent.done;
  });

  it("stop kills running groups and waits for them", async () => {
    const s = setup({ slow: { argv: ["sleep", "30"] } });
    const { door } = fakeDoor([
      {
        id: "inv_3",
        attempt: 1,
        service: "CommandRun",
        handler: "run",
        input: b64({ job: "slow" }),
      },
    ]);
    const agent = startAgent({ ...s, door, token: TOKEN, killGraceMs: 200, say: () => {} });
    await until(() => agent.running().some((r) => r.job === "slow"));
    await until(() => readFileSync(s.config.state, "utf8").includes("inv_3"));
    const t0 = Date.now();
    agent.stop();
    await agent.done;
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(agent.running()).toEqual([]);
    expect(JSON.parse(readFileSync(s.config.state, "utf8"))).toEqual([]);
  });

  it("a pool the budget caps to 0 makes the claim poll short", async () => {
    const s = setup({}, () => ({
      ...idle,
      browsers: Array.from({ length: 3 }, (_, i) => ({ pid: i, dir: `/p${i}`, job: null })),
    }));
    s.config.pools.push({ service: "CareersMail", size: 1, root: dir, specs: "s.json", uses: {} });
    const { door, seen } = fakeDoor([]);
    const agent = startAgent({ ...s, door, token: TOKEN, shortWaitMs: 7, say: () => {} });
    await until(() => seen.some((x) => x.path === "/rt/claim"));
    agent.stop();
    await agent.done;
    expect(seen.find((x) => x.path === "/rt/claim")?.body).toMatchObject({
      services: ["CareersMail"],
      waitMs: 7,
    });
  });

  it("an unknown job ends terminally", async () => {
    const s = setup({});
    writeFileSync(join(dir, "s.json"), "{}");
    const { door, seen } = fakeDoor([
      {
        id: "inv_4",
        attempt: 1,
        service: "CommandRun",
        handler: "run",
        input: b64({ job: "nope" }),
      },
    ]);
    const agent = startAgent({ ...s, door, token: TOKEN, say: () => {} });
    await until(() => seen.some((x) => x.path === "/rt/finish"));
    agent.stop();
    await agent.done;
    expect(seen.find((x) => x.path === "/rt/finish")?.body).toMatchObject({ terminal: true });
  });

  it("CPU over the limit: no probe, only uses {} pools claim, host.json says paused; resumes under the lower limit", async () => {
    let load1 = 38;
    let probes = 0;
    const s = setup(
      {},
      () => {
        probes++;
        return idle;
      },
      () => ({ load1, cores: 10 }),
    );
    s.config.pools.push({ service: "CareersScan", size: 1, root: dir, specs: "s.json", uses: {} });
    const { door, seen } = fakeDoor([]);
    const lines: string[] = [];
    const agent = startAgent({
      ...s,
      door,
      token: TOKEN,
      shortWaitMs: 7,
      sampleMs: 5,
      say: (m) => lines.push(m),
    });
    await until(() => seen.some((x) => x.path === "/rt/claim"));
    expect(probes).toBe(0);
    expect(seen.find((x) => x.path === "/rt/claim")?.body).toMatchObject({
      services: ["CareersScan"],
    });
    const host = () => JSON.parse(readFileSync(join(s.feeds, "host.json"), "utf8"));
    expect(host().status).toEqual({ state: "paused", why: "Mac busy: load 38 (limit 20)" });
    expect(host()).toMatchObject({
      loadLimit: 20,
      loadAuto: true,
      loadWhy: null,
      loadBand: [expect.any(Number), 20],
    });
    load1 = 18; // between: stays paused
    const n = seen.length;
    await until(() => seen.length > n + 2);
    expect(probes).toBe(0);
    // three kernel ticks of an empty run queue: the gate's 15 s average falls under resume (16)
    for (const v of [2, 1, 0.5]) {
      load1 = v;
      await new Promise((r) => setTimeout(r, 30));
    }
    await until(() => probes > 0);
    await until(() => host().status.state === "running");
    agent.stop();
    await agent.done;
    expect(lines.filter((l) => l.startsWith("paused"))).toHaveLength(1);
    expect(lines).toContain("resumed");
  });

  it("a load jump drops the open claim at once, not after the long poll", async () => {
    let load1 = 1;
    const s = setup(
      {},
      () => idle,
      () => ({ load1, cores: 10 }),
    );
    let claims = 0;
    let dropped = 0;
    const door: Door = async (path, _body, signal) => {
      if (path !== "/rt/claim") return { status: 200, json: {} };
      claims++;
      await new Promise((r) => {
        const t = setTimeout(r, 60_000);
        signal?.addEventListener("abort", () => {
          dropped++;
          clearTimeout(t);
          r(null);
        });
      });
      return { status: 200, json: { calls: [] } };
    };
    const agent = startAgent({ ...s, door, token: TOKEN, waitMs: 60_000, sampleMs: 5, idleMs: 10 });
    await until(() => claims === 1);
    load1 = 60; // one kernel tick of a run queue near 750
    await until(() => dropped === 1);
    const host = () => JSON.parse(readFileSync(join(s.feeds, "host.json"), "utf8"));
    await until(() => host().status.state === "paused");
    expect(claims).toBe(1);
    agent.stop();
    await agent.done;
  });

  it("fixed load from the controls: its limit gates, the feed says not auto", async () => {
    const s = setup(
      {},
      () => idle,
      () => ({ load1: 30, cores: 10 }), // over the config's 20, under 40 with room for one Chrome start (7)
    );
    const { door, seen } = fakeDoor([]);
    const agent = startAgent({
      ...s,
      door,
      token: TOKEN,
      shortWaitMs: 7,
      controls: () => ({ pause: null, memMb: null, load: 40 }),
    });
    await until(() => seen.some((x) => x.path === "/rt/claim"));
    const host = JSON.parse(readFileSync(join(s.feeds, "host.json"), "utf8"));
    agent.stop();
    await agent.done;
    expect(host).toMatchObject({ status: { state: "running" }, loadLimit: 40, loadAuto: false });
  });

  it("hard pause: the run stops and goes back unrun; nothing more is claimed; resume claims again", async () => {
    const s = setup({ slow: { argv: ["sleep", "30"] } });
    let pause: "soft" | "hard" | null = null;
    const calls: Call[] = [
      {
        id: "inv_p",
        attempt: 1,
        service: "CommandRun",
        handler: "run",
        input: b64({ job: "slow" }),
      },
    ];
    const { door, seen } = fakeDoor(calls);
    const agent = startAgent({
      ...s,
      door,
      token: TOKEN,
      idleMs: 20,
      killGraceMs: 200,
      controls: () => ({ pause, memMb: null, load: null }),
      say: () => {},
    });
    await until(() => agent.running().length === 1);
    pause = "hard";
    await until(() => seen.some((x) => x.path === "/rt/release"));
    expect(seen.find((x) => x.path === "/rt/release")?.body).toEqual({ id: "inv_p", attempt: 1 });
    expect(seen.some((x) => x.path === "/rt/finish")).toBe(false);
    const host = () => JSON.parse(readFileSync(join(s.feeds, "host.json"), "utf8"));
    await until(() => host().status.why === "paused by you: runs stopped");
    expect(host()).toMatchObject({ pause: "hard", status: { state: "paused" } });
    const n = seen.filter((x) => x.path === "/rt/claim").length;
    await new Promise((r) => setTimeout(r, 150));
    expect(seen.filter((x) => x.path === "/rt/claim").length).toBe(n);
    pause = null;
    await until(() => seen.filter((x) => x.path === "/rt/claim").length > n);
    agent.stop();
    await agent.done;
  });

  it("memory cap: the queue's MB is measured from its runs' trees and caps the next claim", async () => {
    const s = setup({ slow: { argv: ["sleep", "30"] } });
    s.config.pools[0] = { ...(s.config.pools[0] as HostConfig["pools"][number]), size: 3 };
    const calls: Call[] = [
      {
        id: "inv_m",
        attempt: 1,
        service: "CommandRun",
        handler: "run",
        input: b64({ job: "slow" }),
      },
    ];
    const { door, seen } = fakeDoor(calls);
    const agent = startAgent({
      ...s,
      door,
      token: TOKEN,
      idleMs: 20,
      killGraceMs: 200,
      // measured under the estimate: the estimate counts
      rss: async () => [],
      controls: () => ({ pause: null, memMb: 2_000, load: null }),
      say: () => {},
    });
    await until(() => agent.running().length === 1);
    // one run: 850 MB estimated (chrome 1), 1,150 MB free: one more Chrome run fits
    await until(() => {
      const c = seen.filter((x) => x.path === "/rt/claim").at(-1);
      return (c?.body.caps as Record<string, number>)?.CommandRun === 1;
    });
    const host = JSON.parse(readFileSync(join(s.feeds, "host.json"), "utf8"));
    expect(host).toMatchObject({ memMb: 2_000, usedMb: 850 });
    agent.stop();
    await agent.done;
  });

  it("a failed probe: only uses {} pools claim, host.json says why", async () => {
    const s = setup({}, () => {
      throw new Error("timeout");
    });
    s.config.pools.push({ service: "CareersScan", size: 1, root: dir, specs: "s.json", uses: {} });
    const { door, seen } = fakeDoor([]);
    const agent = startAgent({ ...s, door, token: TOKEN, idleMs: 20, say: () => {} });
    await until(() => {
      try {
        return readFileSync(join(s.feeds, "host.json"), "utf8").includes("load probe failed");
      } catch {
        return false;
      }
    });
    await until(() => seen.some((x) => x.path === "/rt/claim"));
    agent.stop();
    await agent.done;
    expect(seen.find((x) => x.path === "/rt/claim")?.body).toMatchObject({
      services: ["CareersScan"],
    });
  });
});
