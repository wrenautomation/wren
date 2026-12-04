import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readConfig } from "./config.js";

describe("readConfig", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("reads the Mac's config, load limits included", () => {
    const c = readConfig(resolve(import.meta.dirname, "../../../../deploy/mac/host-agent.json"));
    expect(c.budget).toMatchObject({ loadPerCore: 3, resumePerCore: 2.4 });
  });

  it("refuses a resume limit over the pause limit", () => {
    dir = mkdtempSync(join(tmpdir(), "cfg-"));
    const path = join(dir, "h.json");
    const base = { door: "d", token: { file: "t", key: "k" }, pools: [], logs: "l", state: "s" };
    writeFileSync(
      path,
      JSON.stringify({ ...base, budget: { chrome: 1, claude: 1, freePct: 25, resumePerCore: 3 } }),
    );
    expect(() => readConfig(path)).toThrow(/resumePerCore/);
  });
});
