/**
 * `UsernameProbe/<username>/probe`: one username on the frozen site list (WA-1471,
 * designs/2026-11-30-username-probe.md). `wren people probe` queues the row and sends its id; a
 * key is one username, so two probes of one name never overlap. The box serves one run at a time.
 *
 * `UsernameProbe/<schedule>/canary`: the daily self-check of every site (`rt.schedules` row
 * `username-probe-canary`). A broken site reads `unchecked` in probes until a green canary.
 *
 * Residential exit (Decision 3, WA-1477): the canary checks every site through the proxy too; a
 * probe sends a site again through it when the box IP said `unknown` and the canary passed the
 * site there. Both under `research.username-probe-residential`, counted before each send.
 */

import type { Fetcher } from "@william_jin/read/fetch";
import { finishRun, openRun } from "@wren/core";
import type { Notifier } from "@wren/core/notify";
import { exclusiveHandler } from "@wren/core/restate";
import type { Db } from "@wren/db";
import * as restate from "@wren/runtime";
import { z } from "zod";
import { readProfileFacts } from "../people/profile-research.js";
import {
  canaryChanges,
  canaryResults,
  failUsernameProbe,
  finishCanary,
  lastCanary,
  openCanary,
  type ProbeAnswer,
  probeFindings,
  type Recheck,
  readKnownLinks,
  readUsernameProbe,
  recheckSites,
  recordLinks,
  recordProbe,
  type SelfCheckAnswer,
  spendResidential,
  type UsernameBox,
  withCanary,
  withResidential,
  writeProbeFindings,
} from "../people/username-probe.js";
import type { UsernameCanaryVerdict } from "../username-probes-schema.js";
import { USERNAME_SITES } from "../username-sites.js";

const PROBE_COMMAND = "people probe";
const CANARY_COMMAND = "people probe canary";

const PROBE = z.looseObject({
  probeId: z.number().int().describe("The queued probe (username_probes id) to carry out"),
});
interface ProbeInput {
  probeId: number;
}
const CANARY = z.looseObject({});

export interface UsernameProbeStats {
  state: "done" | "failed" | "skipped";
  claimed: number;
  findings: number;
  /** sites sent again through the residential exit, and those it answered */
  rechecked?: number;
  rescued?: number;
  recheckNote?: string | null;
  error?: string;
}
export interface UsernameCanaryStats {
  canaryId: number;
  ok: number;
  refused: string[];
  broken: string[];
  worse: string[];
  back: string[];
  /** sites the residential exit passed; null: it did not run (`residentialNote`) */
  residentialOk: string[] | null;
  residentialNote: string | null;
}

const BOX_RETRY = { maxRetryAttempts: 4, initialRetryInterval: 30_000, retryIntervalFactor: 2 };
const errorOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

interface UsernameProbeDeps {
  db: Db;
  box: UsernameBox;
  /** link-in-bio pages; null = bios only */
  fetcher: Fetcher | null;
  notifier?: Notifier;
}

