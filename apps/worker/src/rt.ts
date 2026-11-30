/**
 * The Postgres runtime on the box (designs/2026-11-09-own-runtime.md). Every service runs on it:
 *   box lane     BOX_SERVICES, in this process, pinned to this build
 *   read lane    the portal's reads (PORTAL_READS), in this process: no Lambda cold start on a page
 *   lambda lane  the rest, one Lambda invoke per turn, pinned to a version ARN
 *   door         the ingress protocol at slot port + 10; Caddy fronts it (box-front-door.sh)
 * Slots (box-slot.ts): the build that started last takes new rows; an older one finishes its own.
 */
import { readFileSync, statSync } from "node:fs";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { DEAD_LETTERS_KEY } from "@wren/core/dead-letters";
import { callPauseJobs } from "@wren/core/job-pauses";
import {
  boxStarted,
  Dispatcher,
  migrate,
  newestBox,
  newInvocationId,
  postgres,
  Registry,
  register,
  release,
  remoteTurn,
  runTurn,
  schedulePass,
  serveDoor,
  servedTurn,
  submit,
  type TurnAsk,
  type TurnReply,
} from "@wren/runtime/pg";
import type { Logger } from "pino";
import type { AnyService } from "./services.js";

/**
 * Old name → new (WA-1219): the door serves a call under the old name as the new one. Drop an
 * entry once no outside caller uses it (a webhook URL, a trigger, the portal Worker: those stay).
 */
export const RENAMED: Readonly<Record<string, string>> = {
  AuditSeal: "AuditLogSeal",
  Judge: "NextStepDecide",
  SegmentsHourly: "SegmentsRefresh",
  Disposition: "ReplyLabel",
  MetaPace: "MetaReplyPace",
  SocialPushed: "SocialPushHold",
  QueueRefresh: "EmailQueueRerender",
  Pieces: "PieceList",
  Blog: "BlogSave",
  CommentProofs: "CommentLiveCheck",
  PushedComments: "PushedCommentKeep",
  Journeys: "JourneyMove",
  CallBriefs: "CallBriefBuild",
  Domains: "DomainLookup",
  Segments: "SegmentPass",
  // 4b: the phone and portal Workers called these; a Worker on an old build still does. Kept for good
  SocialPush: "SocialPushIntake",
  CallBookings: "CallBookingIntake",
  SmsEvents: "SmsWebhookIntake",
  SmsForms: "SmsApplicationFollowUp",
  Marketing: "SignupForm",
  Chat: "SiteChat",
  Payments: "PaymentLinkSend",
  Calendar: "BookingPage",
  ClientCalendar: "ClientBookingPage",
  Documents: "DocumentSign",
  Webhooks: "WebhookSend",
  // 4d: Restate holds daily wakes and the pool chain's sends under these
  FailedCallAlert: "DeadLetterFile",
  BooksDaily: "BooksClose",
  Resolution: "LeadVerify",
  Discovery: "CompanySiteFind",
  Enrichment: "CompanyEnrich",
  // 4e: dead-letter and timeout rows, and calls already queued, name it
  Content: "ContentPublish",
};

/**
 * Services a Mac claims over the door's `/rt/*` routes (`pull.ts`): autobrowse's desk, and the
 * command runner (`scripts/command-run.mjs`), whose rows run one at a time per job.
 */
const PULLED: readonly string[] = ["desk", "claude", "studio", "calls", "CommandRun"];
/**
 * What each door token may touch (designs/2026-11-30-shared-job-runtime.md): Caddy names the grant in
 * `x-wren-grant` from the token (box-front-door.sh); loopback callers on the box are `wren`.
 */
const GRANTS = {
  header: "x-wren-grant",
  fallback: "wren",
  byName: {
    wren: { namespaces: ["wren"], pulls: PULLED, events: true },
    careers: { namespaces: ["careers"], pulls: [] },
    mac: { namespaces: [], pulls: ["CommandRun", "namespace:careers"] },
  },
} as const;
const LOCKED: readonly string[] = ["CommandRun"];
/** How often the box looks for due schedule ticks (`rt.schedules`). */
const SCHEDULE_EVERY_MS = 30_000;

const LEASE_MS = 60_000;
/** The box's read lane width: portal reads run 12 ms at the median, so 8 rarely queue. */
const READ_SLOTS = 8;
const THROTTLE_MS = 2_000;
/** How often an older slot looks whether a newer build started. */
const SUPERSEDED_EVERY_MS = 10_000;

/**
 * Postgres for the runtime. `direct` (the box, port 5432): prepared statements, so the claim's
 * plan (1.5 ms) is made once. Lambda goes through PgBouncer (transaction mode): none.
 */
