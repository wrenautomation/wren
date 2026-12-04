/**
 * Queue health rules (designs/2026-12-04-queue-health.md). Pure: health-bin.ts reads the files and
 * databases. Lines from the 12-01..12-04 replay; run time is printed, never alerted (it fired ~25×/day).
 */

/** `uses: {}` pools: the CPU gate never holds them, so a wait means the host is not claiming. */
export const LIGHT = ["CareersScan", "CareersSheetSync", "CareersMail"];
/** Backlog pools: waiting is normal (48 applies ≈ 2 h); a stall shows as no progress. */
export const BACKLOG = ["CareersApply", "CareersDraft", "CareersPrepare", "CareersAgentTask"];

const MIN = 60_000;
const AGENT_STALE = 3 * MIN; // host.json every 30 s
const CLAIM_WAIT = 30 * MIN;
const NO_PROGRESS = 120 * MIN;
const FAIL = { ends: 10, bad: 3, share: 0.2 }; // 5 ends fired on 1-2 failures
const SITE = { n: 10, share: 0.5, close: 0.35 }; // 7 days: icims 74%, the rest 10-18%; close lower: no flap at 10/20

export interface HealthInput {
  now: number;
  /** `host.json` updatedAt; null when missing */
  hostAt: string | null;
  /** William's hub pause (controls.json) */
  paused: boolean;
  /** per service: ms since the oldest due row's run_at; absent = none due */
  dueMs: Record<string, number>;
  /** per service: ms since the newest completed_at (1 day); absent = none */
  endMs: Record<string, number>;
  /** host log `end` lines, last 60 min */
  ends: Array<{ job: string; bad: boolean }>;
  /** per site: the last 20 end states in 7 days */
  sites: Array<{ site: string; n: number; bad: number }>;
  /** a database that did not answer: name → error */
  down: Record<string, string>;
}

/** A host log `end` line that failed: exit not 0 or 75, a signal, or a timeout. Agent stops (pause, cancel) carry `ended`. */
export const badEnd = (l: Record<string, unknown>) =>
  l.ended === "timeout" || (!l.ended && (l.signal != null || (l.code !== 0 && l.code !== 75)));

/** Failing checks: id → message. `open`: last run's failing checks (site close line, skipped sources). */
export function evaluate(h: HealthInput, open: Record<string, string> = {}): Map<string, string> {
  const out = new Map<string, string>();
  const min = (ms: number) => Math.round(ms / MIN);
  for (const [db, err] of Object.entries(h.down))
    out.set(`db:${db}`, `the ${db} database did not answer: ${err}`);

  const age = h.hostAt ? h.now - Date.parse(h.hostAt) : Number.POSITIVE_INFINITY;
  if (!(age <= AGENT_STALE))
    out.set(
      "agent",
      `the host agent is silent: host.json is ${h.hostAt ? `${min(age)} min old` : "missing"} (normal: under 1 min). Log ~/Library/Logs/wren/host-agent.log`,
    );

  if (!h.paused && !h.down.wren) {
    for (const s of LIGHT) {
      const due = h.dueMs[s];
      if (due !== undefined && due > CLAIM_WAIT)
        out.set(
          `claiming:${s}`,
          `the host is not claiming: ${s} has waited ${min(due)} min (normal: under 2 min)`,
        );
    }
    for (const s of BACKLOG) {
      const due = h.dueMs[s];
      const end = h.endMs[s] ?? Number.POSITIVE_INFINITY;
      if (due !== undefined && due > NO_PROGRESS && end > NO_PROGRESS)
        out.set(
          `progress:${s}`,
          `${s} made no progress: a row has waited ${min(due)} min and no run finished in ${min(NO_PROGRESS)} min`,
        );
    }
  }

  const byJob = new Map<string, { n: number; bad: number }>();
  for (const e of h.ends) {
    const c = byJob.get(e.job) ?? { n: 0, bad: 0 };
    c.n++;
    if (e.bad) c.bad++;
    byJob.set(e.job, c);
  }
  for (const [job, c] of byJob)
    if (c.n >= FAIL.ends && c.bad >= FAIL.bad && c.bad / c.n >= FAIL.share)
      out.set(
        `fails:${job}`,
        `${job} is failing: ${c.bad} of ${c.n} runs in the last hour (${Math.round((100 * c.bad) / c.n)}%). Log ~/Library/Logs/wren/jobs/${job}.log`,
      );

  for (const s of h.sites)
    if (s.n >= SITE.n && s.bad / s.n >= (`site:${s.site}` in open ? SITE.close : SITE.share))
      out.set(
        `site:${s.site}`,
        `${s.site} applications are failing: ${s.bad} of the last ${s.n} ended needs-human or dead (normal: under 20%)`,
      );

  // a check that did not run stays as it was: no "OK again" on a database blip or a pause
  const skipped = [
    ...(h.paused || h.down.wren ? ["claiming:", "progress:"] : []),
    ...(h.down.careers ? ["site:"] : []),
  ];
  for (const [id, m] of Object.entries(open))
    if (skipped.some((p) => id.startsWith(p))) out.set(id, m);
  return out;
}

/** What changed since the last run: checks that opened (id, message) and closed (id, its old message). */
export function changes(open: Record<string, string>, now: Map<string, string>) {
  const opened = [...now].filter(([id]) => !(id in open));
  const closed = Object.entries(open).filter(([id]) => !now.has(id));
  return { opened, closed };
}

/** One Discord message for a run's changes; null when nothing changed. Pings on a new failure only. */
export function message(c: ReturnType<typeof changes>, ping: string | undefined): string | null {
  if (!c.opened.length && !c.closed.length) return null;
  const lines = [
    ...c.opened.map(([, m]) => `Queue health: ${m}`),
    ...c.closed.map(([, m]) => `Queue health OK again: ${m}`),
  ];
  return `${c.opened.length && ping ? `<@${ping}> ` : ""}${lines.join("\n")}`.slice(0, 1900);
}
