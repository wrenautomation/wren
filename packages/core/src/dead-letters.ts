/**
 * The dead-letter queue (designs/2026-10-11-dead-letters.md). Restate retries a failing
 * handler, and when the retries run out it pauses the invocation: the work is neither done
 * nor dropped, its object's lock is held, and nothing moves until someone acts. Each such
 * invocation is a dead letter. The `DeadLetterFile` loop files every one as a row, tells the
 * Discord channel once per new letter, and closes a row whose invocation left the paused
 * state by other means. `wren dlq` lists, shows, retries (resume where it stopped), kills
 * (give up, its caller is told) or drops (handled elsewhere) them.
 *
 * What is not a letter: a handler's terminal error goes back to whoever called it, and a
 * executor step's error waits on its event (`failedRuns`, Replay). Both already have an owner.
 *
 * Subject letters (designs/2026-12-01-subject-dead-letters.md): the runtime's open
 * `rt.dead_subjects` rows, one letter per row, keyed `dead:<id>`. `retry` closes the row,
 * clears its strikes and sends the last run's input again; `drop` only closes it.
 */

import type { Db } from "@wren/db";
import type * as restate from "@wren/runtime";
import {
  closeDead,
  type DeadRow,
  deadRow,
  listDead,
  park,
  serviceNamespaces,
} from "@wren/runtime/pg";
import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import type { AdminPatch, AdminQuery } from "./console.js";
import { type DeadLetterEnd, type DeadLetterRow, deadLetters } from "./dead-letter-schema.js";
import type { Notifier } from "./notify.js";
import { makeLoopObject, type PassOutcome, runPass } from "./restate/loop.js";

export const DEAD_LETTERS_KEY = "all";
const DEAD_LETTERS_EVERY_MS = 10 * 60_000;

const PAUSED_SQL = `SELECT id, target, target_service_key, last_failure, invoked_by, invoked_by_target, modified_at
FROM sys_invocation WHERE status = 'paused'`;

export interface Paused {
  invocationId: string;
  target: string;
  key: string | null;
  error: string | null;
  invokedBy: string | null;
  pausedAt: Date;
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** Restate's rows as letters to file. */
export function pausedOf(rows: readonly Record<string, unknown>[]): Paused[] {
  return rows.flatMap((r) => {
    const id = str(r.id);
    const target = str(r.target);
    if (!id || !target) return [];
    return [
      {
        invocationId: id,
        target,
        key: str(r.target_service_key),
        error: str(r.last_failure)?.slice(0, 20_000) ?? null,
        invokedBy: str(r.invoked_by_target) ?? str(r.invoked_by),
        pausedAt: new Date(str(r.modified_at) ?? Date.now()),
      },
    ];
  });
}

/** The failure in a journal entry's JSON (a call or step that failed), or null. */
export function failureOf(entryJson: unknown): string | null {
  if (typeof entryJson !== "string") return null;
  const m = /"Failure":\{"code":(\d+),"message":"((?:[^"\\]|\\.)*)"/.exec(entryJson);
  return m ? `[${m[1]}] ${JSON.parse(`"${m[2]}"`)}` : null;
}

/** The journal's id: Restate's `inv_` ids are word characters only. */
const safeId = (id: string) => id.replace(/[^\w]/g, "");

/** The failure a `Paused` journal event carries, or null. */
export function pausedFailureOf(eventJson: unknown): string | null {
  if (typeof eventJson !== "string") return null;
  try {
    const f = (
      JSON.parse(eventJson) as { last_failure?: { error_code?: number; error_message?: string } }
    ).last_failure;
    return f?.error_message ? `[${f.error_code ?? "?"}] ${f.error_message}` : null;
  } catch {
    return null;
  }
}

/**
 * The last failure the invocation's journal holds: Restate often keeps none on the row. A call
 * that never reached its handler (the deployment unreachable) has no failed entry, only the
 * `Paused` event's last failure.
 */
