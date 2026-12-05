/**
 * The host's feed file (designs/2026-12-02-queue-feed.md §2-3): `host.json` in the feeds folder,
 * written each agent turn. The autobrowse hub reads it: running or paused and why, runs per service.
 */
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Running } from "./admission.js";
import { writeJsonAtomic } from "./reap.js";

/** Fixed: no env override. Tests pass their own folder. */
export const FEEDS = join(homedir(), ".local/state/feeds");

/** One agent turn: claim long-poll 25 s plus the probe. Stale at 3×. */
const HOST_EVERY_SEC = 30;

export interface HostFeed {
  v: 1;
  source: "host";
  label: string;
  updatedAt: string;
  everySec: number;
  status: { state: "running" | "paused"; why: string | null };
  /** Run count per service; services with no run are left out. */
  runs: Record<string, number>;
  /** William's controls (controls.ts) and the queue's MB against the cap; absent before the first turn. */
  pause?: "soft" | "hard" | null;
  memMb?: number | null;
  usedMb?: number;
  /** 1-minute load average and the CPU gate's pause line (admission.ts loadLimit); auto or William's; auto's reason when low; auto's [low, high] lines. */
  load?: number;
  loadLimit?: number;
  loadAuto?: boolean;
  loadWhy?: string | null;
  loadBand?: [number, number] | null;
}

export type HostCpu = Required<
  Pick<HostFeed, "load" | "loadLimit" | "loadAuto" | "loadWhy" | "loadBand">
>;

export function hostFeed(
  state: HostFeed["status"]["state"],
  why: string | null,
  running: Pick<Running, "service">[],
  now = new Date(),
  ctl?: { pause: "soft" | "hard" | null; memMb: number | null; usedMb: number },
  cpu?: HostCpu,
): HostFeed {
  const runs: Record<string, number> = {};
  for (const r of running) runs[r.service] = (runs[r.service] ?? 0) + 1;
  return {
    v: 1,
    source: "host",
    label: "Host",
    updatedAt: now.toISOString(),
    everySec: HOST_EVERY_SEC,
    status: { state, why },
    runs,
    ...(ctl ?? {}),
    ...(cpu ?? {}),
  };
}

/** `mkdir -p`, then `<source>.json.tmp` + rename: the hub never reads half a file. */
export function writeFeed(dir: string, feed: HostFeed): void {
  mkdirSync(dir, { recursive: true });
  writeJsonAtomic(join(dir, `${feed.source}.json`), feed);
}
