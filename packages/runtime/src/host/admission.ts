/**
 * Admission: how many runs of each pool the next claim may take. Live Chromes (any owner) plus
 * Chromes a running run declared but has not opened yet, against the budget; `claude` by
 * declared use only (William's own sessions are not jobs). Pure: the agent passes the probes in.
 */
import type { HostConfig, Uses } from "./config.js";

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
}

/** `AUTOBROWSE_JOB` of a run: autobrowse tags each Chrome it launches with it. */
export const tagOf = (job: string, id: string) => `job:${job}/${id}`;

export interface Admit {
  caps: Record<string, number>;
  /** Why nothing may be claimed; absent when a cap is over 0. */
  why?: string;
  chromeFree: number;
  claudeFree: number;
  /** The idle budget and sizes applied. */
  away: boolean;
}

export function admit(c: HostConfig, running: Running[], load: Load, turn: number): Admit {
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
    return { caps: {}, why: `memory ${level}, ${freePct ?? "?"}% free`, ...base };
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
      Math.min(slots, howMany(chromeFree, p.uses.chrome), howMany(claudeFree, p.uses.claude)),
    );
    caps[p.service] = k;
    chromeFree -= k * (p.uses.chrome ?? 0);
    claudeFree -= k * (p.uses.claude ?? 0);
  }
  const any = Object.values(caps).some((k) => k > 0);
  const room = (n: number, what: string) =>
    n < 0 ? `${-n} ${what} over budget` : `${n} ${what} free`;
  return {
    caps,
    ...(any
      ? {}
      : { why: `full: ${room(base.chromeFree, "Chrome")}, ${room(base.claudeFree, "claude")}` }),
    ...base,
  };
}
