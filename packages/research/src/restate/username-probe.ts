/**
 * `UsernameProbe/<username>/probe`: one username on the frozen site list (WA-1471,
 * designs/2026-11-30-username-probe.md). `wren people probe` queues the row and sends its id; a
 * key is one username, so two probes of one name never overlap. The box serves one run at a time.
 *
 * `UsernameProbe/<schedule>/canary`: the daily self-check of every site (`rt.schedules` row
 * `username-probe-canary`). A broken site reads `unchecked` in probes until a green canary.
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
  type ProbeAnswer,
  probeFindings,
  readKnownLinks,
  readUsernameProbe,
  recordLinks,
  recordProbe,
  type UsernameBox,
  withCanary,
  writeProbeFindings,
} from "../people/username-probe.js";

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
  error?: string;
}
export interface UsernameCanaryStats {
  canaryId: number;
  ok: number;
  refused: string[];
  broken: string[];
  worse: string[];
  back: string[];
}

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
          let sites: ProbeAnswer["sites"];
          try {
            sites = await ctx.run(
              "box",
              async () => {
                const answer = await box.probe(row.username);
                const read = withCanary(answer.sites, await lastCanary(db));
                await recordProbe(db, probeId, answer, read);
                return read;
              },
              { maxRetryAttempts: 4, initialRetryInterval: 30_000, retryIntervalFactor: 2 },
            );
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            await ctx.run("fail", () => failUsernameProbe(db, probeId, error));
            const stats: UsernameProbeStats = { state: "failed", claimed: 0, findings: 0, error };
            await ctx.run("finish run", () => finishRun(db, runId, stats));
            return stats;
          }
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
          const stats: UsernameProbeStats = { state: "done", claimed, findings };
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
          const stats = await ctx.run(
            "self-check",
            async (): Promise<UsernameCanaryStats> => {
              const before = await lastCanary(db);
              const answer = await box.selfCheck();
              const now = canaryResults(answer);
              const canaryId = await finishCanary(db, {
                why: "daily canary",
                by: `schedule:${ctx.key}`,
                answer,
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
              };
            },
            { maxRetryAttempts: 4, initialRetryInterval: 30_000, retryIntervalFactor: 2 },
          );
          if ((stats.worse.length || stats.back.length) && deps.notifier) {
            const notifier = deps.notifier;
            await ctx.run("notify", async () => {
              const row = await readUsernameProbe(db, stats.canaryId);
              const verdicts = (row?.results ?? {}) as Record<
                string,
                { verdict: string; issues: string[] }
              >;
              const lines = [
                ...stats.worse.map(
                  (n) =>
                    `${n}: ${verdicts[n]?.verdict === "broken" ? "broken, reads unchecked" : "refused on the box IP"}. ${(verdicts[n]?.issues ?? []).join("; ")}`,
                ),
                ...stats.back.map((n) => `${n}: ok again`),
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
