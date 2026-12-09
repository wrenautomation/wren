/**
 * Pulled services: a worker outside (autobrowse's desk on the Mac) claims their rows over HTTPS
 * and runs each handler whole, with no journal of its own (designs/2026-11-09-own-runtime.md,
 * "Phase 5"). Nothing reaches into it, and calls wait in Postgres while it sleeps.
 *   POST /rt/register {services: [{name, handlers: [{name, private?}]}]}
 *   POST /rt/claim    {services, max?, waitMs?, caps?}  → {calls: [{id, attempt, service, handler, input, headers}]}
 *     caps: {service: n}, at most n calls of that service (a host's pool slots); 0 skips it
 *     a call a person paused (`refuse`) ends there, terminally; a `locked` service's rows take their key's lock
 *   POST /rt/renew    {id, attempt}               → {cancel}   409: lost the lease
 *   POST /rt/release  {id, attempt, delayMs?}     → {}   back to pending (after delayMs, ≤ 15 min), no failure counted; 409: lost the lease
 *   POST /rt/finish   {id, attempt, value? | error + terminal?, retry?, class?, fingerprint?, retryAfterMs?}
 *     class: known (= terminal) | glitch (no strike) | unknown (default); retry.deadAfter: subject strikes
 *     a call whose subject is dead ends at claim, terminally, as a refused one
 *   renew, release, finish: a run of a service the caller may not pull → 403 (the caller drops it, as a 409)
 * Values and inputs are base64: the bytes as the caller sent them.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type postgres from "postgres";
import { DEAD_SUBJECT, ownFingerprint } from "./dead.js";
import type { RetryPolicy } from "./registry.js";
import { claim, finish, isFenced, type Lane, load, release, renew } from "./store.js";
import type { ErrorJson } from "./turn.js";

export interface PullOptions {
  sql: postgres.Sql;
  /** The services this caller may register and claim (the door sets it per grant). Empty: refuse all. */
  pulled: readonly string[];
  leaseMs: number;
  /** Wakes a waiting claim early (NOTIFY rt_wake). */
  onWake: (f: () => void) => () => void;
  /** Pulled services whose keyed rows run one at a time per key (a job's ticks never overlap). */
  locked?: readonly string[];
  /** Hold at claim (`Lane.pauses`): a held service's rows stay pending; looked at on each poll. */
  pauses?: { except: readonly string[] };
  /** A person's pause on this call: the reason, and the call ends terminally, never sent. */
  refuse?: (call: {
    service: string;
    handler: string;
    input: Uint8Array;
  }) => Promise<string | null>;
}

const MAX_WAIT_MS = 25_000;
const CLASSES = new Set(["known", "glitch", "unknown"]);
const whole = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 1;

/** `retry` as sent; null: a dead rule that is not whole numbers ≥ 1. */
function retryOf(v: unknown): RetryPolicy | undefined | null {
  if (v === null || typeof v !== "object") return undefined;
  const r = v as RetryPolicy;
  if (r.deadAfter !== undefined && !whole(r.deadAfter)) return null;
  if (r.deadTotal !== undefined && !whole(r.deadTotal)) return null;
  return r;
}
const MAX_CLAIM = 16;
const RELEASE_MAX_MS = 15 * 60_000;

type Send = (res: ServerResponse, status: number, body: string) => void;
type Json = Record<string, unknown>;

/** A 400; true, as the route answered. */
const bad = (send: Send, res: ServerResponse, message: string) => {
  send(res, 400, JSON.stringify({ message }));
  return true;
};

