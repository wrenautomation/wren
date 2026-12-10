/**
 * The host agent (designs/2026-11-30-shared-job-runtime.md, phase 2): one process per machine.
 * Claims runs of its pools over the door's /rt routes within the host's budget, runs each job's
 * argv in its own process group, renews the lease, finishes. Replaced scripts/command-run.mjs (11-30).
 * - lost lease (409 or 403 on renew), cancel, timeout or agent stop: the job's group dies
 * - a failed exit retries on the job's `retry`, then the row is a dead letter
 * - exit 65 ends it (known), 75 backs off (glitch, no strike), any other failure is unknown; tail
 *   lines `job:fingerprint <text>` and `job:retry-after <s>` (or the old `wren:` prefix) go up too (`failureOf`)
 * - a dead agent's groups are reaped at the next start (reap.ts)
 * Probes, the door and spawn come in as arguments: the bin wires them, tests fake them.
 */
import { type ChildProcess, spawn as nodeSpawn } from "node:child_process";
import { appendFileSync, mkdirSync, unwatchFile, watchFile } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  AUTO_START,
  admit,
  autoStep,
  cpuLimits,
  cpuPaused,
  fastLoad,
  instantLoad,
  type Load,
  loadLimit,
  queueMb,
  type Running,
  reservedLoad,
  tagOf,
} from "./admission.js";
import { type HostConfig, type JobSpec, type Pool, readSpecs } from "./config.js";
import { type Controls, listRss, type Rss, readControls, treeMb } from "./controls.js";
import { type HostCpu, type HostFeed, hostFeed, writeFeed } from "./feed.js";
import { type Left, listProcs, type Proc, reapLeft, writeState } from "./reap.js";

export interface DoorReply {
  status: number;
  json: Record<string, unknown>;
}
export type Door = (path: string, body: unknown, signal?: AbortSignal) => Promise<DoorReply>;

export interface Call {
  id: string;
  attempt: number;
  service: string;
  handler: string;
  input: string;
}

export interface AgentDeps {
  config: HostConfig;
  door: Door;
  /** `autobrowse load --json`; skipped while the CPU gate holds. */
  load: () => Promise<Load>;
  /** 1-minute load average and core count (`os.loadavg`, `os.cpus`). */
  cpu: () => { load1: number; cores: number };
  /** Feeds folder: `host.json` each turn (feed.ts `FEEDS`). */
  feeds: string;
  /** The door token: kept out of every child's env. */
  token: string;
  /** The agent's own env, the base of a child's. */
  env?: NodeJS.ProcessEnv;
  specs?: (pool: Pool) => Record<string, JobSpec>;
  spawn?: typeof nodeSpawn;
  /** controls.json beside `config.state` (controls.ts); tests fake it. */
  controls?: () => Controls;
  /** `ps` pid, ppid, rss: for the memory cap. */
  rss?: () => Promise<Rss[]>;
  procs?: () => Promise<Proc[]>;
  say?: (m: string, o?: Record<string, unknown>) => void;
  renewMs?: number;
  killGraceMs?: number;
  /** Claim long-poll. */
  waitMs?: number;
  /** Claim poll while a pool waits on the budget. */
  shortWaitMs?: number;
  /** Pause between looks while full. */
  idleMs?: number;
  /** Load sample: load now is decoded on each change of the 1-minute average (admission.ts instantLoad). */
  sampleMs?: number;
  build?: string;
}

const TAIL = 8_000;
/** Names that may hold a door token; never passed down. */
const TOKEN_NAMES = ["WREN_MAC_TOKEN", "WREN_API_TOKEN", "WREN_CAREERS_TOKEN"];

/** A child's env: the agent's, the spec's, the run's names; no door token under any name. */
export function childEnv(
  base: NodeJS.ProcessEnv,
  spec: JobSpec,
  run: Record<string, string>,
  token: string,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, ...(spec.env ?? {}), ...run };
  for (const k of Object.keys(env)) if (TOKEN_NAMES.includes(k) || env[k] === token) delete env[k];
  return env;
}

