/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// DESIGN.md, The Three Corners Rule: a part takes --ui-radius, -panel or -sheet, never its own size.
// The parts written before the rule keep their count (corners-baseline.json); a count may only fall.
const SRC = new URL(".", import.meta.url).pathname;
const CORNER = /rounded(?:-[trblse]{1,2})?-\[[0-9.]+px[^\]]*\]|border-radius:\s*[0-9]/g;
const baseline: Record<string, number> = JSON.parse(
  readFileSync(join(SRC, "corners-baseline.json"), "utf8"),
);

function parts(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : parts(path);
    const part = /\.(tsx|css)$/.test(name) && !/\.(stories|test)\./.test(name);
    return part ? [path] : [];
  });
}

describe("corners", () => {
  it("no part adds a corner size of its own", () => {
    const over = parts(SRC).flatMap((path) => {
      const file = relative(SRC, path);
      const n = readFileSync(path, "utf8").match(CORNER)?.length ?? 0;
      const kept = baseline[file] ?? 0;
      return n > kept
        ? [`${file}: ${n} own corner sizes (allowed ${kept}); use a radius token`]
        : [];
    });
    expect(over).toEqual([]);
  });
});

// DESIGN.md, Don'ts: no sparkle for the agent. Anton's mark is `agent`.
describe("agent marks", () => {
  it("no agent part uses the sparkle icon", () => {
    const hits = parts(SRC)
      .filter((path) => /\/(agent-[^/]*|shell)\.tsx$/.test(path))
      .filter((path) => /["']sparkle["']/.test(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path));
    expect(hits).toEqual([]);
  });
});
