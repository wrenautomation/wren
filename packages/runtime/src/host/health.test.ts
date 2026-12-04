import { describe, expect, it } from "vitest";
import { badEnd, changes, evaluate, type HealthInput, message } from "./health.js";

const MIN = 60_000;
const now = Date.parse("2026-12-04T18:00:00Z");
const ok = (o: Partial<HealthInput> = {}): HealthInput => ({
  now,
  hostAt: new Date(now - 30_000).toISOString(),
  paused: false,
  dueMs: {},
  endMs: {},
  ends: [],
  sites: [],
  down: {},
  ...o,
});
const ids = (h: HealthInput) => [...evaluate(h).keys()];
const runs = (job: string, n: number, bad: number) =>
  Array.from({ length: n }, (_, i) => ({ job, bad: i < bad }));

describe("evaluate", () => {
  it("passes a healthy host", () => expect(ids(ok())).toEqual([]));

  it("agent: host.json over 3 min old or missing", () => {
    expect(ids(ok({ hostAt: new Date(now - 2 * MIN).toISOString() }))).toEqual([]);
    expect(ids(ok({ hostAt: new Date(now - 4 * MIN).toISOString() }))).toEqual(["agent"]);
    expect(evaluate(ok({ hostAt: null })).get("agent")).toContain("missing");
  });

  it("claiming: light services only, over 30 min", () => {
    expect(
      ids(
        ok({
          dueMs: { CareersScan: 29 * MIN, CareersApply: 300 * MIN },
          endMs: { CareersApply: MIN },
        }),
      ),
    ).toEqual([]);
    expect(ids(ok({ dueMs: { CareersMail: 31 * MIN } }))).toEqual(["claiming:CareersMail"]);
  });

  it("progress: a row due 2 h and no run finished in 2 h", () => {
    expect(
      ids(ok({ dueMs: { CareersApply: 130 * MIN }, endMs: { CareersApply: 10 * MIN } })),
    ).toEqual([]);
    expect(
      ids(ok({ dueMs: { CareersApply: 130 * MIN }, endMs: { CareersApply: 121 * MIN } })),
    ).toEqual(["progress:CareersApply"]);
    expect(ids(ok({ dueMs: { CareersDraft: 130 * MIN } }))).toEqual(["progress:CareersDraft"]);
  });

  it("skips claiming and progress while paused or the wren database is down", () => {
    const due = { CareersScan: 60 * MIN, CareersApply: 300 * MIN };
    expect(ids(ok({ paused: true, dueMs: due }))).toEqual([]);
    expect(ids(ok({ down: { wren: "timeout" }, dueMs: due }))).toEqual(["db:wren"]);
  });

  it("fails: 10 ends, 3 bad and 20% bad", () => {
    expect(ids(ok({ ends: runs("CareersDraft", 9, 5) }))).toEqual([]);
    expect(ids(ok({ ends: runs("CareersDraft", 10, 2) }))).toEqual([]);
    expect(ids(ok({ ends: runs("CareersDraft", 20, 3) }))).toEqual([]);
    expect(
      ids(ok({ ends: [...runs("CareersDraft", 10, 3), ...runs("CareersApply", 4, 4)] })),
    ).toEqual(["fails:CareersDraft"]);
  });

  it("site: at least 10 of the last 20 and half bad", () => {
    expect(ids(ok({ sites: [{ site: "lever", n: 9, bad: 9 }] }))).toEqual([]);
    expect(ids(ok({ sites: [{ site: "lever", n: 20, bad: 9 }] }))).toEqual([]);
    expect(ids(ok({ sites: [{ site: "icims", n: 20, bad: 18 }] }))).toEqual(["site:icims"]);
  });
});

describe("open checks", () => {
  it("site: an open site closes under 35%, not at 50%", () => {
    const open = { "site:workday": "m" };
    expect(ids({ ...ok({ sites: [{ site: "workday", n: 20, bad: 8 }] }) })).toEqual([]);
    expect([...evaluate(ok({ sites: [{ site: "workday", n: 20, bad: 8 }] }), open).keys()]).toEqual(
      ["site:workday"],
    );
    expect([...evaluate(ok({ sites: [{ site: "workday", n: 20, bad: 6 }] }), open).keys()]).toEqual(
      [],
    );
  });
  it("a skipped source keeps its open checks", () => {
    const open = {
      "site:icims": "a",
      "claiming:CareersScan": "b",
      "progress:CareersApply": "c",
      agent: "d",
    };
    expect([...evaluate(ok({ down: { careers: "x" } }), open).keys()].sort()).toEqual([
      "db:careers",
      "site:icims",
    ]);
    expect([...evaluate(ok({ paused: true }), open).keys()].sort()).toEqual([
      "claiming:CareersScan",
      "progress:CareersApply",
    ]);
    expect([...evaluate(ok({ down: { wren: "x" } }), open).keys()].sort()).toEqual([
      "claiming:CareersScan",
      "db:wren",
      "progress:CareersApply",
    ]);
  });
});

describe("badEnd", () => {
  it("exit 0 and 75 and agent stops are not failures", () => {
    expect(badEnd({ code: 0, signal: null, ended: null })).toBe(false);
    expect(badEnd({ code: 75, signal: null, ended: null })).toBe(false);
    expect(badEnd({ code: null, signal: "SIGTERM", ended: "paused" })).toBe(false);
  });
  it("other exits, signals and timeouts are", () => {
    expect(badEnd({ code: 1, signal: null, ended: null })).toBe(true);
    expect(badEnd({ code: null, signal: "SIGKILL", ended: null })).toBe(true);
    expect(badEnd({ code: null, signal: "SIGTERM", ended: "timeout" })).toBe(true);
  });
});

describe("changes and message", () => {
  it("posts once on open with a mention, once on close without", () => {
    const failing = new Map([["agent", "the host agent is silent"]]);
    const opened = changes({}, failing);
    expect(message(opened, "42")).toBe("<@42> Queue health: the host agent is silent");
    expect(message(changes({ agent: "the host agent is silent" }, failing), "42")).toBeNull();
    expect(message(changes({ agent: "the host agent is silent" }, new Map()), "42")).toBe(
      "Queue health OK again: the host agent is silent",
    );
  });
});
