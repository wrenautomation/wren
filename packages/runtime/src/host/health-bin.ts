/**
 * Queue health checker (designs/2026-12-04-queue-health.md): launchd every 5 min, its own process.
 * Reads host.json, controls.json, the host log and both databases (read only); posts opened and
 * closed checks to Discord. `--print`: checks and run times to stdout, no post, no state.
 * `--test-alert`: one test post with the mention.
 */
import { mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseEnv } from "node:util";
import postgres from "postgres";
import { readControls } from "./controls.js";
import { FEEDS } from "./feed.js";
import { BACKLOG, badEnd, changes, evaluate, type HealthInput, LIGHT, message } from "./health.js";

const root = process.env.WREN_ROOT ?? process.cwd();
const home = homedir();
const env = parseEnv(readFileSync(join(root, "deploy/prod.env"), "utf8"));
const careersEnv = parseEnv(readFileSync(join(home, ".config/careers/env"), "utf8"));
const hook = env.WREN_DISCORD_WEBHOOK_URL;
const ping = env.WREN_DISCORD_PING_USER_ID;
const STATE = join(home, ".local/state/queue-health/open.json");
const LOG = join(home, "Library/Logs/wren/host-agent.log");
const print = process.argv.includes("--print");

async function post(content: string) {
  if (!hook) throw new Error("deploy/prod.env lacks WREN_DISCORD_WEBHOOK_URL");
  const res = await fetch(hook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { users: ping ? [ping] : [] } }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`discord: ${res.status} ${await res.text()}`);
}

if (process.argv.includes("--test-alert")) {
  await post(`${ping ? `<@${ping}> ` : ""}Queue health test: alerts reach this channel.`);
  console.log("test alert sent");
  process.exit(0);
}

const now = Date.now();
const MIN = 60_000;

/** Last `bytes` of the host log as JSON lines. */
function logTail(bytes: number): Array<Record<string, unknown> & { at: string; m: string }> {
  const size = statSync(LOG).size;
  const buf = Buffer.alloc(Math.min(bytes, size));
  const fd = openSync(LOG, "r");
  readSync(fd, buf, 0, buf.length, size - buf.length);
  return buf
    .toString("utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        const v = JSON.parse(l);
        return v && typeof v.m === "string" ? [v] : [];
      } catch {
        return [];
      }
    });
}

const lines = logTail(8 * 1024 * 1024);
const since = (ms: number) => lines.filter((l) => now - Date.parse(l.at) <= ms);
const ends = since(60 * MIN)
  .filter((l) => l.m === "end")
  .map((l) => ({ job: String(l.job), bad: badEnd(l) }));

let hostAt: string | null = null;
try {
  hostAt = JSON.parse(readFileSync(join(FEEDS, "host.json"), "utf8")).updatedAt ?? null;
} catch {}
const paused = readControls(join(home, ".local/state/host-agent/controls.json")).pause !== null;

const down: Record<string, string> = {};
async function readOnly<T>(
  name: string,
  url: string | undefined,
  q: (sql: postgres.Sql) => Promise<T>,
) {
  if (!url) {
    down[name] = "no URL";
    return null;
  }
  const sql = postgres(url, { max: 1, connect_timeout: 15, idle_timeout: 1, onnotice: () => {} });
  try {
    return (await sql.begin("read only", (tx) => q(tx as unknown as postgres.Sql))) as T;
  } catch (e) {
    down[name] = String((e as Error).message ?? e).split("\n")[0] ?? "";
    return null;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const SERVICES = [...LIGHT, ...BACKLOG];
const wren = await readOnly("wren", env.WREN_DATABASE_URL, async (sql) => {
  // unclaimed due rows; a row behind another's exclusive key lock waits by design
  const due = await sql<{ service: string; ms: number }[]>`
    SELECT i.service, extract(epoch FROM now() - min(i.run_at)) * 1000 AS ms
    FROM rt.invocations i
    WHERE i.service = ANY(${SERVICES}) AND i.status IN ('pending', 'suspended') AND i.run_at < now()
      AND NOT (i.exclusive AND NOT i.holds AND EXISTS (
        SELECT 1 FROM rt.invocations h WHERE h.holds AND h.service = i.service AND h.key = i.key))
    GROUP BY 1`;
  const end = await sql<{ service: string; ms: number }[]>`
    SELECT service, extract(epoch FROM now() - max(completed_at)) * 1000 AS ms
    FROM rt.invocations
    WHERE service = ANY(${SERVICES}) AND completed_at > now() - interval '1 day'
    GROUP BY 1`;
  return { due, end };
});
const sites = await readOnly(
  "careers",
  careersEnv.CAREERS_DATABASE_URL,
  (sql) =>
    sql<{ site: string; n: number; bad: number }[]>`
    SELECT site, count(*)::int AS n, (count(*) FILTER (WHERE status IN ('needs-human', 'dead')))::int AS bad
    FROM (SELECT site, status, row_number() OVER (PARTITION BY site ORDER BY updated_at DESC) AS r
      FROM postings
      WHERE site IS NOT NULL AND updated_at > now() - interval '7 days'
        AND status IN ('applied', 'confirmed', 'oa', 'assessment', 'interview', 'offer', 'rejected',
          'needs-human', 'dead')) t
    WHERE r <= 20 GROUP BY 1`,
);

const byService = (rows: { service: string; ms: number }[] = []) =>
  Object.fromEntries(rows.map((r) => [r.service, Number(r.ms)]));
const input: HealthInput = {
  now,
  hostAt,
  paused,
  dueMs: byService(wren?.due),
  endMs: byService(wren?.end),
  ends,
  sites: sites ?? [],
  down,
};
let open: Record<string, string> = {};
try {
  open = JSON.parse(readFileSync(STATE, "utf8"));
} catch {}
const failing = evaluate(input, open);

if (print) {
  console.log(
    failing.size ? [...failing.values()].map((m) => `FAIL ${m}`).join("\n") : "all checks ok",
  );
  console.log(
    JSON.stringify({ paused, hostAt, dueMs: input.dueMs, endMs: input.endMs, sites: input.sites }),
  );
  const ms = new Map<string, number[]>();
  for (const l of since(24 * 60 * MIN))
    if (l.m === "end" && typeof l.ms === "number")
      ms.set(String(l.job), [...(ms.get(String(l.job)) ?? []), l.ms]);
  const pct = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0;
  for (const [job, a] of ms) {
    a.sort((x, y) => x - y);
    console.log(
      `${job}: ${a.length} runs in 24 h, p50 ${Math.round(pct(a, 0.5) / 1000)} s, p90 ${Math.round(pct(a, 0.9) / 1000)} s`,
    );
  }
  // load gate: `waiting` opens a hold, `resumed` closes it
  let held = 0;
  let from: number | null = null;
  for (const l of lines) {
    const t = Math.max(Date.parse(l.at), now - 60 * MIN);
    if (l.m === "waiting" && from === null) from = t;
    if (l.m.startsWith("resumed") && from !== null) {
      held += Math.max(0, t - from);
      from = null;
    }
  }
  if (from !== null) held += now - from;
  console.log(`load gate held runs ${Math.round((100 * held) / (60 * MIN))}% of the last hour`);
  process.exit(0);
}

const text = message(changes(open, failing), ping);
if (text) await post(text); // throws: exit 1, state unsaved, the next run tries again
mkdirSync(dirname(STATE), { recursive: true });
writeFileSync(STATE, JSON.stringify(Object.fromEntries(failing), null, 2));
console.log(`${new Date(now).toISOString()} ${failing.size} failing${text ? ", posted" : ""}`);
