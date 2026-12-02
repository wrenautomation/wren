/**
 * The host agent's process: wires the core (agent.ts) to this machine. Bundled by install.sh;
 * launchd runs the bundle. Config: argv[2], else <wren>/deploy/mac/host-agent.json.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "node:path";
import { parseEnv, promisify } from "node:util";
import type { Load } from "./admission.js";
import { type Door, startAgent } from "./agent.js";
import { readConfig } from "./config.js";
import { FEEDS } from "./feed.js";

declare const __BUILD__: string | undefined;
const build = typeof __BUILD__ === "string" ? __BUILD__ : "dev";

const root = process.env.WREN_ROOT ?? process.cwd();
const config = readConfig(process.argv[2] ?? join(root, "deploy/mac/host-agent.json"));
// dotenv, or a JSON object (scripts/secrets.mjs `parse`)
const tokenText = readFileSync(config.token.file, "utf8").trim();
const token = (tokenText.startsWith("{") ? JSON.parse(tokenText) : parseEnv(tokenText))[
  config.token.key
] as string | undefined;
if (!token) throw new Error(`${config.token.file} lacks ${config.token.key}`);
const base = config.door.replace(/\/$/, "");

const door: Door = async (path, body, signal) => {
  const timeout = AbortSignal.timeout(path === "/rt/claim" ? 40_000 : 30_000);
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {}
  return { status: res.status, json };
};

const load = async (): Promise<Load> => {
  const t0 = Date.now();
  const { stdout } = await promisify(execFile)("autobrowse", ["load", "--json"], {
    timeout: 20_000,
    maxBuffer: 4 * 1024 * 1024,
  }).catch((e: { code?: unknown; signal?: unknown; killed?: boolean; stderr?: string }) => {
    // the bare "Command failed" hid why (2026-12-01: ~2 a minute under load 38)
    throw new Error(
      `autobrowse load: code ${e.code} signal ${e.signal} killed ${e.killed} after ${Date.now() - t0} ms: ${String(e.stderr ?? "").slice(-300)}`,
    );
  });
  return { ...(JSON.parse(stdout) as Load), idleSec: await idleSec().catch(() => null) };
};

/** macOS HIDIdleTime (ns): time since the last keyboard or mouse input. */
const idleSec = async () => {
  const { stdout } = await promisify(execFile)("ioreg", ["-c", "IOHIDSystem", "-d", "4"], {
    timeout: 5_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const m = stdout.match(/"HIDIdleTime" = (\d+)/);
  return m ? Math.floor(Number(m[1]) / 1e9) : null;
};

const cpu = () => ({ load1: loadavg()[0] ?? 0, cores: cpus().length });

const agent = startAgent({ config, door, load, cpu, feeds: FEEDS, token, build });
for (const sig of ["SIGTERM", "SIGINT"] as const) process.once(sig, () => agent.stop());
await agent.done;
process.exit(0);
