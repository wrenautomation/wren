import { describe, expect, it } from "vitest";
import {
  AUTO,
  AUTO_START,
  admit,
  autoStep,
  cpuLimits,
  cpuPaused,
  estMb,
  FAST_SEC,
  fastLoad,
  instantLoad,
  LOAD_COST,
  type Load,
  loadCost,
  loadLimit,
  RESERVE_MS,
  reservedLoad,
  tagOf,
} from "./admission.js";
import type { HostConfig } from "./config.js";

const config: HostConfig = {
  door: "http://door",
  token: { file: "/x", key: "T" },
  budget: { chrome: 3, claude: 2, freePct: 25 },
  pools: [
    { service: "CommandRun", size: 1, root: "/r", specs: "s.json", uses: { chrome: 1 } },
    { service: "CareersApply", size: 2, root: "/r", specs: "s.json", uses: { chrome: 1 } },
    { service: "CareersDraft", size: 1, root: "/r", specs: "s.json", uses: { claude: 1 } },
    { service: "CareersMail", size: 1, root: "/r", specs: "s.json", uses: {} },
  ],
  logs: "/l",
  state: "/s",
};
const chromes = (n: number, job: string | null = null) =>
  Array.from({ length: n }, (_, i) => ({ pid: 100 + i, dir: `/p/${i}`, job }));
const load = (browsers: Load["browsers"], freePct: number | null = 40): Load => ({
  memory: { level: "ok", freePct },
  browsers,
});