export const rtSql = (url: string, max: number, app: string, direct = false) =>
  postgres(url, {
    max,
    prepare: direct,
    onnotice: () => {},
    connection: { application_name: app, idle_in_transaction_session_timeout: 120_000 },
  });

/** Phase times (ms) per minute as p50/p90/max: where a pg call spends its time. */
function timings(log: Logger, everyMs = 60_000) {
  let seen = new Map<string, number[]>();
  const tick = setInterval(() => {
    if (!seen.size) return;
    const out: Record<string, string> = {};
    for (const [k, v] of seen) {
      v.sort((a, b) => a - b);
      const q = (p: number) =>
        (v[Math.min(v.length - 1, Math.floor(p * v.length))] ?? 0).toFixed(1);
      out[k] = `n${v.length} p50 ${q(0.5)} p90 ${q(0.9)} max ${q(1)}`;
    }
    seen = new Map();
    log.info(out, "rt timing");
  }, everyMs);
  tick.unref();
  return {
    of: (lane: string) => (phase: string, ms: number) => {
      const k = `${lane}.${phase}`;
      const v = seen.get(k) ?? [];
      if (v.length < 5_000) v.push(ms);
      seen.set(k, v);
    },
    stop: () => clearInterval(tick),
  };
}

/** The current Lambda version ARN; CI writes it at register. Read again when the file changes. */
function arnFile(path: string) {
  let mtime = 0;
  let arn: string | undefined;
  return () => {
    try {
      const m = statSync(path).mtimeMs;
      if (m !== mtime) {
        arn = readFileSync(path, "utf8").trim() || undefined;
        mtime = m;
      }
    } catch {}
    return arn;
  };
}

/** A person's open pause on this pulled call (`wren jobs pause desk:linkedin`): its why, or null. */
async function callHold(
  sql: ReturnType<typeof rtSql>,
  c: { service: string; handler: string; input: Uint8Array },
): Promise<string | null> {
  const jobs = callPauseJobs(c.service, c.handler, c.input);
  const [r] = await sql<{ job: string; why: string }[]>`
    SELECT job, why FROM rt.pauses
    WHERE released_at IS NULL AND until > now() AND job IN ${sql(jobs)} LIMIT 1`;
  return r ? `${r.job}: ${r.why}` : null;
}

/** A person's open pause on a schedule (`wren jobs pause capture`), or on its whole service. */
async function scheduleHold(
  sql: ReturnType<typeof rtSql>,
  name: string,
  service: string,
): Promise<string | null> {
  const [r] = await sql<{ why: string }[]>`
    SELECT why FROM rt.pauses
    WHERE released_at IS NULL AND until > now() AND job IN (${name}, ${service}) LIMIT 1`;
  return r?.why ?? null;
}

