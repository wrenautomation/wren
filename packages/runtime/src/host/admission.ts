/**
 * Admission: how many runs of each pool the next claim may take. Live Chromes (any owner) plus
 * Chromes a running run declared but has not opened yet, against the budget; `claude` by
 * declared use only (William's own sessions are not jobs). Pure: the agent passes the probes in.
 * CPU gate first (designs/2026-12-02-queue-feed.md §1): over the load limit, no probe, Chrome and
 * claude pools capped to 0, `uses: {}` pools still claim (no memory check).
 * The gate reads load now (instantLoad, not the lagging 1-minute average) plus reservations: each
 * heavy run counts its start cost (loadCost) for RESERVE_MS, the gap before its load shows. Heavy
 * caps fit the headroom, so one claim cannot start a burst (12-08 01:33: load 7 → 131 in 2 min).
 * William's controls (controls.ts) beat both: a pause caps every pool to 0; the memory cap is one
 * more semaphore, in MB, each run charged the larger of its measured tree and its estimate.
 */
import type { HostConfig, Uses } from "./config.js";
import type { Controls } from "./controls.js";

/** `autobrowse load --json`. */
export interface Load {
  memory: { level: "ok" | "tight" | "critical"; freePct: number | null };
  browsers: Array<{ pid: number; dir: string; job: string | null }>;
  /** Seconds since the last keyboard or mouse input; absent when unknown. */
  idleSec?: number | null;
}

export interface Running {
  id: string;
  service: string;
  /** null until the spec is read. */
  job: string | null;
  uses: Uses;
  /** Measured MB of its process tree and its tagged Chromes; absent when not measured. */
  mb?: number;
  /** Claim time (ms): reserved load until RESERVE_MS after it. */
  at?: number;
}

/** A run's MB before it is measured: a young run's Chromes are not open yet (rough RSS). */
export const estMb = (u: Uses) => 150 + 700 * (u.chrome ?? 0) + 500 * (u.claude ?? 0);

/** The queue's MB against the cap. */
export const queueMb = (running: Running[]) =>
  running.reduce((n, r) => n + Math.max(r.mb ?? 0, estMb(r.uses)), 0);

/** `AUTOBROWSE_JOB` of a run: autobrowse tags each Chrome it launches with it. */
export const tagOf = (job: string, id: string) => `job:${job}/${id}`;

/** The gate's load (load now + reserved), core count, the gate's state this turn (`cpuPaused`), its pause line when not the config's. */
export interface Cpu {
  load1: number;
  cores: number;
  paused: boolean;
  limit?: number;
}

/**
 * Start cost in run-queue threads, by declared use: base for the job's own node process, per
 * Chrome, per claude session. 12-08 01:33: 7 heavy starts raised load now by ~52 in 10 s (~7 each,
 * node runner + Chrome + first page); a bare Chrome start alone is 0.2–0.6 cores. `budget.loadCost` overrides.
 */
export const LOAD_COST = { base: 1, chrome: 6, claude: 2 };
/** How long a start is reserved: load now lags a start by up to 10 s (5 s kernel tick + sample), the start ramps ~10 s. */
export const RESERVE_MS = 20_000;

/** A pool's start cost; `uses: {}` pools cost 0 (they claim under the gate as before). */
export function loadCost(b: HostConfig["budget"], u: Uses) {
  if (!(u.chrome ?? 0) && !(u.claude ?? 0)) return 0;
  const k = { ...LOAD_COST, ...b.loadCost };
  return k.base + k.chrome * (u.chrome ?? 0) + k.claude * (u.claude ?? 0);
}

/** Load reserved by runs claimed in the last RESERVE_MS. */
export const reservedLoad = (b: HostConfig["budget"], running: Running[], now: number) =>
  running.reduce(
    (n, r) => n + (r.at !== undefined && now - r.at < RESERVE_MS ? loadCost(b, r.uses) : 0),
    0,
  );

/**
 * Load now from two 1-minute averages: the kernel (Darwin and Linux) folds the run queue in every
 * 5 s as L1 = L0·e^(−5/60) + n·(1 − e^(−5/60)), so n = (L1 − L0·k) / (1 − k). `dtMs` rounds to 5 s ticks.
 */
export function instantLoad(l0: number, l1: number, dtMs: number) {
  const k = Math.exp(-(Math.max(1, Math.round(dtMs / 5000)) * 5) / 60);
  return Math.max(0, (l1 - l0 * k) / (1 - k));
}

