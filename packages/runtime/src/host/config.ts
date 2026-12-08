/**
 * One host's config (designs/2026-11-30-shared-job-runtime.md, "High-level design"): the machine's
 * budget and a pool per pulled service. Job specs stay in the repo that owns the job.
 */
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

/** A run's peak: Chromes it opens, `claude` processes it runs. */
export interface Uses {
  chrome?: number;
  claude?: number;
}

export interface Pool {
  service: string;
  /** Runs at once. */
  size: number;
  /** The repo a job's `cwd` is relative to. */
  root: string;
  /** Job spec file, relative to `root`: job name → spec. */
  specs: string;
  /** Held per run from claim until its job's spec is read (`CommandRun`: capture opens a Chrome). */
  uses: Uses;
}

export interface HostConfig {
  door: string;
  /** Env file and key that hold the door token; read by the agent, never passed to a child. */
  token: { file: string; key: string };
  /**
   * `loadPerCore`: pause Chrome and claude pools at a load (load now + reserved starts) over this × cores (default 2.0);
   * `resumePerCore`: resume under this × cores (default 1.6). Between: keep the last state.
   * `lowPerCore`: auto load's low pause line, × cores (default 2.5; admission.ts autoStep).
   */
  budget: {
    chrome: number;
    claude: number;
    freePct: number;
    loadPerCore?: number;
    resumePerCore?: number;
    lowPerCore?: number;
    /** Start cost in run-queue threads (admission.ts LOAD_COST): base, per Chrome, per claude. */
    loadCost?: { base?: number; chrome?: number; claude?: number };
  };
  /** No keyboard or mouse for `afterSec`: the Chrome budget and these pool sizes apply. The memory floor still holds. */
  idle?: { afterSec: number; chrome: number; sizes: Record<string, number> };
  pools: Pool[];
  /** One log per job. */
  logs: string;
  /** Process groups of live runs, for the next start's reaping. */
  state: string;
}

export interface JobSpec {
  argv: string[];
  cwd?: string;
  env?: Record<string, string>;
  timeoutMin?: number;
  retry?: unknown;
  uses?: Uses;
}

const home = (p: string) => p.replace(/^~(?=\/|$)/, process.env.HOME ?? "~");

/** Paths in the file are relative to the file's folder; `~` is the home folder. */
export function readConfig(path: string): HostConfig {
  const at = dirname(path);
  const abs = (p: string) => (isAbsolute(home(p)) ? home(p) : resolve(at, p));
  const c = JSON.parse(readFileSync(path, "utf8")) as HostConfig;
  const names = new Set<string>();
  for (const p of c.pools) {
    if (names.has(p.service)) throw new Error(`pool ${p.service} twice`);
    names.add(p.service);
    if (!(p.size >= 1)) throw new Error(`pool ${p.service}: size under 1`);
  }
  for (const [s, n] of Object.entries(c.idle?.sizes ?? {})) {
    const p = c.pools.find((q) => q.service === s);
    if (!p) throw new Error(`idle: no pool ${s}`);
    if (!(n >= p.size)) throw new Error(`idle: ${s} under its pool size`);
  }
  const { loadPerCore = 2, resumePerCore = 1.6 } = c.budget;
  if (!(resumePerCore > 0 && resumePerCore <= loadPerCore))
    throw new Error("budget: resumePerCore must be over 0 and at most loadPerCore");
  if (c.idle && !(c.idle.chrome >= c.budget.chrome))
    throw new Error("idle: chrome under the budget");
  return {
    ...c,
    token: { ...c.token, file: abs(c.token.file) },
    pools: c.pools.map((p) => ({ ...p, root: abs(p.root) })),
    logs: abs(c.logs),
    state: abs(c.state),
  };
}

/** Read per run: an edit needs no restart. */
export function readSpecs(pool: Pool): Record<string, JobSpec> {
  return JSON.parse(readFileSync(resolve(pool.root, pool.specs), "utf8"));
}