export async function startRt(o: {
  all: AnyService[];
  /** Services this process runs (box lane); the rest go to the Lambda. */
  box: readonly string[];
  /** Service → domain: a Lambda turn names its domain, so Lambda loads only that code. */
  domainOf?: ReadonlyMap<string, string>;
  /** `Service/handler` routes this process runs too (the portal's reads); the Lambda skips them. */
  reads?: readonly string[];
  /** Straight to Postgres: LISTEN needs a session, which PgBouncer's transaction mode drops. */
  databaseUrl: string;
  build: string;
  /** The slot this one replaces; it keeps finishing its own rows. */
  buildLive?: string;
  arnPath?: string;
  /** Port for the door; unset: no door. */
  doorPort?: number;
  /** Bearer the door checks (local dev); prod: Caddy checks it in front. */
  doorBearer?: string;
  /** Once, when a newer build started: this one finishes its own rows only. */
  onSuperseded?(): void | Promise<void>;
  /** NATS on the box: the CDC relay and event consumers run; unset, neither does */
  natsUrl?: string;
  log: Logger;
}) {
  const sql = rtSql(o.databaseUrl, 12, "wren-rt-box", true);
  await migrate(sql);
  const registry = new Registry(o.all as never);
  await register(sql, registry, { namespace: "wren" });
  const log = (m: string, e?: unknown) =>
    o.log.warn({ err: e ? String(e) : undefined }, `rt: ${m}`);
  const names = o.all.map((s) => s.name);
  const onBox = names.filter((s) => o.box.includes(s));
  const onLambda = names.filter((s) => !o.box.includes(s));
  // a read of a box service already runs in the box lane
  const reads = (o.reads ?? []).filter((r) => {
    const s = r.split("/")[0] ?? "";
    return names.includes(s) && !o.box.includes(s);
  });
  // rows pinned to a stopped slot (two deploys ago) replay on this build
  if (onBox.length)
    await sql`UPDATE rt.invocations SET build = ${o.build}
      WHERE service IN ${sql(onBox)} AND status NOT IN ('done', 'killed')
        AND build NOT IN ${sql([o.build, ...(o.buildLive ? [o.buildLive] : [])])}`;
  const arn = arnFile(o.arnPath ?? "/etc/wren/worker-arn");
  const lambda = new LambdaClient({});
  const timed = timings(o.log);

  const boxLane = onBox.length
    ? new Dispatcher({
        sql,
        concurrency: 6,
        leaseMs: LEASE_MS,
        lane: { only: onBox, build: o.build, strict: true },
        run: (c) => runTurn({ sql, registry, leaseMs: LEASE_MS, log }, c),
        log,
        time: timed.of("box"),
      })
    : null;
  // own slots: a page never queues behind the pool chain's site waits (design doc "Group 5")
  const readLane = reads.length
    ? new Dispatcher({
        sql,
        concurrency: READ_SLOTS,
        leaseMs: LEASE_MS,
        // not strict: a read is one step, so it runs on any build, a row an old slot's Lambda lane
        // pinned (then lost its lease) included; the Lambda lane skips reads, so none is stranded
        lane: { routes: reads, build: o.build },
        run: (c) => runTurn({ sql, registry, leaseMs: LEASE_MS, log }, c),
        log,
        time: timed.of("read"),
      })
    : null;
  const lambdaOnly = (build?: string) => ({
    only: onLambda,
    exceptRoutes: reads,
    ...(build ? { build } : {}),
  });
  // under the worker's reserved concurrency (lambda_max_concurrency, 6)
  const width = Number(process.env.WREN_RT_LAMBDA_CONCURRENCY ?? 5);
  const lambdaLane = onLambda.length
    ? new Dispatcher({
        sql,
        concurrency: width,
        // rows a caller waits on (portal, webhooks) always keep 2 slots (design doc "Group 4")
        background: Math.max(1, width - 2),
        leaseMs: LEASE_MS,
        lane: lambdaOnly(arn()),
        run: (c) =>
          remoteTurn(
            sql,
            c,
            LEASE_MS,
            async (ask) => {
              const fn = c.build ?? arn();
              if (!fn) throw new Error("no worker ARN yet");
              const t0 = performance.now();
              const r = await lambda
                .send(
                  new InvokeCommand({
                    FunctionName: fn,
                    InvocationType: "RequestResponse",
                    Payload: Buffer.from(
                      JSON.stringify({ rt: ask, domain: o.domainOf?.get(ask.service ?? "") }),
                    ),
                  }),
                )
                .catch(async (e: unknown) => {
                  // reserved concurrency full: no turn began, so the row goes back now, not at lease end
                  if ((e as { name?: string }).name !== "TooManyRequestsException") throw e;
                  await release(sql, c.id, c.attempt, THROTTLE_MS);
                  return null;
                });
              timed.of("lambda")("invoke", performance.now() - t0);
              if (!r) return "released";
              // a crashed turn keeps its lease and is claimed again when it runs out
              if (r.FunctionError) {
                log(`lambda turn ${c.id} #${c.attempt}: ${r.FunctionError}`);
                return null;
              }
              return r.Payload
                ? (JSON.parse(Buffer.from(r.Payload).toString()) as TurnReply)
                : null;
            },
            timed.of("lambda"),
          ),
        log,
        time: timed.of("lambda"),
      })
    : null;
  // a new ARN pins new Lambda rows to it; a stat every 2 s (rows made before it ran on the old one)
  const repin = setInterval(() => {
    const a = arn();
    if (a) lambdaLane?.setLane(lambdaOnly(a));
  }, 2_000);
  repin.unref();
  await Promise.all([boxLane?.start(), readLane?.start(), lambdaLane?.start()]);
  // own pool: portal calls must not starve the lanes
  const doorSql = o.doorPort ? rtSql(o.databaseUrl, 4, "wren-rt-door", true) : null;
  const door =
    o.doorPort && doorSql
      ? await serveDoor({
          sql: doorSql,
          port: o.doorPort,
          ...(o.doorBearer ? { bearer: o.doorBearer } : {}),
          renamed: RENAMED,
          grants: GRANTS,
          pull: {
            pulled: PULLED,
            leaseMs: LEASE_MS,
            locked: LOCKED,
            // careers and later namespaces: a paused service's runs wait in the table
            pauses: { except: ["wren"] },
            refuse: (c) => callHold(doorSql, c),
          },
          time: timed.of("door"),
          ...(o.natsUrl ? { natsUrl: o.natsUrl } : {}),
        })
      : null;
  const events = o.natsUrl ? await startEvents(sql, o.databaseUrl, o.natsUrl, o.log) : null;
  await boxStarted(sql, o.build);
  o.log.info(
    { onBox, reads: reads.length, onLambda: onLambda.length, build: o.build, door: door?.url },
    "rt ready",
  );

  let superseded = false;
  /** A newer slot took over: finish this build's own box rows only. */
  const standDown = async () => {
    if (superseded) return;
    superseded = true;
    clearInterval(repin);
    clearInterval(watch);
    boxLane?.setLane({ only: onBox, build: o.build, strict: true, fresh: false });
    readLane?.setLane({ routes: reads, build: o.build, strict: true, fresh: false });
    // Caddy takes the first healthy door: new calls, and the desk's `/rt` pulls, go to the newest
    door?.drain();
    // the slot frees: the newer build's relay, on standby, takes it
    await events?.stop();
    await lambdaLane?.stop();
    await o.onSuperseded?.();
  };
  // one pass at a time on all nodes (an advisory lock); a superseded slot stops its own
  const schedules = setInterval(() => {
    if (superseded) return;
    schedulePass(sql, { held: (s) => scheduleHold(sql, s.name, s.service) })
      .then((ticks) => {
        if (ticks.length) o.log.info({ ticks }, "rt: schedule ticks");
      })
      .catch((e: unknown) => log("schedule pass failed", e));
  }, SCHEDULE_EVERY_MS);
  schedules.unref();
  const watch = setInterval(() => {
    newestBox(sql)
      .then((b) => (b && b !== o.build ? standDown() : undefined))
      .catch((e: unknown) => log("superseded check failed", e));
  }, SUPERSEDED_EVERY_MS);
  watch.unref();

  return {
    sql,
    /** The door's loopback URL; null without one. */
    doorUrl: door?.url ?? null,
    superseded: standDown,
    async stop() {
      clearInterval(repin);
      clearInterval(watch);
      clearInterval(schedules);
      timed.stop();
      await events?.stop();
      await door?.close();
      await doorSql?.end({ timeout: 5 });
      await Promise.all([boxLane?.stop(), readLane?.stop(), lambdaLane?.stop()]);
      await sql.end({ timeout: 5 });
    },
  };
}

