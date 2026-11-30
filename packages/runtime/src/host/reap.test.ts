import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listProcs, readState, reapLeft, stillOurs, writeState } from "./reap.js";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("stillOurs", () => {
  const left = { pgid: 50, run: "r", start: "Mon Nov 30 10:00:00 2026", command: "node job.mjs" };
  it("a live leader must match its start and command", () => {
    const p = { pid: 50, pgid: 50, start: left.start, command: left.command };
    expect(stillOurs([left], [p])).toEqual([left]);
    expect(stillOurs([left], [{ ...p, start: "Mon Nov 30 11:00:00 2026" }])).toEqual([]);
    expect(stillOurs([left], [{ ...p, command: "zsh" }])).toEqual([]);
  });
  it("with the leader gone, its group's members are ours; no member, nothing", () => {
    expect(stillOurs([left], [{ pid: 51, pgid: 50, start: "x", command: "chrome" }])).toEqual([
      left,
    ]);
    expect(stillOurs([left], [{ pid: 51, pgid: 51, start: "x", command: "chrome" }])).toEqual([]);
  });
});

describe("reapLeft", () => {
  let dir = "";
  const kids: number[] = [];
  afterEach(() => {
    for (const pid of kids.splice(0))
      try {
        process.kill(-pid, "SIGKILL");
      } catch {}
    rmSync(dir, { recursive: true, force: true });
  });

  it("kills a dead agent's group; a reused pid is left alone", async () => {
    dir = mkdtempSync(join(tmpdir(), "reap-"));
    const state = join(dir, "runs.json");
    const start = () => {
      const c = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
      kids.push(c.pid as number);
      return c.pid as number;
    };
    const ours = start();
    const other = start();
    const ps = await listProcs();
    const me = ps.find((p) => p.pid === ours);
    const it2 = ps.find((p) => p.pid === other);
    expect(me?.pgid).toBe(ours);
    writeState(state, [
      { pgid: ours, run: "r1", start: me?.start ?? "", command: me?.command ?? "" },
      // the pid now names another process: its start differs
      { pgid: other, run: "r2", start: "Thu Jan  1 00:00:00 1970", command: it2?.command ?? "" },
    ]);
    const reaped = await reapLeft(state, listProcs, 2_000);
    expect(reaped.map((l) => l.run)).toEqual(["r1"]);
    await new Promise((r) => setTimeout(r, 100));
    expect(alive(ours)).toBe(false);
    expect(alive(other)).toBe(true);
    expect(readState(state)).toEqual([]);
  });
});