/** Seconds of the gate's own average: one run-queue snapshot is noisy (23 then 4 on a busy Mac), 15 s still sees a burst in ~10 s. */
export const FAST_SEC = 15;

/** The gate's load now: a FAST_SEC average of the decoded snapshots, stepped per 5 s tick. */
export function fastLoad(prev: number, n: number, dtMs: number) {
  const w = Math.exp(-(Math.max(1, Math.round(dtMs / 5000)) * 5) / FAST_SEC);
  return prev * w + n * (1 - w);
}

const LOAD_PER_CORE = 2;
const RESUME_PER_CORE = 1.6;

/** Pause and resume loads for this many cores; `limit` (auto or William's) moves both, resume keeps its ratio. */
export function cpuLimits(b: HostConfig["budget"], cores: number, limit?: number) {
  const per = b.loadPerCore ?? LOAD_PER_CORE;
  const pause = limit ?? per * cores;
  return { pause, resume: (pause * (b.resumePerCore ?? RESUME_PER_CORE)) / per };
}

/** Pause over the limit, resume under the lower one, else keep `was`: the 1-minute average lags a claim burst. */
export function cpuPaused(
  b: HostConfig["budget"],
  load1: number,
  cores: number,
  was: boolean,
  limit?: number,
) {
  const { pause, resume } = cpuLimits(b, cores, limit);
  if (load1 > pause) return true;
  if (load1 < resume) return false;
  return was;
}

/**
 * Auto load (designs/2026-12-02-queue-feed.md §7): the pause line sits at the config's; load
 * crossing it `AUTO.trips` times in `AUTO.winMs` drops it to `lowPerCore` × cores, until load
 * stays under the high line for `AUTO.holdMs`. Keyed on load, not run time: run time mixes
 * no-work exits with full runs (designs/2026-12-04-queue-health.md), and load exists while paused.
 */
export const AUTO = { trips: 2, winMs: 15 * 60_000, holdMs: 30 * 60_000 };
const LOW_PER_CORE = 2.5;

export interface AutoLoad {
  low: boolean;
  /** load over the high line last turn: a crossing is a rise */
  over: boolean;
  /** crossings inside the window */
  trips: number[];
  /** last turn over the high line */
  hotAt: number;
}
export const AUTO_START: AutoLoad = { low: false, over: false, trips: [], hotAt: 0 };

export function autoStep(s: AutoLoad, load1: number, high: number, now: number): AutoLoad {
  const over = load1 > high;
  const trips = s.trips.filter((t) => now - t < AUTO.winMs);
  if (over && !s.over) trips.push(now);
  const hotAt = over ? now : s.hotAt;
  const low = s.low ? now - hotAt < AUTO.holdMs : trips.length >= AUTO.trips;
  return { low, over, trips, hotAt };
}

/** This turn's pause line: William's fixed one, else auto's high or low. */
export function loadLimit(
  b: HostConfig["budget"],
  cores: number,
  fixed: number | null,
  a: AutoLoad,
) {
  if (fixed) return fixed;
  const high = cpuLimits(b, cores).pause;
  return a.low ? Math.min(high, (b.lowPerCore ?? LOW_PER_CORE) * cores) : high;
}

export interface Admit {
  caps: Record<string, number>;
  /** Why nothing may be claimed, or why the host is paused; absent when a cap is over 0 and not paused. */
  why?: string;
  /** CPU gate or memory floor holds claims (`uses: {}` pools may still claim under the CPU gate). */
  paused: boolean;
  chromeFree: number;
  claudeFree: number;
  /** The idle budget and sizes applied. */
  away: boolean;
}

