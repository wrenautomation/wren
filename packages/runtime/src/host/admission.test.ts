import { describe, expect, it } from "vitest";
import { admit, type Load, tagOf } from "./admission.js";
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
});
