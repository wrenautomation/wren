// Replay auto load (packages/runtime/src/host/admission.ts autoStep) over the host agent log.
// node scripts/replay-auto-load.mjs [log] [high] [since ISO]
// Samples: every log line with `load1` (run starts since 12-04, CPU gate lines), held until the next.
// Open loop: it shows when the rule would drop to low and how often it moves, not the load that would follow.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { AUTO, AUTO_START, autoStep } from "../packages/runtime/src/host/admission.ts";

const [log = join(homedir(), "Library/Logs/wren/host-agent.log"), high = "30", since = ""] =
  process.argv.slice(2);
const hi = Number(high);
const from = since ? Date.parse(since) : 0;
const samples = [];
for (const l of readFileSync(log, "utf8").split("\n")) {
  if (!l.includes('"load1"')) continue;
  const e = JSON.parse(l);
  const t = Date.parse(e.at);
  if (t >= from && typeof e.load1 === "number") samples.push([t, e.load1]);
}
if (!samples.length) {
  console.log("no load samples");
  process.exit(0);
}
const day = (t) => `${new Date(t).toISOString().slice(5, 16).replace("T", " ")} UTC`;
let s = AUTO_START;
let lowAt = 0;
let lowMs = 0;
let crossings = 0;
const moves = [];
for (const [t, load1] of samples) {
  const was = s;
  s = autoStep(s, load1, hi, t);
  if (s.over && !was.over) crossings++;
  if (s.low === was.low) continue;
  moves.push(`${day(t)} ${s.low ? "low" : "high"} (load ${Math.round(load1)})`);
  if (s.low) lowAt = t;
  else lowMs += t - lowAt;
}
// the hold runs out after the last sample if nothing crosses again
const end = samples.at(-1)[0];
if (s.low) lowMs += Math.min(end, s.hotAt + AUTO.holdMs) - lowAt;
const hours = (end - samples[0][0]) / 3_600_000;
console.log(
  `${samples.length} samples over ${hours.toFixed(1)} h; ${crossings} crossings of ${hi}; ` +
    `${moves.filter((x) => x.includes(" low ")).length} drops; low ${((lowMs / 3_600_000 / hours) * 100).toFixed(0)}% of the time`,
);
for (const x of moves) console.log(x);
