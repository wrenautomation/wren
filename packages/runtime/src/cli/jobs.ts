/**
 * The runtime's `jobs` commands (wren designs/2026-11-30-shared-job-runtime.md): schedules, runs,
 * traces, the event stream, services and their namespaces, and the pauses the runtime itself reads
 * (a namespace or its service: held at claim; a schedule: ticks skipped). A namespace that pauses
 * its own way (wren: loops, units, launchd, desk calls) adds its names on top, as `wren jobs` does.
 * Its own export, so commander stays out of the Lambda.
 */
import type { Command } from "commander";
import postgres from "postgres";
import type { RunEvent } from "../pg/events.js";
import { listServices, putService } from "../pg/namespaces.js";
import { durationMs, openPauses, type PauseRow } from "../pg/pauses.js";
import {
  dropSchedule,
  listSchedules,
  putSchedule,
  runScheduleNow,
  type ScheduleView,
} from "../pg/schedules.js";
import { isRunId, jobRuns, type RunTrace, type TraceRun, traceRun } from "../pg/trace.js";

type Sql = postgres.Sql;

export interface JobsContext {
  databaseUrl: string;
  /** The door's base URL and auth headers (`watch`). */
  door: () => { url: string; headers?: Record<string, string> };
  /** Who a pause names: an email, or `cli`. */
  by: string;
  /** Namespaces that pause their own way; their names are the caller's to handle. */
  ownWay: readonly string[];
}

/** Extra trace sections from the caller (wren: the Mac's job log, live browsers). */
export interface TraceExtras {
  run?: (t: RunTrace) => { json: Record<string, unknown>; lines: string[] };
  job?: (job: string) => { json: Record<string, unknown>; lines: string[] };
}

/** One short-lived connection per command. */
export async function withRt<T>(ctx: JobsContext, fn: (s: Sql) => Promise<T>): Promise<T> {
  const s = postgres(ctx.databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await fn(s);
  } finally {
    await s.end({ timeout: 5 });
  }
}

export const when = (at: string | null) => (at ? at.slice(0, 16).replace("T", " ") : "-");
export const untilText = (u: string) => (u === "infinity" ? "until resumed" : `until ${when(u)}`);
export const heldLine = (p: PauseRow) => `held by ${p.held_by} ${untilText(p.until)}: ${p.why}`;
const clock = (d: Date | null) => (d ? d.toISOString().slice(0, 19).replace("T", " ") : "-");
const target = (r: TraceRun) => `${r.service}${r.key ? `/${r.key}` : ""}/${r.handler}`;
const failText = (e: unknown) =>
  e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";

/**
 * What the runtime does with a pause on `job`: `claim` (a namespace outside `ownWay`, or one of
 * its services: runs wait at claim), `schedule` (its ticks are skipped), or null (not the runtime's).
 */
export async function pauseKind(
  sql: Sql,
  job: string,
  ownWay: readonly string[],
): Promise<"claim" | "schedule" | null> {
  const held = (await listServices(sql)).some(
    (r) => !ownWay.includes(r.namespace) && (r.namespace === job || r.service === job),
  );
  if (held) return "claim";
  return (await listSchedules(sql)).some((s) => s.name === job) ? "schedule" : null;
}

/** The runtime's part of the job list: schedules (each with its pause) and claim-held names. */
export async function runtimeJobs(ctx: JobsContext) {
  return withRt(ctx, async (s) => {
    const [pauses, schedules, services] = await Promise.all([
      openPauses(s),
      listSchedules(s),
      listServices(s),
    ]);
    const claimHeld = (p: PauseRow) =>
      services.some(
        (r) => !ctx.ownWay.includes(r.namespace) && (r.namespace === p.job || r.service === p.job),
      );
    return {
      pauses,
      schedules: schedules.map((x) => ({
        ...x,
        held: pauses.find((p) => p.job === x.name || p.job === x.service) ?? null,
      })),
      claim: pauses.filter(claimHeld),
    };
  });
}

export function printRuntimeJobs(rows: {
  schedules: (ScheduleView & { held: PauseRow | null })[];
  claim: PauseRow[];
}): void {
  if (rows.schedules.length) {
    console.log("Schedules (the box makes runs; a pulling worker claims them)");
    for (const x of rows.schedules) {
      const last = x.last_run
        ? `last ${x.last_run.status} ${when(x.last_run.at.toISOString())}${x.last_run.error ? `: ${x.last_run.error}` : ""}`
        : "no run yet";
      console.log(
        `  ${(x.held ? "held" : "live").padEnd(7)} ${x.name}  ${x.cron} ${x.tz}  next ${when(x.next_tick?.toISOString() ?? null)}  ${x.held ? heldLine(x.held) : last}`,
      );
    }
  }
  if (rows.claim.length) {
    console.log("Held namespaces and services (their runs wait at claim)");
    for (const p of rows.claim) console.log(`  held    ${p.job}  ${heldLine(p)}`);
  }
}