async function journalFailure(admin: AdminQuery, id: string): Promise<string | null> {
  const rows = await admin(
    `SELECT entry_json FROM sys_journal WHERE id = '${safeId(id)}' AND entry_json LIKE '%"Failure"%' ORDER BY index DESC LIMIT 1`,
  );
  const found = failureOf(rows[0]?.entry_json);
  if (found) return found;
  const events = await admin(
    `SELECT event_json FROM sys_journal_events WHERE id = '${safeId(id)}' AND event_type = 'Paused' ORDER BY appended_at DESC LIMIT 1`,
  );
  return pausedFailureOf(events[0]?.event_json);
}

/**
 * A desk call Restate could not deliver: the Mac worker was off the network (asleep, lid shut,
 * tunnel down). Only Restate's own transport errors match; a desk handler that answered with
 * an error, or a letter with no error, stays a loud letter.
 */
export function deskUnreachable(l: Pick<DeadLetterRow, "target" | "error">): boolean {
  return (
    l.target.startsWith("desk/") &&
    /error when calling '[^']*': .*(connection (reset|refused|closed|error)|connect(ion)? timed? ?out|network is unreachable|tcp connect error)/i.test(
      l.error ?? "",
    )
  );
}

/** Every entry of an invocation's journal: type, name, and a failure when one is there. */
export async function journalOf(
  admin: AdminQuery,
  id: string,
): Promise<{ index: number; type: string; name: string; failure: string | null }[]> {
  const rows = await admin(
    `SELECT index, entry_type, name, entry_json FROM sys_journal WHERE id = '${safeId(id)}' ORDER BY index`,
  );
  return rows.map((r) => ({
    index: Number(r.index),
    type: String(r.entry_type ?? ""),
    name: String(r.name ?? ""),
    failure: failureOf(r.entry_json),
  }));
}

/** How deep `pausedUnder` looks: ContentPublish → sites → desk is three calls. */
const PAUSED_DEPTH = 5;

/**
 * The paused call under an invocation, itself or a call it made (to `PAUSED_DEPTH` levels; a pg
 * bridge row's Restate twin carries its id as idempotency key, so the walk crosses runtimes): its
 * target and failure, or null when nothing under it is paused. A caller waits on a paused call
 * for good, until someone retries or kills it in the dead-letter queue.
 */
export const pausedUnder =
  (admin: AdminQuery) =>
  async (invocationId: string): Promise<string | null> => {
    let ids = [safeId(invocationId)].filter(Boolean);
    for (let depth = 0; depth <= PAUSED_DEPTH && ids.length; depth++) {
      const list = ids.map((id) => `'${id}'`).join(", ");
      const rows = await admin(
        depth === 0
          ? `SELECT id, target, status, last_failure FROM sys_invocation WHERE id IN (${list})`
          : `SELECT id, target, status, last_failure FROM sys_invocation WHERE invoked_by_id IN (${list}) OR idempotency_key IN (${list})`,
      );
      const paused = rows.find((r) => r.status === "paused");
      if (paused) {
        const target = str(paused.target) ?? "a call";
        const id = str(paused.id);
        const error =
          str(paused.last_failure) ??
          (id ? await journalFailure(admin, id) : null) ??
          "no error kept";
        return `${target}: ${error}`.slice(0, 5000);
      }
      ids = rows.flatMap((r) => {
        const id = str(r.id);
        return id ? [safeId(id)] : [];
      });
    }
    return null;
  };

/** One line per letter for the alert: a pointer (`ref`, default `#<letter id>`), the error cut short. */
export function letterLine(
  l: Pick<DeadLetterRow, "id" | "target" | "key" | "error">,
  ref = `#${l.id}`,
): string {
  const what = l.key ? `${l.target} (${l.key})` : l.target;
  return `${ref} ${what}${l.error ? `: ${l.error.replace(/\s+/g, " ").slice(0, 1200)}` : ""}`;
}

interface DeadLetterDeps {
  main: Db;
  admin: AdminQuery;
  patch?: AdminPatch;
  /** Where new letters are told, and the loop's own failures. */
  notifier?: Notifier;
}

