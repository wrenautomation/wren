/**
 * The door: Restate's ingress HTTP protocol over the Postgres runtime, so
 * `@restatedev/restate-sdk-clients`, the CLI and the portal call it unchanged.
 *   POST /{svc}[/{key}]/{handler}[/send[?delay=10s&priority=1]]    header idempotency-key
 *   POST /restate/a/{id}/resolve | /reject   (also /restate/awakeables/...)
 *   GET  /restate/invocation/{id}/attach | /output    (output: 470 while it runs, as Restate; + `retry`)
 *   GET  /restate/invocation/{svc}[/{key}]/{handler}/{idempotency-key}/attach | /output
 *   GET  /restate/health
 * Plain names, same routes: /health, /calls/... (= /restate/invocation/...), /awakeables/...
 *   POST /rt/register | claim | renew | finish   pulled services (`pull.ts`)
 *   header job-subject (or the old wren-subject) on a call or send: the thing it works on (strikes, dead holds; `dead.ts`)
 *   GET  /rt/dead?service=<prefix>   open dead subjects of the grant's services: {dead: [DeadRow]}
 *   POST /rt/dead {service, subject, why}   park one by hand (by = the grant)
 *   GET  /rt/dead/:id                 the row and its run's last_failure
 *   POST /rt/dead/:id/retry | drop     close it; retry clears strikes and resends (key retry:rt:<id>)
 *   GET  /rt/paused?service=<prefix>  paused runs of the grant's services: {paused: [PausedRun]}
 *   POST /rt/calls/:id/retry | kill    a paused run: resume on the newest build, or end it
 *   A body `{by}` on a dead retry or drop names the person: closed_by `<grant>:<by>`. 409: closed, or not paused.
 * Anything else answers 404. With `grants`, each route checks the caller's grant against the
 * service's namespace in `rt.services` (`namespaces.ts`): 403 when it may not.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { newInvocationId, parseAwakeableId } from "@william_jin/durable";
import type postgres from "postgres";
import { kill, pausedRuns, resume } from "./admin.js";
import { closeDead, deadDetail, deadRow, listDead, NOT_OPEN, park } from "./dead.js";
import { type Grant, mayCall, mayPull, serviceNamespaces } from "./namespaces.js";
import { type PullOptions, pullRoute } from "./pull.js";
import { handlers, resolveAwakeable, result, retrying, submit } from "./store.js";

export interface DoorOptions {
  sql: postgres.Sql;
  port?: number;
  host?: string;
  /** Checked when set; in prod Caddy checks it in front. */
  bearer?: string;
  /** Old service name → new: callers that still use the old name reach the new one direct. */
  renamed?: Readonly<Record<string, string>>;
  /** Services an outside worker claims over `/rt/*` (autobrowse's desk); unset: no pull routes. */
  pull?: Pick<PullOptions, "pulled" | "leaseMs" | "refuse" | "locked" | "pauses">;
  /**
   * Who may touch what. `header` names the caller's grant (Caddy sets it from the token and drops
   * any the client sent); absent: `fallback` (loopback callers on the box). With grants, `pull.pulled`
   * is unused: each grant's `pulls` decide. Unset: no checks (tests, local dev).
   */
  grants?: { header: string; fallback: string; byName: Readonly<Record<string, Grant>> };
  /** Phase times of a call pg serves, for the worker's timing log. */
  time?: (
    phase: "submit" | "wait",
    ms: number,
  ) => void /** NATS on the box: `GET /rt/events` streams `RT_EVENTS` as SSE; unset: 404. */;
  natsUrl?: string;
}

/** The headers that name a run's subject: new name first; old name until every sender moves. */
const SUBJECTS = ["job-subject", "wren-subject"] as const;
const subjectOf = (h: Record<string, string | string[] | undefined>) => {
  for (const k of SUBJECTS) {
    const v = h[k];
    const s = typeof v === "string" ? v.trim().slice(0, 500) : "";
    if (s) return s;
  }
  return null;
};