const minute = () => new Date().toISOString().slice(0, 16);

/**
 * CDC (designs/2026-11-27-central-queue.md, phase 4): the relay sends `rt.events` to NATS; a
 * paused run wakes the dead-letter sweep now, not at its next 10-minute pass.
 */
async function startEvents(sql: postgres.Sql, databaseUrl: string, natsUrl: string, log: Logger) {
  const { consumeEvents, startRelay } = await import("@wren/runtime/pg/events");
  const info = (m: string, x?: Record<string, unknown>) => log.info(x ?? {}, `rt: ${m}`);
  const relay = startRelay({ sql, replicationUrl: databaseUrl, natsUrl, log: info });
  const deadLetters = consumeEvents({
    natsUrl,
    name: "dead-letter-wake",
    filter: "rt.events.*.paused",
    log: info,
    async handle(e) {
      if (e.service === "DeadLetterFile") return; // its own pause: no wake loop
      // one wake a minute: a burst of pauses is one sweep
      await submit(sql, {
        id: newInvocationId(),
        service: "DeadLetterFile",
        handler: "wake",
        key: DEAD_LETTERS_KEY,
        input: new Uint8Array(),
        headers: {},
        idemKey: `paused:${minute()}`,
        runAt: new Date(),
      });
    },
  });
  return {
    relay,
    async stop() {
      await Promise.all([relay.stop(), deadLetters.stop()]);
    },
  };
}

/** Lambda: one turn of a pg row, when the box's lambda lane invokes with `{rt}`. */
export interface RtEvent {
  rt: TurnAsk;
  /** the row's domain (`services.ts` DOMAINS); an old box leaves it out */
  domain?: string;
}

export const isRtEvent = (e: unknown): e is RtEvent =>
  typeof e === "object" && e !== null && "rt" in e;

/**
 * One turn the box hands over: it loaded the row and writes the outcome (`remoteTurn`).
 * `all` grows as Lambda loads domains; the registry follows it.
 */
export function lambdaTurns(all: () => readonly AnyService[], sql: postgres.Sql) {
  let registry: Registry | undefined;
  let size = -1;
  return (e: RtEvent) => {
    const now = all();
    if (now.length !== size) {
      registry = new Registry(now as never);
      size = now.length;
    }
    return servedTurn({ sql, registry: registry as Registry }, e.rt);
  };
}