interface DeadLetterPass {
  paused: number;
  filed: number;
  cleared: number;
  told: number;
  /** Subject letters: open dead rows, new letters, letters whose row closed. */
  dead?: { open: number; filed: number; cleared: number };
}

/** A subject letter's handle: `dead:<rt.dead_subjects id>`. */
const deadKey = (id: string | number) => `dead:${id}`;
const deadIdOf = (l: Pick<DeadLetterRow, "invocationId">) =>
  l.invocationId.startsWith("dead:") ? l.invocationId.slice(5) : null;

/** Undefined table: the runtime's migration has not run here yet. */
const noTable = (e: unknown) => (e as { code?: string })?.code === "42P01";

/** The runtime's open dead rows as letters. */
function deadLetterOf(d: DeadRow): typeof deadLetters.$inferInsert {
  return {
    kind: "subject",
    invocationId: deadKey(d.id),
    target: d.handler ? `${d.service}/${d.handler}` : d.service,
    key: d.subject,
    error: d.why.slice(0, 20_000),
    invokedBy: d.by,
    pausedAt: new Date(d.at),
    service: d.service,
    subject: d.subject,
    fingerprint: d.fingerprint,
  };
}

/** File each open dead row once; end the subject letters whose row closed. */
async function fileDeadSubjects(
  main: Db,
  now: Date,
): Promise<{ open: number; filed: number; cleared: number }> {
  let open: DeadRow[];
  try {
    open = await listDead(main.$client);
  } catch (e) {
    if (noTable(e)) return { open: 0, filed: 0, cleared: 0 };
    throw e;
  }
  const filed = open.length
    ? await main
        .insert(deadLetters)
        .values(open.map(deadLetterOf))
        .onConflictDoNothing({ target: deadLetters.invocationId })
        .returning({ id: deadLetters.id })
    : [];
  const keys = new Set(open.map((d) => deadKey(d.id)));
  const gone = (
    await main
      .select()
      .from(deadLetters)
      .where(and(eq(deadLetters.kind, "subject"), isNull(deadLetters.endedAt)))
  ).filter((l) => !keys.has(l.invocationId));
  for (const l of gone) {
    const id = deadIdOf(l);
    const row = id ? await deadRow(main.$client, id) : undefined;
    await main
      .update(deadLetters)
      .set({ endedAt: now, end: "cleared", endedBy: row?.closed_by ?? "sweep" })
      .where(and(eq(deadLetters.id, l.id), isNull(deadLetters.endedAt)));
  }
  return { open: open.length, filed: filed.length, cleared: gone.length };
}