/** How long the door trusts its copy of `rt.handlers`. */
const FRESH_MS = 5_000;

const MS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

/** `?priority=`: integer, clamped to -10..10; absent is 0. Null: not an integer. */
export function parsePriority(v: string | null): number | null {
  if (!v) return 0;
  if (!/^-?\d+$/.test(v)) return null;
  return Math.max(-10, Math.min(10, Number(v)));
}

/** Restate's `delay`: humantime (`10s`, `1h30m`, `500ms`) or ISO 8601 (`PT10S`). Null: not a duration. */
export function parseDelay(v: string | null): number | null {
  if (!v) return 0;
  if (/^(\d+(ms|s|m|h|d))+$/.test(v))
    return [...v.matchAll(/(\d+)(ms|s|m|h|d)/g)].reduce(
      (t, [, n, u]) => t + Number(n) * MS[u as keyof typeof MS],
      0,
    );
  const iso = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(v);
  if (iso && v.length > 1 && !/T$/i.test(v)) {
    const [, d, h, m, sec] = iso;
    return Math.round(
      Number(d ?? 0) * MS.d +
        Number(h ?? 0) * MS.h +
        Number(m ?? 0) * MS.m +
        Number(sec ?? 0) * 1000,
    );
  }
  return null;
}

const DROP = new Set([
  "host",
  "connection",
  "content-length",
  "authorization",
  "cookie",
  "transfer-encoding",
]);

const body = (req: IncomingMessage) =>
  new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });

const send = (
  res: ServerResponse,
  status: number,
  data: string | Uint8Array,
  type = "application/json",
) => {
  res.writeHead(status, { "content-type": type });
  res.end(data);
};

/**
 * `GET /rt/events?since=<iso>&subject=rt.events.<service>.<status>` (each optional, subject
 * repeats): every event from `since` (default now), then live. SSE `id` = the event's seq.
 */
async function streamEvents(natsUrl: string, url: URL, res: ServerResponse) {
  const raw = url.searchParams.get("since");
  const since = raw ? new Date(raw) : new Date();
  const subjects = url.searchParams.getAll("subject");
  if (Number.isNaN(since.getTime()))
    return send(res, 400, JSON.stringify({ message: "since: not a time" }));
  if (subjects.some((x) => !/^rt\.events(\.[A-Za-z0-9_*>-]+){1,2}$/.test(x)))
    return send(res, 400, JSON.stringify({ message: "subject: rt.events.<service>.<status>" }));
  // box only: NATS stays out of the Lambda (events.ts)
  const { watchEvents } = await import("./events.js");
  const ac = new AbortController();
  res.on("close", () => ac.abort());
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    "x-accel-buffering": "no",
  });
  res.write(": open\n\n");
  // under Caddy's and the CLI's idle timeouts
  const ping = setInterval(() => res.write(": ping\n\n"), 15_000);
  ping.unref();
  try {
    for await (const e of watchEvents({ natsUrl, since, filter: subjects, signal: ac.signal }))
      res.write(`id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`);
  } finally {
    clearInterval(ping);
    res.end();
  }
}