/** The commands with no namespace's own logic: schedule, unschedule, run, trace, watch, services. */
export function addRuntimeJobCommands(cmd: Command, ctx: JobsContext, extras: TraceExtras = {}) {
  cmd
    .command("schedule <name>")
    .description("Add or change a schedule: the box makes a run per tick")
    .requiredOption("--cron <cron>", 'five fields, e.g. "15 10 * * *"')
    .requiredOption("--why <text>", "what the job is for")
    .option("--tz <zone>", "time zone of the cron", "America/Toronto")
    .option("--service <service>", "the pulled service that runs it", "CommandRun")
    .option("--handler <handler>", "its handler", "run")
    .action(
      async (
        name: string,
        o: { cron: string; why: string; tz: string; service: string; handler: string },
      ) => {
        const x = await withRt(ctx, async (s) => {
          await putSchedule(s, {
            name,
            cron: o.cron,
            tz: o.tz,
            service: o.service,
            handler: o.handler,
            input: {},
            why: o.why,
          });
          return (await listSchedules(s)).find((r) => r.name === name);
        });
        console.log(
          `${name}: ${o.cron} ${o.tz}, next ${when(x?.next_tick?.toISOString() ?? null)}`,
        );
      },
    );

  cmd
    .command("unschedule <name>")
    .description("Drop a schedule; its runs stay in the record")
    .action(async (name: string) => {
      console.log(
        (await withRt(ctx, (s) => dropSchedule(s, name)))
          ? `dropped ${name}`
          : `no schedule ${name}`,
      );
    });

  cmd
    .command("run <name>")
    .description("Run a schedule's job now, outside its ticks; it waits behind an open run")
    .action(async (name: string) => {
      console.log(`queued ${await withRt(ctx, (s) => runScheduleNow(s, name))}`);
    });

  cmd
    .command("trace <job>")
    .description(
      "A run (inv_...) with its moves, steps and calls; or a job's last runs (a schedule, Service/key or Service)",
    )
    .option("--runs <n>", "a job: how many runs", "10")
    .option("--json", "as JSON")
    .action(async (job: string, o: { runs: string; json?: boolean }, c: Command) => {
      o.json = asJson(c);
      if (isRunId(job)) {
        const t = await withRt(ctx, (s) => traceRun(s, job));
        if (!t) throw new Error(`no run ${job}`);
        const more = extras.run?.(t) ?? { json: {}, lines: [] };
        if (o.json) return console.log(JSON.stringify({ ...t, ...more.json }, null, 2));
        printRun(t);
        for (const l of more.lines) console.log(l);
        return;
      }
      const { traces, pauses } = await withRt(ctx, async (s) => {
        const runs = await jobRuns(s, job, Number(o.runs) || 10);
        const traces = (await Promise.all(runs.map((r) => traceRun(s, r.id)))).filter(
          (t): t is RunTrace => t !== null,
        );
        const pauses = (await openPauses(s)).filter(
          (p) => p.job === job || p.job === job.split("/")[0],
        );
        return { traces, pauses };
      });
      const more = extras.job?.(job) ?? { json: {}, lines: [] };
      if (o.json)
        return console.log(JSON.stringify({ job, pauses, runs: traces, ...more.json }, null, 2));
      for (const p of pauses) console.log(heldLine(p));
      if (!traces.length) console.log(`no runs for ${job}`);
      for (const t of traces) {
        const moves = t.events.map((e) => `${e.status}${e.attempt > 1 ? `#${e.attempt}` : ""}`);
        const fail = failText(t.run.error ?? t.run.last_failure);
        console.log(
          `${t.run.id}  ${clock(t.run.created_at)}  ${t.run.status.padEnd(9)} ${moves.join(" > ") || "-"}  ${t.steps.length} steps, ${t.calls.length} calls${fail ? `  ${fail.slice(0, 160)}` : ""}`,
        );
      }
      for (const l of more.lines) console.log(l);
    });

  cmd
    .command("watch [service]")
    .description("Run moves live, from the box's event stream (CDC); a service's, or all")
    .option("--status <status>", "one move: pending, running, suspended, done, paused, killed")
    .option("--since <when>", "replay first: 30m, 2h, 1d or a time")
    .option("--json", "one event per line, as JSON")
    .action(
      async (
        service: string | undefined,
        o: { status?: string; since?: string; json?: boolean },
        c: Command,
      ) => {
        o.json = asJson(c);
        const since = !o.since
          ? new Date()
          : /^\d+\s*[mhd]$/.test(o.since)
            ? new Date(Date.now() - durationMs(o.since))
            : new Date(o.since);
        if (Number.isNaN(since.getTime())) throw new Error(`--since: not a time: ${o.since}`);
        const q = new URLSearchParams({ since: since.toISOString() });
        if (service || o.status)
          q.append(
            "subject",
            `rt.events.${service ? subjectToken(service) : "*"}.${o.status ? subjectToken(o.status) : "*"}`,
          );
        const door = ctx.door();
        const r = await fetch(`${door.url.replace(/\/$/, "")}/rt/events?${q}`, {
          headers: door.headers ?? {},
        });
        if (!r.ok || !r.body) throw new Error(`event stream: ${r.status} ${await r.text()}`);
        for await (const data of sseData(r.body)) {
          if (o.json) console.log(data);
          else console.log(eventLine(JSON.parse(data) as RunEvent));
        }
      },
    );

  const services = cmd
    .command("services")
    .description("Each service and the namespace that owns it (rt.services)")
    .option("--json", "rows as JSON")
    .action(async (o: { json?: boolean }, c: Command) => {
      o.json = asJson(c);
      const rows = await withRt(ctx, listServices);
      if (o.json) return console.log(JSON.stringify(rows, null, 2));
      for (const r of rows) console.log(`${r.namespace.padEnd(10)} ${r.service}  (${r.set_by})`);
    });

  services
    .command("add <service>")
    .description("Put a service in a namespace; a service in another namespace needs --move")
    .requiredOption("--namespace <ns>", "wren, careers, ...")
    .option("--move", "move it from its current namespace")
    .action(async (service: string, o: { namespace: string; move?: boolean }) => {
      const r = await withRt(ctx, (s) =>
        putService(s, { service, namespace: o.namespace, by: ctx.by, move: o.move === true }),
      );
      console.log(`${r.service}: namespace ${r.namespace}`);
    });
}

/** `--json` after a subcommand: a parent with its own `--json` (wren jobs) takes it first. */
const asJson = (c: Command) => c.optsWithGlobals<{ json?: boolean }>().json === true;

/** relay.ts `eventSubject`'s token */
const subjectToken = (x: string) => x.replace(/[^A-Za-z0-9_-]/g, "_");

/** Each SSE event's `data`, joined across its lines; comments and pings skipped. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  let buf = "";
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    buf += chunk.replace(/\r\n/g, "\n");
    for (let i = buf.indexOf("\n\n"); i >= 0; i = buf.indexOf("\n\n")) {
      const data = buf
        .slice(0, i)
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      buf = buf.slice(i + 2);
      if (data) yield data;
    }
  }
}

export function eventLine(e: RunEvent): string {
  const fail = failText(e.failure);
  return `${clock(new Date(e.at))}  ${e.service}${e.key ? `/${e.key}` : ""}/${e.handler}  ${e.status}${e.attempt > 1 ? `#${e.attempt}` : ""}  ${e.invocation_id}${fail ? `  ${fail.slice(0, 160)}` : ""}`;
}

function printRun(t: RunTrace): void {
  const r = t.run;
  console.log(
    `${r.id}  ${target(r)}  ${r.status}  attempt ${r.attempt}, ${r.failures} failures  created ${clock(r.created_at)}  started ${clock(r.started_at)}  ended ${clock(r.completed_at)}`,
  );
  if (r.parent_id) console.log(`  called by ${r.parent_id}`);
  const fail = failText(r.error ?? r.last_failure);
  if (fail) console.log(`  ${r.error ? "error" : "last failure"}: ${fail}`);
  console.log(t.events.length ? "  moves" : "  moves: none recorded (run older than the outbox)");
  for (const e of t.events)
    console.log(
      `    ${clock(e.at)}  ${e.status.padEnd(9)} attempt ${e.attempt}${e.build ? `  on ${e.build}` : ""}${failText(e.failure) ? `  ${failText(e.failure).slice(0, 160)}` : ""}`,
    );
  if (t.steps.length) console.log("  steps");
  for (const s of t.steps)
    console.log(
      `    ${String(s.seq).padStart(3)} ${s.kind} ${s.name}  ${s.done ? "done" : "open"}${s.tries > 1 ? `, ${s.tries} tries` : ""}${failText(s.error) ? `  ${failText(s.error).slice(0, 160)}` : ""}`,
    );
  if (t.calls.length) console.log("  calls");
  for (const c of t.calls)
    console.log(
      `    ${c.id}  ${target(c)}  ${c.status}${failText(c.error) ? `  ${failText(c.error).slice(0, 120)}` : ""}`,
    );
}