/** One sweep: file what is paused, close what no longer is, tell what is new. */
export async function deadLetterPass(deps: DeadLetterDeps, now: Date): Promise<DeadLetterPass> {
  const paused = pausedOf(await deps.admin(PAUSED_SQL));
  for (const p of paused) p.error ??= await journalFailure(deps.admin, p.invocationId);
  const filed = paused.length
    ? await deps.main
        .insert(deadLetters)
        .values(paused)
        .onConflictDoUpdate({
          // Paused again after a retry: the same invocation, open once more.
          target: deadLetters.invocationId,
          set: {
            error: sql`excluded.error`,
            pausedAt: sql`excluded.paused_at`,
            seenAt: now,
            toldAt: null,
            endedAt: null,
            end: null,
            endedBy: null,
          },
          setWhere: isNotNull(deadLetters.endedAt),
        })
        .returning({ id: deadLetters.id })
    : [];
  const ids = paused.map((p) => p.invocationId);
  const cleared = await deps.main
    .update(deadLetters)
    .set({ endedAt: now, end: "cleared", endedBy: "sweep" })
    .where(
      and(
        eq(deadLetters.kind, "invocation"),
        isNull(deadLetters.endedAt),
        ids.length ? notInArray(deadLetters.invocationId, ids) : undefined,
      ),
    )
    .returning({ id: deadLetters.id });
  const dead = await fileDeadSubjects(deps.main, now);
  const untold = await deps.main
    .select()
    .from(deadLetters)
    .where(and(isNull(deadLetters.endedAt), isNull(deadLetters.toldAt)))
    .orderBy(asc(deadLetters.id));
  // Desk calls lost to the Mac sleeping are posted silent; everything else pings.
  // A service in another namespace (careers): its owner acts through `durable` with rt ids.
  const spaces = untold.length
    ? await serviceNamespaces(deps.main.$client).catch((e: unknown) => {
        if (noTable(e)) return new Map<string, string>();
        throw e;
      })
    : new Map<string, string>();
  const outside = (l: DeadLetterRow) => {
    const n = spaces.get(l.service ?? l.target.split("/")[0] ?? "");
    return n !== undefined && n !== "wren";
  };
  const subjects = untold.filter((l) => l.kind === "subject");
  const calls = untold.filter((l) => l.kind !== "subject");
  const asleep = calls.filter(deskUnreachable);
  const loud = calls.filter((l) => !deskUnreachable(l));
  const tell = async (
    letters: DeadLetterRow[],
    title: string,
    footer: string,
    level: "info" | "warning",
    line: (l: DeadLetterRow) => string = (l) => letterLine(l),
  ): Promise<number> => {
    if (!letters.length || !deps.notifier) return 0;
    const sent = await deps.notifier.notify(
      title,
      [
        ...letters.slice(0, 10).map(line),
        letters.length > 10 ? `…and ${letters.length - 10} more` : null,
        footer,
      ]
        .filter(Boolean)
        .join("\n"),
      level,
    );
    if (!sent) return 0;
    await deps.main
      .update(deadLetters)
      .set({ toldAt: now })
      .where(
        inArray(
          deadLetters.id,
          letters.map((l) => l.id),
        ),
      );
    return letters.length;
  };
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const callsTitle = (k: number) =>
    `${n(k, "dead letter", "dead letters")}: Restate gave up on ${k === 1 ? "a call" : "calls"}`;
  const subjectsTitle = (k: number) =>
    `${n(k, "dead subject", "dead subjects")}: the same failure kept coming back, held until someone acts`;
  const [loudOut, loudOwn] = [loud.filter(outside), loud.filter((l) => !outside(l))];
  const [subjectsOut, subjectsOwn] = [
    subjects.filter(outside),
    subjects.filter((l) => !outside(l)),
  ];
  const told =
    (await tell(
      loudOwn,
      callsTitle(loudOwn.length),
      "`wren dlq show <id>`, then `retry`, `kill` or `drop`.",
      "warning",
    )) +
    (await tell(
      loudOut,
      callsTitle(loudOut.length),
      "`durable runs show <id>`, then `retry` or `kill`.",
      "warning",
      (l) => letterLine(l, l.invocationId),
    )) +
    (await tell(
      subjectsOwn,
      subjectsTitle(subjectsOwn.length),
      "`wren dlq show <id>`, then `retry` (`--release-only`: no re-send) or `drop`.",
      "warning",
    )) +
    (await tell(
      subjectsOut,
      subjectsTitle(subjectsOut.length),
      "`durable dlq show <id>`, then `retry` or `drop`.",
      "warning",
      (l) => letterLine(l, `#${deadIdOf(l) ?? "?"}`),
    )) +
    (await tell(
      asleep,
      `${n(asleep.length, "desk call", "desk calls")} parked: the Mac worker was unreachable (likely asleep or offline)`,
      "Loops read again on their next pass. Clear with `wren dlq kill <id>` once the Mac is back.",
      "info",
    ));
  return { paused: paused.length, filed: filed.length, cleared: cleared.length, told, dead };
}

/** Open letters, oldest first; with `all`, the ended ones too, newest first. */
export async function deadLetterList(main: Db, all = false): Promise<DeadLetterRow[]> {
  return all
    ? main.select().from(deadLetters).orderBy(desc(deadLetters.id)).limit(200)
    : main
        .select()
        .from(deadLetters)
        .where(isNull(deadLetters.endedAt))
        .orderBy(asc(deadLetters.pausedAt));
}

export async function deadLetter(main: Db, id: number): Promise<DeadLetterRow | null> {
  const [row] = await main.select().from(deadLetters).where(eq(deadLetters.id, id));
  return row ?? null;
}

