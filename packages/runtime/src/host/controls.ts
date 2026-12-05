/**
 * William's controls for the host (designs/2026-12-02-queue-feed.md §6): `controls.json` next to
 * the agent's state file, written by the hub, read each turn. Not in the feeds folder: the hub
 * reads every file there as a feed.
 * - `pause`: soft = no claims, runs finish; hard = no claims, runs stop and go back unrun
 * - `memMb`: soft cap on the queue's memory (its runs' process trees); over it, no claims
 * - `load`: a fixed load limit; absent or null = auto (admission.ts autoStep)
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";

export interface Controls {
  pause: "soft" | "hard" | null;
  memMb: number | null;
  load: number | null;
}

/** Missing or unreadable: no pause, no cap, auto load. */
export function readControls(path: string): Controls {
  let v: Record<string, unknown> = {};
  try {
    v = JSON.parse(readFileSync(path, "utf8"));
  } catch {}
  const pause = v.pause === "soft" || v.pause === "hard" ? v.pause : null;
  const memMb = typeof v.memMb === "number" && v.memMb > 0 ? v.memMb : null;
  const load = typeof v.load === "number" && v.load > 0 ? v.load : null;
  return { pause, memMb, load };
}

export interface Rss {
  pid: number;
  ppid: number;
  kb: number;
}

export async function listRss(): Promise<Rss[]> {
  const { stdout } = await promisify(execFile)("ps", ["-A", "-o", "pid=,ppid=,rss="], {
    maxBuffer: 8 * 1024 * 1024,
  });
  return stdout.split("\n").flatMap((l) => {
    const [pid, ppid, kb] = l.trim().split(/\s+/).map(Number);
    return pid && ppid !== undefined && kb !== undefined ? [{ pid, ppid, kb }] : [];
  });
}

/** MB of the trees under `roots`, each process once. RSS: Chrome's shared pages count per process, so it reads high. */
export function treeMb(procs: Rss[], roots: number[]): number {
  const kids = new Map<number, number[]>();
  for (const p of procs) kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p.pid]);
  const kb = new Map(procs.map((p) => [p.pid, p.kb]));
  const seen = new Set<number>();
  const todo = [...roots];
  let sum = 0;
  while (todo.length) {
    const pid = todo.pop() as number;
    if (seen.has(pid)) continue;
    seen.add(pid);
    sum += kb.get(pid) ?? 0;
    todo.push(...(kids.get(pid) ?? []));
  }
  return Math.round(sum / 1024);
}