describe("admission", () => {
  it("live Chromes of any owner block Chrome pools; the rest still claim", () => {
    const a = admit(config, [], load(chromes(3)), 0);
    expect(a.caps).toEqual({ CommandRun: 0, CareersApply: 0, CareersDraft: 1, CareersMail: 1 });
  });

  it("a run's declared Chromes count until it opens them; its own tagged Chromes are not counted twice", () => {
    const run = { id: "r1", service: "CareersApply", job: "apply", uses: { chrome: 1 } };
    // not open yet: 1 reserved, 1 live (desk) → 1 free
    expect(admit(config, [run], load(chromes(1)), 1).chromeFree).toBe(1);
    // opened its Chrome: 2 live, nothing reserved → 1 free
    const own = [...chromes(1), { pid: 9, dir: "/w1", job: tagOf("apply", "r1") }];
    expect(admit(config, [run], load(own), 1).chromeFree).toBe(1);
  });

  it("a claimed run whose job is not known yet holds its pool's uses", () => {
    const run = { id: "r2", service: "CommandRun", job: null, uses: { chrome: 1 } };
    const a = admit(config, [run], load([]), 0);
    expect(a.chromeFree).toBe(2);
    expect(a.caps.CommandRun).toBe(0); // pool full
  });

  it("caps never take the host over its budget, and the first pool rotates", () => {
    const tight = load(chromes(1)); // 2 Chromes free
    const t0 = admit(config, [], tight, 0).caps;
    expect(t0.CommandRun! + t0.CareersApply!).toBe(2);
    expect(t0.CommandRun).toBe(1);
    const t1 = admit(config, [], tight, 1).caps;
    expect(t1).toMatchObject({ CareersApply: 2, CommandRun: 0 });
  });

  it("more live Chromes than the budget read as over budget, not a negative count", () => {
    const busy = [{ id: "a", service: "CareersDraft", job: "draft", uses: { claude: 2 } }];
    const a = admit(
      { ...config, pools: config.pools.slice(0, 1).concat(config.pools[2]!) },
      busy,
      load(chromes(5)),
      0,
    );
    expect(a.why).toBe("full: 2 Chrome over budget, 0 claude free");
  });

  it("claude counts declared use only", () => {
    const runs = [{ id: "a", service: "CareersDraft", job: "draft", uses: { claude: 2 } }];
    expect(admit(config, runs, load([]), 0).caps.CareersDraft).toBe(0);
  });

  it("memory under the floor or critical: no claim; an unknown reading does not stop", () => {
    expect(admit(config, [], load([], 20), 0)).toMatchObject({
      caps: {},
      why: "memory ok, 20% free",
    });
    const crit: Load = { memory: { level: "critical", freePct: 50 }, browsers: [] };
    expect(admit(config, [], crit, 0).caps).toEqual({});
    expect(admit(config, [], load([], null), 0).caps.CareersMail).toBe(1);
  });
  it("idle: the idle budget and sizes apply after afterSec, the memory floor still holds", () => {
    const c = { ...config, idle: { afterSec: 300, chrome: 5, sizes: { CareersApply: 4 } } };
    const at = (idleSec: number | null, freePct = 40) => ({ ...load([], freePct), idleSec });
    const busy = admit(c, [], at(10), 1);
    expect(busy.away).toBe(false);
    expect(busy.caps.CareersApply).toBe(2);
    const away = admit(c, [], at(600), 1);
    expect(away.away).toBe(true);
    expect(away.caps.CareersApply).toBe(4);
    expect(away.caps.CommandRun).toBe(1); // 5 Chromes: 4 + 1
    expect(admit(c, [], at(null), 1).away).toBe(false);
    expect(admit(c, [], at(600, 10), 1).caps).toEqual({});
  });

  it("CPU gate: pause over loadPerCore × cores, resume under resumePerCore × cores, hold between", () => {
    const b = config.budget; // defaults 2.0 / 1.6: 20 / 16 on 10 cores
    expect(cpuPaused(b, 21, 10, false)).toBe(true);
    expect(cpuPaused(b, 20, 10, false)).toBe(false); // at the limit: not over
    expect(cpuPaused(b, 18, 10, true)).toBe(true); // between: keeps paused
    expect(cpuPaused(b, 18, 10, false)).toBe(false); // between: keeps running
    expect(cpuPaused(b, 15.9, 10, true)).toBe(false);
    const own = { ...b, loadPerCore: 1, resumePerCore: 0.5 };
    expect(cpuPaused(own, 11, 10, false)).toBe(true);
    expect(cpuPaused(own, 6, 10, true)).toBe(true);
    expect(cpuPaused(own, 4, 10, true)).toBe(false);
  });

  it("limit: moves pause and resume together, resume keeps its ratio", () => {
    const b = { ...config.budget, loadPerCore: 3, resumePerCore: 2.4 };
    expect(cpuLimits(b, 10)).toEqual({ pause: 30, resume: 24 });
    expect(cpuLimits(b, 10, 25)).toEqual({ pause: 25, resume: 20 });
    expect(cpuPaused(b, 26, 10, false, 25)).toBe(true);
    expect(cpuPaused(b, 21, 10, true, 25)).toBe(true); // between 20 and 25: holds
    expect(cpuPaused(b, 19, 10, true, 25)).toBe(false);
  });

  it("auto load: 2 crossings of the high line in 15 min drop to low; 30 min under it come back", () => {
    const b = { ...config.budget, loadPerCore: 3 };
    const min = 60_000;
    const run = (steps: Array<[number, number]>) =>
      steps.reduce((s, [load1, at]) => autoStep(s, load1, 30, at * min), AUTO_START);
    // one crossing: stays high
    expect(
      run([
        [31, 0],
        [20, 1],
      ]).low,
    ).toBe(false);
    // two crossings 16 min apart: the first left the window
    expect(
      run([
        [31, 0],
        [20, 1],
        [31, 17],
      ]).low,
    ).toBe(false);
    // a long stay over the line is one crossing
    expect(
      run([
        [31, 0],
        [35, 5],
        [32, 10],
      ]).low,
    ).toBe(false);
    const low = run([
      [31, 0],
      [20, 1],
      [31, 10],
    ]);
    expect(low.low).toBe(true);
    expect(loadLimit(b, 10, null, low)).toBe(25);
    expect(loadLimit(b, 10, 28, low)).toBe(28); // William's fixed limit wins
    // over the high line while low restarts the hold
    const held = [
      [20, 20],
      [31, 30],
      [20, 31],
      [20, 59],
    ] as Array<[number, number]>;
    expect(held.reduce((s, [l, at]) => autoStep(s, l, 30, at * min), low).low).toBe(true);
    const back = autoStep(low, 20, 30, 10 * min + AUTO.holdMs);
    expect(back.low).toBe(false);
    expect(loadLimit(b, 10, null, back)).toBe(30);
    // back high: old crossings are past the window, one new crossing does not drop it
    expect(autoStep(back, 31, 30, 10 * min + AUTO.holdMs + min).low).toBe(false);
  });

  it("CPU paused: Chrome and claude pools get 0, uses {} pools still claim, no probe needed", () => {
    const cpu = { load1: 38.4, cores: 10, paused: true };
    const a = admit(config, [], null, 0, cpu);
    expect(a.caps).toEqual({ CommandRun: 0, CareersApply: 0, CareersDraft: 0, CareersMail: 1 });
    expect(a.why).toBe("Mac busy: load 38 (limit 20)");
    expect(a.paused).toBe(true);
    const mail = { id: "m", service: "CareersMail", job: "mail", uses: {} };
    expect(admit(config, [mail], null, 0, cpu).caps.CareersMail).toBe(0); // pool full
    // not paused: the probe decides, as before
    const run = admit(config, [], load([]), 0, { ...cpu, load1: 2, paused: false });
    // headroom 18: CommandRun 7, CareersApply 7, CareersDraft 3 (loadCost)
    expect(run).toMatchObject({
      paused: false,
      caps: { CommandRun: 1, CareersApply: 1, CareersDraft: 1, CareersMail: 1 },
    });
    expect(run.why).toBeUndefined();
    // probe failed: light pools only
    const failed = admit(config, [], null, 0, { ...cpu, paused: false });
    expect(failed.caps).toEqual({
      CommandRun: 0,
      CareersApply: 0,
      CareersDraft: 0,
      CareersMail: 1,
    });
    expect(failed.why).toBe("load probe failed");
  });

  it("a pause caps every pool to 0, under the CPU gate too", () => {
    for (const cpu of [undefined, { load1: 38, cores: 10, paused: true }]) {
      const a = admit(config, [], load([]), 0, cpu, { pause: "soft", memMb: null, load: null });
      expect(Object.values(a.caps).every((k) => k === 0)).toBe(true);
      expect(a).toMatchObject({ paused: true, why: "paused by you: runs finish" });
    }
  });

  it("memory cap: each run costs the larger of measured and estimated MB", () => {
    const one = { ...config, pools: config.pools.filter((p) => p.service === "CareersApply") };
    const est = estMb(one.pools[0]?.uses ?? {});
    const ctl = (memMb: number) => ({ pause: null, memMb, load: null });
    expect(admit(one, [], load([]), 0, undefined, ctl(est * 2)).caps.CareersApply).toBe(2);
    const big = { id: "a", service: "CareersApply", job: "apply", uses: {}, mb: est * 2 };
    const full = admit(one, [big], load([]), 0, undefined, ctl(est * 2));
    expect(full.caps.CareersApply).toBe(0);
    expect(full).toMatchObject({ paused: true, why: `queue memory ${est * 2} of ${est * 2} MB` });
  });

  it("the memory floor reads as paused; full does not", () => {
    expect(admit(config, [], load([], 20), 0).paused).toBe(true);
    const one = { ...config, pools: config.pools.slice(0, 1) };
    expect(admit(one, [], load(chromes(9)), 0)).toMatchObject({
      paused: false,
      why: "full: 6 Chrome over budget, 2 claude free",
    });
  });

  it("load now: decodes the run queue from two 1-minute averages", () => {
    const k = Math.exp(-5 / 60);
    expect(instantLoad(10, 10, 5000)).toBeCloseTo(10);
    expect(instantLoad(7, 7 * k + 60 * (1 - k), 5100)).toBeCloseTo(60); // a tick, sampled late
    const k2 = Math.exp(-10 / 60);
    expect(instantLoad(7, 7 * k2 + 59 * (1 - k2), 9800)).toBeCloseTo(59); // two ticks
    expect(instantLoad(20, 0, 5000)).toBe(0); // never negative
  });

  it("fast load: a FAST_SEC average of snapshots, a burst crosses in two ticks, one spike does not", () => {
    let g = 7;
    for (const n of [60, 60]) g = fastLoad(g, n, 5000);
    expect(g).toBeGreaterThan(30); // 12-08 01:33 shape: paused ~10 s in
    expect(fastLoad(19, 23, 5000)).toBeLessThan(21);
    expect(fastLoad(10, 0, 5000 * 3)).toBeCloseTo(10 * Math.exp(-15 / FAST_SEC));
  });

  it("start cost by declared use; uses {} costs 0", () => {
    const b = config.budget;
    expect(loadCost(b, {})).toBe(0);
    expect(loadCost(b, { chrome: 1 })).toBe(LOAD_COST.base + LOAD_COST.chrome);
    expect(loadCost(b, { chrome: 1, claude: 1 })).toBe(
      LOAD_COST.base + LOAD_COST.chrome + LOAD_COST.claude,
    );
    expect(loadCost({ ...b, loadCost: { chrome: 3 } }, { chrome: 2 })).toBe(LOAD_COST.base + 6);
  });

  it("reservations: a run claimed in the last RESERVE_MS holds its start cost", () => {
    const b = config.budget;
    const t = 1_000_000;
    const runs = [
      { id: "a", service: "CareersApply", job: "apply", uses: { chrome: 1 }, at: t - 1000 },
      { id: "b", service: "CareersApply", job: "apply", uses: { chrome: 1 }, at: t - RESERVE_MS },
      { id: "c", service: "CareersMail", job: "mail", uses: {}, at: t },
      { id: "d", service: "CareersApply", job: "apply", uses: { chrome: 1 } },
    ];
    expect(reservedLoad(b, runs, t)).toBe(loadCost(b, { chrome: 1 }));
  });

  it("heavy caps fit the load headroom, so one claim cannot start a burst", () => {
    const big: HostConfig = {
      ...config,
      budget: { chrome: 20, claude: 20, freePct: 25 },
      pools: [
        { service: "CareersApply", size: 10, root: "/r", specs: "s.json", uses: { chrome: 1 } },
        { service: "CareersMail", size: 1, root: "/r", specs: "s.json", uses: {} },
      ],
    };
    const at = (load1: number) =>
      admit(big, [], load([]), 0, { load1, cores: 10, paused: false }).caps;
    expect(at(5)).toEqual({ CareersApply: 2, CareersMail: 1 }); // 15 free, 7 each
    expect(at(19)).toEqual({ CareersApply: 0, CareersMail: 1 });
    expect(
      admit(big, [], load([]), 0, { load1: 19, cores: 10, paused: false }).why,
    ).toBeUndefined(); // mail still claims
  });
});
