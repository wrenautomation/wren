/**
 * Granule's marks in dev Storybook (WA-1632): vireo notes on prod through `prod-wren.mjs variants`
 * (store option A, vireo `designs/2026-12-07-granule.md`), the session woken through Devboard's
 * notify. The journal and Granule's tune log sit beside tune.json, gitignored.
 */
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Mark } from "@william_jin/granule";
import { vireoMarks } from "@wren/variants/mark-store";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEVBOARD = "http://127.0.0.1:3100";

/** `node scripts/prod-wren.mjs variants …`; the note is the person's, not a session's */
const run = (args: string[]) =>
  new Promise<string>((done, fail) => {
    const { CLAUDECODE: _c, WREN_AGENT_TURN_FILE: _t, ...env } = process.env;
    const p = spawn(process.execPath, ["scripts/prod-wren.mjs", "variants", ...args], {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    p.stdout.on("data", (b) => {
      out += b;
    });
    p.stderr.on("data", (b) => {
      err += b;
    });
    p.on("error", fail);
    p.on("close", (code) =>
      code === 0 ? done(out) : fail(new Error(err.trim().split("\n").at(-1) || `exit ${code}`)),
    );
  });

type Session = { watch: string; name: string };
const sessions = async (): Promise<Session[]> => {
  const r = await fetch(`${DEVBOARD}/api/sessions`, { signal: AbortSignal.timeout(2000) });
  return ((await r.json()) as { sessions: Session[] }).sessions;
};

export function wrenMarks(tune: string) {
  return vireoMarks({
    run,
    journal: join(dirname(tune), "marks.journal.jsonl"),
    version: async () => {
      const t = JSON.parse(readFileSync(tune, "utf8")) as {
        knobs: Record<string, { value: unknown }>;
      };
      return {
        params: Object.fromEntries(Object.entries(t.knobs).map(([k, v]) => [k, v.value])),
        change: execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT })
          .toString()
          .trim(),
      };
    },
    // by name; autobrowse's task sessions are not for marks
    targets: async () =>
      (await sessions().catch(() => [])).map((s) => s.name).filter((n) => !n.startsWith("task-p-")),
    wake: async (m: Mark, at) => {
      const s = (await sessions()).find((x) => x.name === m.to);
      if (!s) throw new Error(`no session ${m.to}`);
      const story = m.where.story;
      const r = await fetch(`${DEVBOARD}/api/notify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: s.watch,
          text: `Mark on ${m.where.component ?? m.where.selector}: ${m.note}\nvireo note ${at.note} on ${at.subject}; answer it in the next version (wren variants add, answers).${m.shot ? `\nShot: ${m.shot}` : ""}`,
          link: story ? `${new URL(m.where.url).origin}/?path=/story/${story}` : m.where.url,
        }),
      });
      if (!r.ok) throw new Error(`Devboard said ${r.status}`);
    },
  });
}