export function makeUsernameProbe(deps: UsernameProbeDeps) {
  const { db, box } = deps;
  return restate.object({
    name: "UsernameProbe",
    handlers: {
      probe: exclusiveHandler(
        { input: PROBE },
        async (ctx: restate.ObjectContext, input: ProbeInput): Promise<UsernameProbeStats> => {
          const probeId = input.probeId;
          const row = await ctx.run("read", async () => {
            const r = await readUsernameProbe(db, probeId);
            return r ? { username: r.username, profileId: r.profileId, state: r.state } : null;
          });
          if (row?.state !== "running") return { state: "skipped", claimed: 0, findings: 0 };
          const runId = await ctx.run("open run", async () => {
            const run = await openRun(db, {
              command: PROBE_COMMAND,
              argv: { username: row.username, probeId, profileId: row.profileId },
              niche: null,
              model: null,
            });
            return run.id;
          });
          // A crash here probes again on the retry; a busy box (503) waits and tries again.
          let direct: ProbeAnswer;
          try {
            direct = await ctx.run("box", () => box.probe(row.username), BOX_RETRY);
          } catch (err) {
            const error = errorOf(err);
            await ctx.run("fail", () => failUsernameProbe(db, probeId, error));
            const stats: UsernameProbeStats = { state: "failed", claimed: 0, findings: 0, error };
            await ctx.run("finish run", () => finishRun(db, runId, stats));
            return stats;
          }
          // Its own step, never thrown: a proxy failure keeps the box IP's answers and is not
          // retried, so it never sends the direct probe or the spend again.
          const recheck = await ctx.run("residential", async (): Promise<Recheck> => {
            const asked = recheckSites(direct.sites, await lastCanary(db));
            if (!asked.length) return { asked, sent: [], answer: null, note: null };
            const sent = asked.slice(0, await spendResidential(db, probeId, asked.length));
            if (!sent.length)
              return { asked, sent, answer: null, note: "daily residential cap reached" };
            try {
              const answer = await box.probe(row.username, { exit: "residential", sites: sent });
              const note = sent.length < asked.length ? "daily residential cap reached" : null;
              return { asked, sent, answer, note };
            } catch (err) {
              return {
                asked,
                sent: [],
                answer: null,
                note: `residential recheck failed: ${errorOf(err)}`,
              };
            }
          });
          const sites = await ctx.run("record", async () => {
            const read = withCanary(withResidential(direct.sites, recheck), await lastCanary(db));
            const seconds = direct.seconds + (recheck.answer?.seconds ?? 0);
            await recordProbe(db, probeId, direct, read, seconds);
            return read;
          });
          const claimed = Object.values(sites).filter((s) => s.status === "claimed").length;
          let findings = 0;
          const profileId = row.profileId;
          if (profileId) {
            const known = await ctx.run("links", async () => {
              const links = await readKnownLinks(db, profileId, deps.fetcher);
              await recordLinks(db, probeId, links);
              return links;
            });
            findings = await ctx.run("findings", async () => {
              const facts = await readProfileFacts(db, profileId);
              const rows = probeFindings(probeId, row.username, sites, facts, known);
              return writeProbeFindings(db, profileId, rows);
            });
          }
          const stats: UsernameProbeStats = {
            state: "done",
            claimed,
            findings,
            rechecked: recheck.sent.length,
            rescued: Object.values(sites).filter((s) => s.exit === "residential").length,
            recheckNote: recheck.note,
          };
          await ctx.run("finish run", () => finishRun(db, runId, stats));
          return stats;
        },
      ),
      canary: exclusiveHandler(
        { input: CANARY },
        async (ctx: restate.ObjectContext): Promise<UsernameCanaryStats> => {
          const runId = await ctx.run("open run", async () => {
            const run = await openRun(db, {
              command: CANARY_COMMAND,
              argv: { key: ctx.key },
              niche: null,
              model: null,
            });
            return run.id;
          });
          const canaryId = await ctx.run("open row", () =>
            openCanary(db, { why: "daily canary", by: `schedule:${ctx.key}` }),
          );
          let direct: SelfCheckAnswer;
          try {
            direct = await ctx.run("self-check", () => box.selfCheck(), BOX_RETRY);
          } catch (err) {
            const error = errorOf(err);
            await ctx.run("fail", () => failUsernameProbe(db, canaryId, error));
            await ctx.run("finish run", () => finishRun(db, runId, { canaryId, error }));
            throw err;
          }
          // every site through the proxy too, so a probe knows where a recheck is trusted
          const residential = await ctx.run(
            "residential self-check",
            async (): Promise<{ answer: SelfCheckAnswer | null; note: string | null }> => {
              const names = Object.keys(USERNAME_SITES.sites);
              const sent = names.slice(0, await spendResidential(db, canaryId, names.length, 2));
              if (!sent.length) return { answer: null, note: "daily residential cap reached" };
              try {
                const answer = await box.selfCheck({ exit: "residential", sites: sent });
                return {
                  answer,
                  note: sent.length < names.length ? "daily residential cap reached" : null,
                };
              } catch (err) {
                return { answer: null, note: `residential self-check failed: ${errorOf(err)}` };
              }
            },
          );
          const stats = await ctx.run("finish", async (): Promise<UsernameCanaryStats> => {
            const before = await lastCanary(db, canaryId);
            const now = canaryResults(direct, residential.answer, residential.note);
            await finishCanary(db, canaryId, {
              answer: direct,
              seconds: direct.seconds + (residential.answer?.seconds ?? 0),
              results: now,
            });
            const { worse, back } = canaryChanges(before?.sites ?? null, now);
            const of = (v: string) =>
              Object.entries(now)
                .filter(([, s]) => s.verdict === v)
                .map(([n]) => n);
            return {
              canaryId,
              ok: of("ok").length,
              refused: of("refused"),
              broken: of("broken"),
              worse,
              back,
              residentialOk: residential.answer
                ? Object.entries(now)
                    .filter(([, s]) => s.residential?.verdict === "ok")
                    .map(([n]) => n)
                : null,
              residentialNote: residential.note,
            };
          });
          if ((stats.worse.length || stats.back.length) && deps.notifier) {
            const notifier = deps.notifier;
            await ctx.run("notify", async () => {
              const row = await readUsernameProbe(db, stats.canaryId);
              const verdicts = (row?.results ?? {}) as Record<string, UsernameCanaryVerdict>;
              const proxied = (n: string) => {
                const r = verdicts[n]?.residential;
                return r ? ` Residential: ${r.verdict}.` : "";
              };
              const lines = [
                ...stats.worse.map(
                  (n) =>
                    `${n}: ${verdicts[n]?.verdict === "broken" ? "broken, reads unchecked" : "refused on the box IP"}. ${(verdicts[n]?.issues ?? []).join("; ")}${proxied(n)}`,
                ),
                ...stats.back.map((n) => `${n}: ok again`),
                ...(stats.residentialNote ? [stats.residentialNote] : []),
              ];
              await notifier.notify(
                `Username probe canary: ${stats.worse.length} sites worse, ${stats.back.length} back`,
                lines.join("\n"),
                "info",
              );
            });
          }
          await ctx.run("finish run", () => finishRun(db, runId, stats));
          return stats;
        },
      ),
    },
  });
}

export type UsernameProbeObject = ReturnType<typeof makeUsernameProbe>;
export const USERNAME_PROBE = { name: "UsernameProbe" } as const;
