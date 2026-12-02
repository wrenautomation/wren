/**
 * Runs left by a dead agent keep running and hold their Chromes. The agent writes each run's
 * process group to a state file; the next start kills those groups before its first claim.
 * A pid can be reused: the group leader must still match its start time and command.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

export interface Left {
  pgid: number;
  run: string;
  /** `ps` lstart of the leader. */
  start: string;
  command: string;
}

export interface Proc {
  pid: number;
  pgid: number;
  start: string;
  command: string;
}

export function readState(path: string): Left[] {
  if (!existsSync(path)) return [];
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Left[];
  } catch {
    return [];
  }
}

/** tmp + rename: a reader never sees half a file. */
export function writeJsonAtomic(path: string, value: unknown): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
}

export function writeState(path: string, left: Left[]): void {
  writeJsonAtomic(path, left);
}

/** Every process with its group, start time and command. */
export async function listProcs(): Promise<Proc[]> {
  const { stdout } = await promisify(execFile)("ps", ["-A", "-o", "pid=,pgid=,lstart=,command="], {
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, LC_ALL: "C" },
  });
  const out: Proc[] = [];
  for (const line of stdout.split("\n")) {
    // lstart: `Mon Nov 30 10:40:15 2026`
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/.exec(line);
    if (m)
      out.push({
        pid: Number(m[1]),
        pgid: Number(m[2]),
        start: (m[3] ?? "").replace(/\s+/g, " "),
        command: m[4] ?? "",
      });
  }
  return out;
}

/**
 * Groups of `left` still ours. A live leader must match; with the leader gone, members of its
 * group are ours (a pid is not reused while its group lives).
 */
export function stillOurs(left: Left[], procs: Proc[]): Left[] {
  return left.filter((l) => {
    const leader = procs.find((p) => p.pid === l.pgid);
    if (leader) return leader.start === l.start && leader.command === l.command;
    return procs.some((p) => p.pgid === l.pgid);
  });
}

const alive = (pgid: number) => {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Kills the groups still ours (TERM, KILL after `graceMs`), then empties the state file. */
export async function reapLeft(
  path: string,
  procs: () => Promise<Proc[]> = listProcs,
  graceMs = 5_000,
): Promise<Left[]> {
  const ours = stillOurs(readState(path), await procs());
  for (const l of ours)
    try {
      process.kill(-l.pgid, "SIGTERM");
    } catch {}
  const end = Date.now() + graceMs;
  while (ours.some((l) => alive(l.pgid)) && Date.now() < end)
    await new Promise((r) => setTimeout(r, 100));
  for (const l of ours)
    try {
      process.kill(-l.pgid, "SIGKILL");
    } catch {}
  writeState(path, []);
  return ours;
}