/** True when `parts` is a pull route; the reply is sent. */
export async function pullRoute(
  o: PullOptions,
  parts: string[],
  req: IncomingMessage,
  res: ServerResponse,
  body: (req: IncomingMessage) => Promise<Buffer>,
  send: Send,
): Promise<boolean> {
  if (parts[0] !== "rt" || parts.length !== 2) return false;
  if (req.method !== "POST") {
    send(res, 405, JSON.stringify({ message: "POST only" }));
    return true;
  }
  let b: Json;
  try {
    b = JSON.parse((await body(req)).toString() || "{}") as Json;
  } catch {
    bad(send, res, "body is not JSON");
    return true;
  }
  const allowed = new Set(o.pulled);
  const op = parts[1];
  if (op === "register") {
    const services = b.services as {
      name: string;
      handlers: { name: string; private?: boolean }[];
    }[];
    if (!Array.isArray(services)) return bad(send, res, "services: array");
    const no = services.map((s) => s.name).filter((n) => !allowed.has(n));
    if (no.length) {
      send(res, 403, JSON.stringify({ message: `not pulled: ${no.join(", ")}` }));
      return true;
    }
    const keyed = new Set(o.locked ?? []);
    const defs = services.flatMap((s) =>
      s.handlers.map((h) => ({
        service: s.name,
        handler: h.name,
        private: h.private === true,
        keyed: keyed.has(s.name),
      })),
    );
    await o.sql.begin(async (tx) => {
      // a handler the worker no longer has is gone from the door too
      await tx`DELETE FROM rt.handlers WHERE service IN ${tx(services.map((s) => s.name))}`;
      for (const d of defs)
        await tx`INSERT INTO rt.handlers (service, handler, object, exclusive, private)
          VALUES (${d.service}, ${d.handler}, ${d.keyed}, ${d.keyed}, ${d.private})`;
    });
    send(res, 200, JSON.stringify({ handlers: defs.length }));
    return true;
  }
  if (op === "claim") {
    const caps = b.caps && typeof b.caps === "object" ? (b.caps as Record<string, unknown>) : {};
    const capOf = (s: string) =>
      Object.hasOwn(caps, s)
        ? Math.max(0, Math.floor(Number(caps[s]) || 0))
        : Number.POSITIVE_INFINITY;
    const asked = (Array.isArray(b.services) ? (b.services as string[]) : []).filter(
      (s) => allowed.has(s) && capOf(s) > 0,
    );
    const max = Math.min(Math.max(1, Number(b.max) || 1), MAX_CLAIM);
    const waitMs = Math.min(Math.max(0, Number(b.waitMs) || 0), MAX_WAIT_MS);
    const locked = new Set(o.locked ?? []);
    const hold = o.pauses ? { pauses: o.pauses } : {};
    // a capped service claims in a lane of its own, so its cap holds
    const capped = asked.filter((s) => Object.hasOwn(caps, s));
    const free = asked.filter((s) => !Object.hasOwn(caps, s));
    const lanes: Lane[] = [
      ...capped.map((s) => ({ only: [s], lock: locked.has(s), ...hold })),
      { only: free.filter((s) => !locked.has(s)), lock: false, ...hold },
      { only: free.filter((s) => locked.has(s)), lock: true, ...hold },
    ].filter((l) => l.only.length);
    const end = Date.now() + waitMs;
    // req is spent once its body is read; the response closes when the caller leaves
    let gone = false;
    res.on("close", () => {
      gone = true;
    });
    const calls: Record<string, unknown>[] = [];
    /** Claims due rows; a held one ends here. The count claimed, held ones too. */
    const take = async () => {
      if (gone) return 0;
      const got = [];
      for (const lane of lanes) {
        const one = lane.only?.length === 1 ? (lane.only[0] as string) : null;
        const room = Math.min(
          max - calls.length - got.length,
          one ? capOf(one) - calls.filter((c) => c.service === one).length : max,
        );
        if (room > 0) got.push(...(await claim(o.sql, room, o.leaseMs, Date.now(), lane)));
      }
      for (const c of got) {
        const l = await load(o.sql, c.id, c.attempt);
        if (!l) continue;
        const input = l.inv.input ?? new Uint8Array();
        const held = l.inv.dead
          ? DEAD_SUBJECT
          : await o.refuse?.({ service: c.service, handler: c.handler, input });
        if (held) {
          // terminal: the caller's catch skips the unit; a no is never a timeout strike
          const message = l.inv.dead ? DEAD_SUBJECT : `held: ${held}`;
          const outcome = { type: "done", error: { message } } as const;
          await finish(o.sql, l.inv, null, outcome, undefined, o.leaseMs).catch((e) => {
            if (!isFenced(e)) throw e;
          });
          continue;
        }
        calls.push({
          id: c.id,
          attempt: c.attempt,
          service: c.service,
          handler: c.handler,
          input: Buffer.from(input).toString("base64"),
          headers: l.inv.headers ?? {},
          cancel: l.inv.cancel === true,
        });
      }
      return got.length;
    };
    let claimed = await take();
    while (!calls.length && Date.now() < end && asked.length && !gone) {
      // all held: look again at once
      if (!claimed)
        await new Promise<void>((r) => {
          const t = setTimeout(done, Math.min(1_000, end - Date.now()));
          const off = o.onWake(done);
          function done() {
            clearTimeout(t);
            off();
            r();
          }
        });
      claimed = await take();
    }
    // the caller left mid-claim: give its rows back now, not after a lease
    if (gone) {
      for (const c of calls) await release(o.sql, String(c.id), Number(c.attempt), 0);
      return true;
    }
    send(res, 200, JSON.stringify({ calls }));
    return true;
  }
  const id = String(b.id ?? "");
  const attempt = Number(b.attempt);
  if (!id || !Number.isInteger(attempt)) return bad(send, res, "id and attempt");
  const [row] = await o.sql<
    { service: string }[]
  >`SELECT service FROM rt.invocations WHERE id = ${id}`;
  if (row && !allowed.has(row.service)) {
    send(res, 403, JSON.stringify({ message: `not pulled: ${row.service}` }));
    return true;
  }
  if (op === "renew") {
    try {
      await renew(o.sql, id, attempt, o.leaseMs);
    } catch (e) {
      if (!isFenced(e)) throw e;
      send(res, 409, JSON.stringify({ message: "lease lost" }));
      return true;
    }
    const [r] = await o.sql<{ cancel: boolean }[]>`
      SELECT cancel FROM rt.invocations WHERE id = ${id}`;
    send(res, 200, JSON.stringify({ cancel: r?.cancel === true }));
    return true;
  }
  if (op === "release") {
    // a headed take let go (designs/2026-12-03-headed-take.md), or a run the caller's machine slept through: no strike
    const delay = b.delayMs ?? 0;
    if (
      !(
        typeof delay === "number" &&
        Number.isFinite(delay) &&
        delay >= 0 &&
        delay <= RELEASE_MAX_MS
      )
    )
      return bad(send, res, `delayMs: 0 to ${RELEASE_MAX_MS}`);
    if (!(await release(o.sql, id, attempt, delay))) {
      send(res, 409, JSON.stringify({ message: "lease lost" }));
      return true;
    }
    send(res, 200, "{}");
    return true;
  }
  if (op === "finish") {
    const l = await load(o.sql, id, attempt);
    if (!l) {
      send(res, 409, JSON.stringify({ message: "lease lost" }));
      return true;
    }
    const error = b.error as ErrorJson | undefined;
    if (error !== undefined && typeof error?.message !== "string")
      return bad(send, res, "error.message");
    if (b.class !== undefined && !CLASSES.has(String(b.class)))
      return bad(send, res, "class: known, glitch or unknown");
    const after = b.retryAfterMs;
    if (after !== undefined && !(typeof after === "number" && Number.isFinite(after) && after >= 0))
      return bad(send, res, "retryAfterMs: a number ≥ 0");
    if (b.fingerprint !== undefined && typeof b.fingerprint !== "string")
      return bad(send, res, "fingerprint: text");
    const retry = retryOf(b.retry);
    if (retry === null) return bad(send, res, "retry.deadAfter, deadTotal: whole numbers ≥ 1");
    const outcome = error
      ? b.terminal === true || b.class === "known"
        ? ({ type: "done", error } as const)
        : ({
            type: "failed",
            error,
            class: b.class === "glitch" ? ("glitch" as const) : ("unknown" as const),
            ...(b.fingerprint ? { fingerprint: ownFingerprint(b.fingerprint as string) } : {}),
            ...(after !== undefined ? { retryAfterMs: after as number } : {}),
          } as const)
      : ({
          type: "done",
          value: new Uint8Array(Buffer.from(String(b.value ?? ""), "base64")),
        } as const);
    try {
      await finish(o.sql, l.inv, null, outcome, retry, o.leaseMs);
    } catch (e) {
      if (!isFenced(e)) throw e;
      send(res, 409, JSON.stringify({ message: "lease lost" }));
      return true;
    }
    send(res, 200, "{}");
    return true;
  }
  send(res, 404, JSON.stringify({ message: `no route rt/${op}` }));
  return true;
}