export async function serveDoor(
  o: DoorOptions,
): Promise<{ url: string; close(): Promise<void>; drain(): void }> {
  const sql = o.sql;
  type Kind = { object: boolean; exclusive: Map<string, boolean>; private: Set<string> };
  let kinds = new Map<string, Kind>();
  let spaces = new Map<string, string>();
  let spacesAt = 0;
  let at = 0;
  const refresh = async () => {
    const next = new Map<string, Kind>();
    for (const h of await handlers(sql)) {
      const s = next.get(h.service) ?? {
        object: h.object,
        exclusive: new Map(),
        private: new Set(),
      };
      s.exclusive.set(h.handler, h.exclusive);
      if (h.private) s.private.add(h.handler);
      next.set(h.service, s);
    }
    kinds = next;
    at = Date.now();
  };
  /** The service's kinds; undefined: not registered. A handler not seen yet: read again first. */
  const served = async (service: string, handler: string) => {
    if (Date.now() - at > FRESH_MS) await refresh();
    if (kinds.get(service) && !kinds.get(service)?.exclusive.has(handler)) await refresh();
    return kinds.get(service);
  };

  let draining = false;
  // one LISTEN for every waiting call
  const waiters = new Map<string, Set<() => void>>();
  const listener = await sql.listen("rt_done", (id) => {
    for (const w of waiters.get(id) ?? []) w();
  });
  // claims waiting for a pulled row
  const wakes = new Set<() => void>();
  const wakeListener = o.pull
    ? await sql.listen("rt_wake", () => {
        for (const w of [...wakes]) w();
      })
    : null;
  const pull = o.pull
    ? {
        sql,
        ...o.pull,
        onWake: (f: () => void) => {
          wakes.add(f);
          return () => wakes.delete(f);
        },
      }
    : null;
  const settled = async (id: string) => {
    for (;;) {
      let wake = () => {};
      const ping = new Promise<void>((r) => {
        wake = r;
      });
      const set = waiters.get(id) ?? new Set();
      set.add(wake);
      waiters.set(id, set);
      try {
        const r = await result(sql, id);
        if (!r) return undefined;
        if (r.status === "done" || r.status === "killed") return r;
        await Promise.race([ping, new Promise((t) => setTimeout(t, 2000))]);
      } finally {
        set.delete(wake);
        if (set.size === 0) waiters.delete(id);
      }
    }
  };
  const reply = async (res: ServerResponse, id: string, wait = true) => {
    if (!wait) {
      const now = await result(sql, id);
      if (now && now.status !== "done" && now.status !== "killed") {
        // past Restate's 470: why it is being tried again, if it is
        const retry = await retrying(sql, id);
        return send(
          res,
          470,
          JSON.stringify({ message: "not ready", ...(retry ? { retry } : {}) }),
        );
      }
    }
    const r = await settled(id);
    if (!r) return send(res, 404, JSON.stringify({ message: `no invocation ${id}` }));
    if (r.error) {
      const code = r.error.code && r.error.code >= 400 && r.error.code < 600 ? r.error.code : 500;
      return send(
        res,
        code,
        // as Restate's ingress: the TerminalError's metadata (a refusal's field, a conflict code)
        JSON.stringify({
          code: r.error.code ?? 500,
          message: r.error.message,
          ...(r.error.metadata ? { metadata: r.error.metadata } : {}),
        }),
      );
    }
    send(res, 200, r.result ?? new Uint8Array());
  };

  const notFound = (res: ServerResponse) =>
    send(res, 404, JSON.stringify({ message: "not found" }));
  const forbidden = (res: ServerResponse, what: string) =>
    send(res, 403, JSON.stringify({ message: `not in this token's grant: ${what}` }));
  /** The namespaces, fresh; one more read when `service` is not in them yet. */
  const spacesFor = async (service?: string) => {
    if (Date.now() - spacesAt > FRESH_MS || (service !== undefined && !spaces.has(service))) {
      spaces = await serviceNamespaces(sql);
      spacesAt = Date.now();
    }
    return spaces;
  };
  const grantName = (req: IncomingMessage) => {
    if (!o.grants) return null;
    const asked = req.headers[o.grants.header];
    return typeof asked === "string" && asked ? asked : o.grants.fallback;
  };
  const mayCallOn = async (g: Grant | null, service: string) =>
    !g || mayCall(g, await spacesFor(service), service);
  const serviceOf = async (id: string) =>
    (await sql<{ service: string }[]>`SELECT service FROM rt.invocations WHERE id = ${id}`)[0]
      ?.service;

  const held = async (id: string) =>
    (await sql`SELECT 1 FROM rt.invocations WHERE id = ${id}`).length > 0;
  /** `[id]` or `[svc, (key,) handler, idem]`: the pg invocation it names, if pg holds it. */
  const named = async (p: string[]): Promise<string | undefined> => {
    if (p.length === 1) return (await held(p[0] as string)) ? p[0] : undefined;
    if (p.length !== 3 && p.length !== 4) return undefined;
    const [asked, ...rest] = p as [string, ...string[]];
    const service = o.renamed?.[asked] ?? asked;
    const [key, handler, idem] = rest.length === 3 ? rest : [null, ...rest];
    const svc = await served(service, handler as string);
    if (!svc || svc.object !== (key !== null)) return undefined;
    const [row] = await sql<{ id: string }[]>`
      SELECT id FROM rt.invocations WHERE service = ${service} AND handler = ${handler as string}
        AND coalesce(key, '') = ${key ?? ""} AND idem_key = ${idem as string}`;
    return row?.id;
  };

  /** The grant's callable services; undefined: no grants (all). */
  const callable = async (g: Grant | null) => {
    if (!g) return undefined;
    const ns = await spacesFor();
    return [...ns.keys()].filter((s) => mayCall(g, ns, s));
  };
  /** Who acts: the grant, and the person a CLI names. */
  const actor = async (req: IncomingMessage) => {
    let by = "";
    try {
      const b = JSON.parse((await body(req)).toString() || "{}") as { by?: unknown };
      if (typeof b.by === "string") by = b.by.trim().slice(0, 100);
    } catch {}
    const g = grantName(req) ?? "door";
    return by ? `${g}:${by}` : g;
  };
  const json = (res: ServerResponse, status: number, v: unknown) =>
    send(res, status, JSON.stringify(v));

  /** A tenant's acts on its dead subjects and paused runs (durable designs/2026-12-10-runtime-split.md). */
  const tenantRoute = async (
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    parts: string[],
    grant: Grant | null,
  ) => {
    const [, kind, id, verb] = parts;
    if (kind === "paused" && parts.length === 2) {
      if (req.method !== "GET") return json(res, 405, { message: "GET only" });
      const services = await callable(grant);
      const prefix = url.searchParams.get("service") ?? "";
      return json(res, 200, {
        paused: await pausedRuns(sql, { prefix, ...(services ? { services } : {}) }),
      });
    }
    if (kind === "dead" && id && /^\d{1,18}$/.test(id)) {
      const one = parts.length === 3 && req.method === "GET";
      const act =
        parts.length === 4 && req.method === "POST" && (verb === "retry" || verb === "drop");
      if (!one && !act) return notFound(res);
      const row = one ? await deadDetail(sql, id) : await deadRow(sql, id);
      if (!row) return json(res, 404, { message: `no dead row ${id}` });
      if (!(await mayCallOn(grant, row.service))) return forbidden(res, row.service);
      if (one) return json(res, 200, row);
      if (row.closed_at) return json(res, 409, { message: `dead row ${id} already closed` });
      const retry = verb === "retry";
      try {
        const { row: closed, sent } = await closeDead(sql, {
          id,
          by: await actor(req),
          release: retry,
          ...(retry ? { resend: { idem: `retry:rt:${id}` } } : {}),
        });
        return json(res, 200, retry ? { closed, invocationId: sent } : { closed });
      } catch (e) {
        if (NOT_OPEN.test((e as Error).message))
          return json(res, 409, { message: `dead row ${id} already closed` });
        throw e;
      }
    }
    if (
      kind === "calls" &&
      id &&
      parts.length === 4 &&
      req.method === "POST" &&
      (verb === "retry" || verb === "kill")
    ) {
      const [run] = await sql<{ service: string; status: string }[]>`
        SELECT service, status FROM rt.invocations WHERE id = ${id}`;
      if (!run) return json(res, 404, { message: `no run ${id}` });
      if (!(await mayCallOn(grant, run.service))) return forbidden(res, run.service);
      if (run.status !== "paused")
        return json(res, 409, { message: `run ${id} is ${run.status}, not paused` });
      if (verb === "retry") await resume(sql, id);
      else await kill(sql, id);
      return json(res, 200, {});
    }
    return notFound(res);
  };

  const route = async (req: IncomingMessage, res: ServerResponse) => {
    if (o.bearer && req.headers.authorization !== `Bearer ${o.bearer}`)
      return send(res, 401, JSON.stringify({ message: "unauthorized" }));
    let grant: Grant | null = null;
    if (o.grants) {
      const asked = req.headers[o.grants.header];
      const name = typeof asked === "string" && asked ? asked : o.grants.fallback;
      grant = o.grants.byName[name] ?? null;
      if (!grant) return send(res, 403, JSON.stringify({ message: `no grant ${name}` }));
    }
    const url = new URL(req.url ?? "/", "http://door");
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const alias = parts[0] ? o.renamed?.[parts[0]] : undefined;
    if (alias) parts[0] = alias;
    // plain names for the Restate-branded routes (lowercase: services are PascalCase)
    if (parts[0] === "health" && parts.length === 1) parts.unshift("restate");
    else if (parts[0] === "calls") parts.splice(0, 1, "restate", "invocation");
    else if (parts[0] === "awakeables") parts.unshift("restate");

    if (parts[0] === "rt" && parts[1] === "events" && parts.length === 2 && req.method === "GET") {
      if (grant && !grant.events) return forbidden(res, "events");
      return o.natsUrl
        ? streamEvents(o.natsUrl, url, res)
        : send(res, 404, JSON.stringify({ message: "no event stream on this box" }));
    }
    if (parts[0] === "rt" && parts[1] === "dead" && parts.length === 2) {
      // the grant's callable services: the app that sends the work mirrors its dead state
      if (req.method === "GET") {
        const prefix = url.searchParams.get("service") ?? "";
        const services = await callable(grant);
        const rows = await listDead(sql, { prefix, ...(services ? { services } : {}) });
        return send(res, 200, JSON.stringify({ dead: rows }));
      }
      if (req.method !== "POST") return send(res, 405, JSON.stringify({ message: "GET or POST" }));
      let b: Record<string, unknown>;
      try {
        b = JSON.parse((await body(req)).toString() || "{}");
      } catch {
        return send(res, 400, JSON.stringify({ message: "body is not JSON" }));
      }
      const [service, subject, why] = [b.service, b.subject, b.why].map((v) =>
        typeof v === "string" ? v.trim() : "",
      ) as [string, string, string];
      if (!service || !subject || !why)
        return send(res, 400, JSON.stringify({ message: "service, subject, why: text" }));
      if (!(await mayCallOn(grant, service))) return forbidden(res, service);
      const by = grantName(req) ?? "door";
      return send(res, 200, JSON.stringify(await park(sql, { service, subject, why, by })));
    }
    if (
      parts[0] === "rt" &&
      ((parts[1] === "dead" && parts.length > 2) || parts[1] === "paused" || parts[1] === "calls")
    )
      return tenantRoute(req, res, url, parts, grant);
    if (pull && parts[0] === "rt") {
      const g = grant;
      const ns = g ? await spacesFor() : null;
      const mine =
        g && ns ? { ...pull, pulled: [...ns.keys()].filter((s) => mayPull(g, ns, s)) } : pull;
      if (await pullRoute(mine, parts, req, res, body, send)) return;
    }
    if (parts[0] === "restate") {
      if (parts[1] === "health" && parts.length === 2) {
        // a drained door fails its check: Caddy sends new calls to the newest one
        if (draining) return send(res, 503, JSON.stringify({ message: "draining" }));
        await sql`SELECT 1`;
        return send(res, 200, "{}");
      }
      if (
        (parts[1] === "a" || parts[1] === "awakeables") &&
        parts[2] &&
        req.method === "POST" &&
        (parts[3] === "resolve" || parts[3] === "reject")
      ) {
        const a = parseAwakeableId(parts[2]);
        if (!a) return notFound(res);
        if (grant) {
          const svc = await serviceOf(a.invocation);
          if (!svc) return notFound(res);
          if (!(await mayCallOn(grant, svc))) return forbidden(res, svc);
        }
        const b = await body(req);
        await resolveAwakeable(sql, {
          id: parts[2],
          ...a,
          value: parts[3] === "resolve" ? b : null,
          error: parts[3] === "reject" ? { message: b.toString(), code: 500 } : null,
        });
        return send(res, 202, "");
      }
      const op = parts.at(-1);
      if (
        parts[1] === "invocation" &&
        req.method === "GET" &&
        (op === "attach" || op === "output")
      ) {
        const id = await named(parts.slice(2, -1));
        if (!id) return notFound(res);
        if (grant) {
          const svc = await serviceOf(id);
          if (!svc || !(await mayCallOn(grant, svc))) return forbidden(res, svc ?? id);
        }
        return reply(res, id, op === "attach");
      }
      return notFound(res);
    }

    if (parts.length < 2) return notFound(res);
    // the handler sits by the service's kind, never by a trailing "send": a handler may be named send
    const kind = await served(parts[0] as string, parts[1] as string);
    if (!kind) return notFound(res);
    const want = kind.object ? 3 : 2;
    const handler = (parts[want - 1] ?? "") as string;
    const svc = kind.object ? await served(parts[0] as string, handler) : kind;
    if (!svc) return notFound(res);
    if (req.method !== "POST") return send(res, 405, JSON.stringify({ message: "POST only" }));
    const isSend = parts.length === want + 1 && parts[want] === "send";
    if (parts.length !== (isSend ? want + 1 : want))
      return send(res, 404, JSON.stringify({ message: "bad path" }));
    const [service, key] = svc.object
      ? [parts[0] as string, parts[1] as string]
      : [parts[0] as string, null];
    if (!svc.exclusive.has(handler))
      return send(res, 404, JSON.stringify({ message: `unknown handler ${service}/${handler}` }));
    if (svc.private.has(handler))
      return send(res, 400, JSON.stringify({ message: `${service}/${handler} is private` }));
    if (!(await mayCallOn(grant, service))) return forbidden(res, service);
    const delay = parseDelay(url.searchParams.get("delay"));
    if (delay === null) return send(res, 400, JSON.stringify({ message: "bad delay" }));
    const priority = parsePriority(url.searchParams.get("priority"));
    if (priority === null) return send(res, 400, JSON.stringify({ message: "bad priority" }));
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers))
      if (!DROP.has(k) && typeof v === "string" && !k.startsWith("x-restateclient")) headers[k] = v;
    const idem = (req.headers["idempotency-key"] as string | undefined) ?? null;
    const subject = subjectOf(req.headers);
    const input = await body(req);
    const t0 = performance.now();
    const { id, fresh } = await submit(sql, {
      id: newInvocationId(),
      service,
      handler,
      key,
      input,
      headers,
      idemKey: idem,
      runAt: new Date(Date.now() + delay),
      callerWaits: !isSend && delay === 0,
      subject,
      priority,
    });
    const t1 = performance.now();
    o.time?.("submit", t1 - t0);
    if (isSend)
      return send(
        res,
        202,
        JSON.stringify({ invocationId: id, status: fresh ? "Accepted" : "PreviouslyAccepted" }),
      );
    await reply(res, id);
    o.time?.("wait", performance.now() - t1);
  };

  const server = createServer((req, res) => {
    route(req, res).catch((e: unknown) => {
      if (!res.headersSent)
        send(res, 500, JSON.stringify({ message: String((e as Error)?.message ?? e) }));
      else res.end();
    });
  });
  // a sync call waits as long as its handler runs; idle links outlive Caddy's keepalive
  server.requestTimeout = 0;
  server.keepAliveTimeout = 150_000;
  server.headersTimeout = 160_000;
  await new Promise<void>((r) => server.listen(o.port ?? 0, o.host ?? "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://${o.host ?? "127.0.0.1"}:${port}`,
    /** Health answers 503 from now on; calls in flight, and any still sent here, are served. */
    drain: () => {
      draining = true;
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      await listener.unlisten();
      await wakeListener?.unlisten();
    },
  };
}