export type DeadLetterAct = "retry" | "kill" | "drop";
const ENDS: Record<DeadLetterAct, DeadLetterEnd> = {
  retry: "retried",
  kill: "killed",
  drop: "dropped",
};
// A retry runs on the newest deployment: pinned to the one it started on, a call replays the bug
// the fix shipped for and pauses again (10-11, 10-13, 10-15).
const ADMIN: Partial<Record<DeadLetterAct, string>> = {
  retry: "resume?deployment=latest",
  kill: "kill",
};

/**
 * End one open letter. `retry` resumes the invocation where it stopped, on the newest
 * deployment (a journal the new code can't replay pauses it again); `kill` ends it with an error its caller sees; `drop` only closes the
 * row. A retry that pauses again comes back as the same letter, reopened.
 */
export async function endDeadLetter(
  deps: Pick<DeadLetterDeps, "main" | "patch">,
  id: number,
  act: DeadLetterAct,
  by: string,
  now: Date = new Date(),
  o: { releaseOnly?: boolean } = {},
): Promise<DeadLetterRow & { sent?: string | null }> {
  const row = await deadLetter(deps.main, id);
  if (!row) throw new Error(`no dead letter #${id}`);
  if (row.endedAt) throw new Error(`#${id} already ended: ${row.end} by ${row.endedBy}`);
  const verb = ADMIN[act];
  let sent: string | null | undefined;
  if (row.kind === "subject") {
    // the run already ended (killed); the subject's hold is what a person lifts
    if (act === "kill") throw new Error(`#${id} is a subject letter: retry or drop`);
    const deadId = deadIdOf(row);
    if (!deadId) throw new Error(`#${id}: no dead row id in ${row.invocationId}`);
    const retry = act === "retry";
    ({ sent } = await closeDead(deps.main.$client, {
      id: deadId,
      by,
      release: retry,
      ...(retry && !o.releaseOnly ? { resend: { idem: `retry:${id}` } } : {}),
    }));
  } else if (verb) {
    if (!deps.patch) throw new Error(`${act} needs the runtime admin`);
    await deps.patch(`/invocations/${encodeURIComponent(row.invocationId)}/${verb}`);
  }
  const [ended] = await deps.main
    .update(deadLetters)
    .set({ endedAt: now, end: ENDS[act], endedBy: by })
    .where(and(eq(deadLetters.id, id), isNull(deadLetters.endedAt)))
    .returning();
  if (!ended) throw new Error(`#${id} ended while this ran`);
  return sent === undefined ? ended : { ...ended, sent };
}

/**
 * Park a subject by hand (`wren dlq park`): the runtime holds it dead, filed as a letter now.
 * The open row already there stands.
 */
export async function parkSubject(
  main: Db,
  p: { service: string; subject: string; why: string; by: string },
  now: Date = new Date(),
): Promise<DeadLetterRow> {
  const d = await park(main.$client, p);
  await fileDeadSubjects(main, now);
  const [row] = await main
    .select()
    .from(deadLetters)
    .where(eq(deadLetters.invocationId, deadKey(d.id)));
  if (!row) throw new Error(`dead row ${d.id} not filed`);
  return row;
}

/** `DeadLetterFile/all`: one sweep every ten minutes. */
export function makeDeadLetterFile(deps: DeadLetterDeps) {
  return makeLoopObject("DeadLetterFile", async (ctx: restate.ObjectContext) => {
    return (await runPass<DeadLetterPass>(ctx, deps.main, {
      name: "sweep",
      ledger: { command: "dlq sweep", argv: { daemon: true } },
      body: (_runId, now) => deadLetterPass(deps, now),
      delayAfter: () => DEAD_LETTERS_EVERY_MS,
      retryMs: DEAD_LETTERS_EVERY_MS,
      ...(deps.notifier ? { notifier: deps.notifier } : {}),
    })) as PassOutcome<DeadLetterPass>;
  });
}

export type DeadLetterFile = ReturnType<typeof makeDeadLetterFile>;