/** `load` is null while `cpu.paused` (no probe then) or when the probe failed. */
export function admit(
  c: HostConfig,
  running: Running[],
  load: Load | null,
  turn: number,
  cpu?: Cpu,
  ctl?: Controls,
): Admit {
  if (ctl?.pause)
    return {
      caps: Object.fromEntries(c.pools.map((p) => [p.service, 0])),
      why: ctl.pause === "hard" ? "paused by you: runs stopped" : "paused by you: runs finish",
      paused: true,
      chromeFree: 0,
      claudeFree: 0,
      away: false,
    };
  const mem = ctl?.memMb ? { cap: ctl.memMb, free: ctl.memMb - queueMb(running) } : null;
  if (cpu?.paused)
    return admitPaused(
      c,
      running,
      `Mac busy: load ${Math.round(cpu.load1)} (limit ${Math.round(cpuLimits(c.budget, cpu.cores, cpu.limit).pause)})`,
      mem,
    );
  if (!load) return admitPaused(c, running, "load probe failed", mem);
  let loadFree = cpu
    ? cpuLimits(c.budget, cpu.cores, cpu.limit).pause - cpu.load1
    : Number.POSITIVE_INFINITY;
  const live = load.browsers.length;
  const reserved = running.reduce((n, r) => {
    const own = r.job
      ? load.browsers.filter((b) => b.job === tagOf(r.job as string, r.id)).length
      : 0;
    return n + Math.max(0, (r.uses.chrome ?? 0) - own);
  }, 0);
  const away = !!c.idle && (load.idleSec ?? 0) >= c.idle.afterSec;
  let chromeFree = (away && c.idle ? c.idle.chrome : c.budget.chrome) - live - reserved;
  let claudeFree = c.budget.claude - running.reduce((n, r) => n + (r.uses.claude ?? 0), 0);
  const base = { chromeFree, claudeFree, away };
  const { level, freePct } = load.memory;
  if (level === "critical" || (freePct !== null && freePct < c.budget.freePct))
    return { caps: {}, why: `memory ${level}, ${freePct ?? "?"}% free`, paused: true, ...base };
  let memFree = mem?.free ?? Number.POSITIVE_INFINITY;
  const caps: Record<string, number> = {};
  const n = c.pools.length;
  // rotate who goes first, so one pool never starves the rest
  for (let i = 0; i < n; i++) {
    const p = c.pools[(turn + i) % n];
    if (!p) continue;
    const howMany = (free: number, cost = 0) =>
      cost > 0 ? Math.floor(Math.max(0, free) / cost) : Number.POSITIVE_INFINITY;
    const size = (away && c.idle?.sizes[p.service]) || p.size;
    const slots = size - running.filter((r) => r.service === p.service).length;
    const k = Math.max(
      0,
      Math.min(
        slots,
        howMany(chromeFree, p.uses.chrome),
        howMany(claudeFree, p.uses.claude),
        howMany(memFree, estMb(p.uses)),
        howMany(loadFree, loadCost(c.budget, p.uses)),
      ),
    );
    caps[p.service] = k;
    loadFree -= k * loadCost(c.budget, p.uses);
    chromeFree -= k * (p.uses.chrome ?? 0);
    claudeFree -= k * (p.uses.claude ?? 0);
    memFree -= k * estMb(p.uses);
  }
  if (mem && mem.free < estMb({})) return { caps, why: memWhy(mem), paused: true, ...base };
  const any = Object.values(caps).some((k) => k > 0);
  const room = (n: number, what: string) =>
    n < 0 ? `${-n} ${what} over budget` : `${n} ${what} free`;
  const cpuRoom = cpu
    ? `, load ${Math.round(cpu.load1)} of ${Math.round(cpuLimits(c.budget, cpu.cores, cpu.limit).pause)}`
    : "";
  return {
    caps,
    ...(any
      ? {}
      : {
          why: `full: ${room(base.chromeFree, "Chrome")}, ${room(base.claudeFree, "claude")}${cpuRoom}`,
        }),
    paused: false,
    ...base,
  };
}

const memWhy = (m: { cap: number; free: number }) =>
  `queue memory ${m.cap - m.free} of ${m.cap} MB`;

/** No probe: Chromes unknown, so Chrome and claude pools get 0; `uses: {}` pools take their free slots. */
function admitPaused(
  c: HostConfig,
  running: Running[],
  why: string,
  mem: { cap: number; free: number } | null,
): Admit {
  const caps: Record<string, number> = {};
  let memFree = mem?.free ?? Number.POSITIVE_INFINITY;
  for (const p of c.pools) {
    const heavy = (p.uses.chrome ?? 0) > 0 || (p.uses.claude ?? 0) > 0;
    const slots = p.size - running.filter((r) => r.service === p.service).length;
    const k = heavy ? 0 : Math.max(0, Math.min(slots, Math.floor(memFree / estMb(p.uses))));
    caps[p.service] = k;
    memFree -= k * estMb(p.uses);
  }
  return {
    caps,
    why: mem && mem.free < estMb({}) ? `${why}; ${memWhy(mem)}` : why,
    paused: true,
    chromeFree: 0,
    claudeFree: c.budget.claude - running.reduce((n, r) => n + (r.uses.claude ?? 0), 0),
    away: false,
  };
}
