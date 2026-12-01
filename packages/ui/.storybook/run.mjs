#!/usr/bin/env node
/**
 * Stories as tests: each renders, its `play` runs, axe checks it. Runs the Storybook of the package
 * it is called from (its `.storybook/vitest.config.ts`); a package's `test:stories` is `wren-stories`.
 *   pnpm --filter @wren/ui test:stories
 * `--empty` adds the Empty pass (looks.ts `EMPTY_PASS`; the portal's). Other arguments go to Vitest:
 * `--project dark-1280`, a story file's path.
 *
 * Off CI it waits for the Mac's checks lock first, as scripts/gates.sh does. One Chromium for the
 * whole run, one project at a time. Nothing outlives it: on an exit, a failure or Ctrl-C it stops
 * Vitest and Chromium. No screenshots are compared (designs/2026-10-17-storybook-visual-tests.md,
 * "Screenshots off"), so it runs on the Mac as it is, with no Docker.
 */
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const LOCK = "/tmp/wren_automation-checks.lock";
const empty = process.argv.includes("--empty");
// `pnpm test:stories -- …` passes the `--` on: Vitest drops every flag after it, so the run went
// unfiltered (every story, every pass at once, 10 GB on 11-30)
const args = process.argv.slice(2).filter((a) => a !== "--empty" && a !== "--");
const pkg = process.cwd();
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
/**
 * Footprint of the whole run (Vitest, Vite, Chromium), MB; over it the run stops. Off CI only.
 * 11-30, one worker, heaps capped: one story file 2.6 GB, the portal's whole pass 4.0 GB.
 */
const BUDGET_MB = Number(process.env.WREN_STORIES_MEM_MB ?? 5120);

// One heavy check at a time on the Mac. A run under gates.sh already holds the lock.
if (!process.env.CI && !process.env.CHECKS_LOCKED) {
  if (spawnSync("lockf", ["-s", "-t", "0", LOCK, "true"]).status !== 0) {
    console.log("==> waiting for another gate run to finish");
  }
  // detached: the signal goes to lockf's whole group (lockf passes none on to its command).
  const child = spawn(
    "lockf",
    ["-s", LOCK, process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    {
      stdio: "inherit",
      detached: true,
      env: { ...process.env, CHECKS_LOCKED: "1" },
    },
  );
  for (const sig of SIGNALS) process.on(sig, () => process.kill(-child.pid, sig));
  child.on("exit", (code, sig) => process.exit(code ?? (sig ? 130 : 1)));
} else {
  // One Chromium for the whole run: each project opens its own context in it.
  const { chromium } = await import("playwright");
  const { EMPTY_PASS, LOOKS } = await import("./looks.ts");
  // a renderer's JS heap capped too: one page story's iframe grew past 1 GB
  const browser = await chromium.launchServer({
    headless: true,
    // story clicks are synthetic, never a gesture: a clip with sound may play anyway
    args: [
      "--autoplay-policy=no-user-gesture-required",
      ...(process.env.CI ? [] : ["--js-flags=--max-old-space-size=512"]),
    ],
  });
  const vitest = ["run", "--config", ".storybook/vitest.config.ts"];
  // One project at a time: two at once open two Vite servers and double the peak.
  const passes = [...LOOKS, ...(empty ? [EMPTY_PASS] : [])];
  const runs = args.includes("--project") ? [[]] : passes.map((s) => ["--project", s.name]);
  const env = {
    ...process.env,
    WREN_UI_BROWSER: browser.wsEndpoint(),
    // Vite's module graph of a whole app: V8 holds 2 GB+ uncollected without a cap (11-30)
    ...(process.env.CI
      ? {}
      : { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=1024`.trim() }),
  };
  let child;
  let stopped = false;
  for (const sig of SIGNALS) {
    process.on(sig, () => {
      stopped = true;
      child?.kill(sig);
    });
  }
  const guard = process.env.CI ? null : setInterval(() => watch(), 3000);
  let peak = 0;
  /** `top` MEM is the footprint with compressed pages; `ps` RSS hides those under pressure */
  const watch = () => {
    const tree = new Set([process.pid]);
    const ps = spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" }).stdout;
    const pairs = ps
      .trim()
      .split("\n")
      .map((l) => l.trim().split(/\s+/).map(Number));
    for (let grew = true; grew; ) {
      grew = false;
      for (const [pid, ppid] of pairs)
        if (tree.has(ppid) && !tree.has(pid)) {
          tree.add(pid);
          grew = true;
        }
    }
    const top = spawnSync(
      "top",
      ["-l", "1", "-stats", "pid,mem", ...[...tree].flatMap((p) => ["-pid", String(p)])],
      { encoding: "utf8" },
    ).stdout;
    const UNIT = { B: 1 / 2 ** 20, K: 1 / 1024, M: 1, G: 1024 };
    let mb = 0;
    for (const m of top.matchAll(/^\s*\d+\s+([\d.]+)([BKMG])\+?\s*$/gm))
      mb += Number(m[1]) * UNIT[m[2]];
    peak = Math.max(peak, mb);
    if (mb <= BUDGET_MB || stopped) return;
    stopped = true;
    console.error(
      `\n==> stopped: the story run holds ${Math.round(mb)} MB, over its ${BUDGET_MB} MB budget (WREN_STORIES_MEM_MB). Run fewer stories: a file path, \`-t <name>\`, \`--project <pass>\`.`,
    );
    child?.kill("SIGTERM");
  };
  let failed = 0;
  for (const run of runs) {
    if (stopped) break;
    child = spawn(join(pkg, "node_modules/.bin/vitest"), [...vitest, ...run, ...args], {
      cwd: pkg,
      env,
      stdio: "inherit",
    });
    const code = await new Promise((done) => child.on("exit", (c) => done(c ?? 1)));
    failed ||= code;
  }
  if (guard) clearInterval(guard);
  await browser.close();
  if (guard) console.log(`==> peak ${Math.round(peak)} MB of ${BUDGET_MB} MB`);
  process.exit(stopped ? 130 : failed);
}