/** The spec's own attempt cap, when it sets one (the server default applies otherwise). */
export function maxAttempts(retry: unknown): number | undefined {
  const n = (retry as { maxAttempts?: unknown } | undefined)?.maxAttempts;
  return typeof n === "number" && n >= 1 ? n : undefined;
}

/** `EX_DATAERR`: a known outcome, ends now. `EX_TEMPFAIL`: a short glitch, backoff, no strike. */
const EXIT_KNOWN = 65;
const EXIT_GLITCH = 75;

/**
 * A failed run's finish body (designs/2026-12-01-subject-dead-letters.md): class by exit code
 * (timeout or signal: unknown), the last `job:` / `wren:` lines of the tail, the last other line as message,
 * the last 30 other lines (scrubbed) as `error.tail`: the cause of a crash sits above its last line.
 */
const SECRET_AFTER =
  /\b(bearer|token|password|passwd|secret|api[_-]?key|authorization)(["']?\s*[:=]\s*["']?|\s+)(?:bearer\s+)?[^\s"',]+/gi;
/** Values after a secret's name, and long opaque runs (tokens, keys), become `***`. */
export const scrub = (s: string) =>
  s.replace(SECRET_AFTER, "$1$2***").replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, "***");

export function failureOf(
  code: number | null,
  signal: string | null,
  timedOut: boolean,
  tail: string,
): Record<string, unknown> {
  let fingerprint: string | undefined;
  let retryAfterMs: number | undefined;
  const plain: string[] = [];
  for (const line of tail.split("\n")) {
    const m = /^(?:job|wren):(fingerprint|retry-after)\s+(.+?)\s*$/.exec(line.trim());
    if (!m) {
      if (line.trim()) plain.push(line.trim());
    } else if (m[1] === "fingerprint") fingerprint = m[2];
    else {
      const sec = Number(m[2]);
      if (Number.isFinite(sec) && sec >= 0) retryAfterMs = Math.round(sec * 1000);
    }
  }
  const what = timedOut ? "timed out" : `exit ${code ?? signal}`;
  const error = {
    message: `${what}: ${plain.at(-1) ?? ""}`.slice(0, 500),
    ...(plain.length > 1 ? { tail: scrub(plain.slice(-30).join("\n")) } : {}),
  };
  const cls = timedOut
    ? "unknown"
    : code === EXIT_KNOWN
      ? "known"
      : code === EXIT_GLITCH
        ? "glitch"
        : "unknown";
  if (cls === "known") return { error, terminal: true, class: cls };
  return {
    error,
    class: cls,
    ...(fingerprint && cls === "unknown" ? { fingerprint } : {}),
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Agent {
  /** Resolves once the agent stopped and every child exited. */
  done: Promise<void>;
  stop(): void;
  running(): Running[];
}

export function startAgent(d: AgentDeps): Agent {
  const c = d.config;
  const say =
    d.say ??
    ((m, o = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), m, ...o })));
  const spawn = d.spawn ?? nodeSpawn;
  const specsOf = d.specs ?? readSpecs;
  const procs = d.procs ?? listProcs;
  const renewMs = d.renewMs ?? 15_000;
  const graceMs = d.killGraceMs ?? 10_000;
  const pools = new Map(c.pools.map((p) => [p.service, p]));
  mkdirSync(c.logs, { recursive: true });
  mkdirSync(dirname(c.state), { recursive: true });

  const runs = new Map<string, Running & { slot: number; child?: ChildProcess; left?: Left }>();
  const stops = new Map<string, (why: "agent stops" | "paused") => void>();
  const ctlPath = join(dirname(c.state), "controls.json");
  const controls = d.controls ?? (() => readControls(ctlPath));
  // a pause lands mid-poll: wake the loop, drop the claim (the door gives its rows back)
  let claimNow: AbortController | null = null;
  watchFile(ctlPath, { interval: 2_000 }, () => {
    claimNow?.abort();
    wake();
  });
  // load now: run queue decoded at each kernel update of load1, averaged over FAST_SEC; over the pause line, an open claim drops
  let last = { at: Date.now(), load1: d.cpu().load1 };
  let now = last.load1;
  let pauseAt = Number.POSITIVE_INFINITY;
  const gateLoad = () => now + reservedLoad(c.budget, [...runs.values()], Date.now());
  const sampler = setInterval(() => {
    const s = { at: Date.now(), load1: d.cpu().load1 };
    if (s.load1 === last.load1) return;
    now = fastLoad(now, instantLoad(last.load1, s.load1, s.at - last.at), s.at - last.at);
    last = s;
    if (claimNow && gateLoad() > pauseAt) {
      claimNow.abort();
      wake();
    }
  }, d.sampleMs ?? 1_000);
  sampler.unref?.();
  let stopping = false;
  const claimAbort = new AbortController();
  let wake: () => void = () => {};
  const woken = (ms: number) =>
    new Promise<void>((r) => {
      const t = setTimeout(r, ms);
      wake = () => {
        clearTimeout(t);
        r();
      };
    });
  const saveState = () =>
    writeState(
      c.state,
      [...runs.values()].flatMap((r) => (r.left ? [r.left] : [])),
    );

  async function finish(call: Call, body: Record<string, unknown>) {
    for (let i = 0; i < 5; i++) {
      try {
        const r = await d.door("/rt/finish", { id: call.id, attempt: call.attempt, ...body });
        if (r.status === 200 || r.status === 409) return;
        if (r.status === 403) return say("finish refused: run lost", { id: call.id });
      } catch {}
      await sleep(5_000 * (i + 1));
    }
    say("finish lost; the lease lapses and the run starts again", { id: call.id });
  }

  const killing: Promise<void>[] = [];
  const groupAlive = (pid: number) => {
    try {
      process.kill(-pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  /** TERM, then KILL after the grace unless the group is gone; `done` waits for it. */
  function killGroup(pid: number) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {}
    killing.push(
      (async () => {
        const end = Date.now() + graceMs;
        while (groupAlive(pid) && Date.now() < end) await sleep(100);
        try {
          process.kill(-pid, "SIGKILL");
        } catch {}
      })(),
    );
  }

  async function run(call: Call): Promise<void> {
    const pool = pools.get(call.service);
    if (!pool)
      return finish(call, {
        error: { message: `no pool for ${call.service}`, code: 404 },
        terminal: true,
      });
    const raw = Buffer.from(call.input, "base64");
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(raw.toString() || "{}");
    } catch {}
    const job = String(input.job ?? call.service);
    const used = new Set(
      [...runs.values()].filter((r) => r.service === pool.service).map((r) => r.slot),
    );
    let slot = 1;
    while (used.has(slot)) slot++;
    const me: Running & { slot: number; child?: ChildProcess; left?: Left } = {
      id: call.id,
      service: call.service,
      job: null,
      uses: pool.uses,
      at: Date.now(),
      slot,
    };
    runs.set(call.id, me);
    try {
      let spec: JobSpec | undefined;
      try {
        const all = specsOf(pool);
        spec = Object.hasOwn(all, job) ? all[job] : undefined;
      } catch (e) {
        say("specs unreadable", { pool: pool.service, err: String(e) });
      }
      if (!spec) {
        say("no command", { job, id: call.id });
        return await finish(call, {
          error: { message: `no command for job "${job}" on this host`, code: 404 },
          terminal: true,
        });
      }
      me.job = job;
      me.uses = spec.uses ?? pool.uses; // undeclared: the pool's
      await exec(call, pool, job, spec, input, raw, me);
    } finally {
      runs.delete(call.id);
      saveState();
      wake();
    }
  }

  async function exec(
    call: Call,
    pool: Pool,
    job: string,
    spec: JobSpec,
    input: Record<string, unknown>,
    raw: Buffer,
    me: { slot: number; child?: ChildProcess; left?: Left },
  ) {
    const log = join(c.logs, `${job}.log`);
    const write = (s: string) => appendFileSync(log, s);
    write(
      `\n== ${new Date().toISOString()} run ${call.id} attempt ${call.attempt} slot ${me.slot} tick ${input.tick ?? "-"}\n`,
    );
    const t0 = Date.now();
    let tail = "";
    let ended: null | "lost" | "cancel" | "timeout" | "agent stops" | "paused" = null;
    const [cmd = "", ...args] = spec.argv;
    const env = childEnv(
      d.env ?? process.env,
      spec,
      {
        AUTOBROWSE_JOB: tagOf(job, call.id),
        // the hub's topic filter: the pool's repo (careers, wren, …)
        AUTOBROWSE_TOPIC: basename(pool.root),
        JOB: job,
        JOB_RUN: call.id,
        JOB_SLOT: String(me.slot),
        JOB_ATTEMPT: String(call.attempt),
        // the job's last attempt can leave its own record (careers: posting → needs-human)
        ...(maxAttempts(spec.retry) ? { JOB_MAX_ATTEMPTS: String(maxAttempts(spec.retry)) } : {}),
        // schedule ticks only (schedules.ts); a `jobs run` has neither
        ...(input.every ? { JOB_EVERY: String(input.every) } : {}),
        ...(input.next ? { JOB_NEXT: String(input.next) } : {}),
      },
      d.token,
    );
    const child = spawn(cmd, args, {
      cwd: resolve(pool.root, spec.cwd ?? "."),
      env,
      detached: true, // own process group: a kill reaches the job's children too
      stdio: ["pipe", "pipe", "pipe"],
    });
    me.child = child;
    // the run's input on stdin; a job that reads none ignores it
    child.stdin?.on("error", () => {});
    child.stdin?.end(raw);
    const take = (b: Buffer) => {
      const s = b.toString();
      write(s);
      tail = (tail + s).slice(-TAIL);
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    const stop = (why: NonNullable<typeof ended>) => {
      if (ended) return;
      ended = why;
      say("stopping", { job, id: call.id, why });
      if (child.pid) killGroup(child.pid);
    };
    stops.set(call.id, stop);
    if (stopping) stop("agent stops");
    say("start", {
      job,
      id: call.id,
      attempt: call.attempt,
      slot: me.slot,
      pid: child.pid,
      load1: Math.round(d.cpu().load1 * 10) / 10,
    });
    if (child.pid) {
      const pid = child.pid;
      procs()
        .then((ps) => {
          const p = ps.find((x) => x.pid === pid);
          if (p && !child.exitCode && child.signalCode === null) {
            me.left = { pgid: pid, run: call.id, start: p.start, command: p.command };
            saveState();
          }
        })
        .catch(() => {});
    }
    const renew = setInterval(async () => {
      try {
        const r = await d.door("/rt/renew", { id: call.id, attempt: call.attempt });
        if (r.status === 409 || r.status === 403) stop("lost");
        else if (r.json.cancel) stop("cancel");
      } catch {} // door away: the next renew's 409 says whether the lease lapsed
    }, renewMs);
    const limit = setTimeout(() => stop("timeout"), (spec.timeoutMin ?? 60) * 60_000);
    const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((r) => {
      child.on("error", (e) => {
        take(Buffer.from(String(e)));
        r([127, null]);
      });
      child.on("exit", (cd, s) => r([cd, s]));
    });
    clearInterval(renew);
    clearTimeout(limit);
    stops.delete(call.id);
    const ms = Date.now() - t0;
    write(`== exit ${code ?? signal} in ${Math.round(ms / 1000)} s${ended ? ` (${ended})` : ""}\n`);
    say("end", { job, id: call.id, code, signal, ms, ended });
    if (ended === "lost" || ended === "agent stops") return; // the row is another claim's now
    if (ended === "paused") {
      // back to pending, no failure counted
      await d.door("/rt/release", { id: call.id, attempt: call.attempt }).catch(() => {});
      return;
    }
    if (ended === "cancel")
      return finish(call, { error: { message: "cancelled", code: 409 }, terminal: true });
    if (code === 0 && !ended)
      return finish(call, {
        value: Buffer.from(JSON.stringify({ exit: 0, ms, tail })).toString("base64"),
      });
    const failed = failureOf(code, signal, ended === "timeout", tail);
    return finish(call, failed.terminal ? failed : { ...failed, retry: spec.retry });
  }

  /** Each turn: a failed write is logged once per error, never stops claims. */
  let feedErr = "";
  const feed = (
    state: HostFeed["status"]["state"],
    why: string | null,
    ctl?: Controls,
    cpu?: HostCpu,
  ) => {
    try {
      const all = [...runs.values()];
      writeFeed(
        d.feeds,
        hostFeed(state, why, all, new Date(), ctl && { ...ctl, usedMb: queueMb(all) }, cpu),
      );
      feedErr = "";
    } catch (e) {
      if (String(e) !== feedErr) say("feed write failed", { err: String(e) });
      feedErr = String(e);
    }
  };

  async function main() {
    const reaped = await reapLeft(c.state, procs, Math.min(graceMs, 5_000)).catch((e) => {
      say("reap failed", { err: String(e) });
      return [];
    });
    if (reaped.length) say("reaped", { runs: reaped.map((l) => l.run) });
    while (!stopping) {
      try {
        const r = await d.door("/rt/register", {
          services: c.pools.map((p) => ({ name: p.service, handlers: [{ name: "run" }] })),
        });
        if (r.status === 200) break;
        say("register refused", { status: r.status, body: r.json });
      } catch (e) {
        say("register failed", { err: String(e) });
      }
      await woken(10_000);
    }
    if (stopping) return;
    say("ready", { door: c.door, build: d.build ?? "dev", pools: c.pools.map((p) => p.service) });
    const active = new Set<Promise<void>>();
    let turn = 0;
    let lastWhy = "";
    let wasAway = false;
    let paused = false;
    let held: Controls["pause"] = null;
    let auto = AUTO_START;
    while (!stopping) {
      const ctl = controls();
      if (ctl.pause !== held) say(ctl.pause ? `paused by you: ${ctl.pause}` : "resumed by you");
      held = ctl.pause;
      if (ctl.pause === "hard") for (const s of stops.values()) s("paused");
      const { load1: avg1, cores } = d.cpu();
      const load1 = gateLoad();
      const wasLow = auto.low;
      auto = autoStep(auto, avg1, cpuLimits(c.budget, cores).pause, Date.now());
      const limit = loadLimit(c.budget, cores, ctl.load, auto);
      pauseAt = cpuLimits(c.budget, cores, limit).pause;
      if (!ctl.load && auto.low !== wasLow)
        say(auto.low ? "auto load: low" : "auto load: high", { load1, limit });
      const was: boolean = paused;
      paused = cpuPaused(c.budget, load1, cores, paused, limit);
      if (paused !== was)
        say(paused ? "paused: Mac busy" : "resumed", {
          load1,
          ...cpuLimits(c.budget, cores, limit),
        });
      let load: Load | null = null;
      if (!paused && !ctl.pause)
        try {
          load = await d.load();
        } catch (e) {
          // Chromes unknown: only `uses: {}` pools claim, as under the CPU gate
          say("load probe failed: light pools only", { err: String(e) });
        }
      if (ctl.memMb && runs.size) {
        const rss = await (d.rss ?? listRss)().catch(() => null);
        for (const r of runs.values()) {
          const pid = r.child?.pid;
          if (!rss || !pid) continue;
          const tag = r.job ? tagOf(r.job, r.id) : null;
          const chromes = (load?.browsers ?? []).filter((b) => b.job === tag).map((b) => b.pid);
          r.mb = treeMb(rss, [pid, ...chromes]);
        }
      }
      const a = admit(c, [...runs.values()], load, turn++, { load1, cores, paused, limit }, ctl);
      const high = Math.round(cpuLimits(c.budget, cores).pause);
      feed(a.paused ? "paused" : "running", a.why ?? null, ctl, {
        load: Math.round(load1 * 10) / 10,
        loadLimit: Math.round(limit),
        loadAuto: !ctl.load,
        loadWhy:
          !ctl.load && auto.low
            ? `Load passed ${high} twice. Limit ${Math.round(limit)} until it stays under ${high} for 30 min.`
            : null,
        loadBand: ctl.load
          ? null
          : [Math.round(loadLimit(c.budget, cores, null, { ...auto, low: true })), high],
      });
      if (load) {
        if (a.away !== wasAway)
          say(a.away ? "idle budget on" : "idle budget off", { idleSec: load.idleSec });
        wasAway = a.away;
      }
      const services = Object.keys(a.caps).filter((s) => (a.caps[s] ?? 0) > 0);
      if (!services.length) {
        // the CPU gate logs on change only: its load number moves each turn
        if (!paused && a.why !== lastWhy) say("waiting", { why: a.why });
        lastWhy = a.why ?? "";
        await woken(d.idleMs ?? 10_000);
        continue;
      }
      lastWhy = "";
      const caps = Object.fromEntries(services.map((s) => [s, a.caps[s] as number]));
      // a pool capped to 0 by the budget is not in this claim: look again soon, not after a long poll
      const starved = c.pools.some(
        (p) =>
          (a.caps[p.service] ?? 0) === 0 &&
          [...runs.values()].filter((r) => r.service === p.service).length < p.size,
      );
      let calls: Call[] = [];
      const ac = new AbortController();
      claimNow = ac;
      try {
        const r = await d.door(
          "/rt/claim",
          {
            services,
            caps,
            max: Object.values(caps).reduce((n, k) => n + k, 0),
            waitMs: starved ? (d.shortWaitMs ?? 5_000) : (d.waitMs ?? 25_000),
          },
          AbortSignal.any([claimAbort.signal, ac.signal]),
        );
        if (r.status !== 200) throw new Error(`claim ${r.status}`);
        calls = (r.json.calls as Call[] | undefined) ?? [];
      } catch (e) {
        if (stopping) break;
        if (ac.signal.aborted) continue; // controls changed mid-poll
        say("claim failed", { err: String(e) });
        await woken(5_000);
        continue;
      }
      if (calls.length)
        say("claimed", {
          ids: calls.map((x) => x.id),
          caps,
          chromeFree: a.chromeFree,
          claudeFree: a.claudeFree,
          freePct: load?.memory.freePct ?? null,
          load1,
          avg1: Math.round(d.cpu().load1 * 10) / 10,
        });
      for (const call of calls) {
        const p: Promise<void> = run(call)
          .catch((e) => say("run failed", { id: call.id, err: String(e) }))
          .finally(() => active.delete(p));
        active.add(p);
      }
    }
    await Promise.all(active);
  }

  const done = main().then(() => Promise.all(killing).then(() => {}));
  return {
    done,
    stop() {
      if (stopping) return;
      stopping = true;
      unwatchFile(ctlPath);
      clearInterval(sampler);
      claimAbort.abort();
      wake();
      for (const s of stops.values()) s("agent stops");
    },
    running: () =>
      [...runs.values()].map(({ id, service, job, uses }) => ({ id, service, job, uses })),
  };
}
