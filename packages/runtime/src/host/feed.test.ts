import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hostFeed, writeFeed } from "./feed.js";

describe("host feed", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("writes host.json in the doc's shape, makes the folder, leaves no tmp file", () => {
    dir = mkdtempSync(join(tmpdir(), "feeds-"));
    const feeds = join(dir, "a", "feeds"); // missing: mkdir -p
    const runs = [
      { service: "CareersApply" },
      { service: "CareersScan" },
      { service: "CareersApply" },
    ];
    const at = new Date("2026-12-02T14:00:00.000Z");
    writeFeed(feeds, hostFeed("paused", "Mac busy: load 38 (limit 20)", runs, at));
    expect(readdirSync(feeds)).toEqual(["host.json"]);
    expect(JSON.parse(readFileSync(join(feeds, "host.json"), "utf8"))).toEqual({
      v: 1,
      source: "host",
      label: "Host",
      updatedAt: "2026-12-02T14:00:00.000Z",
      everySec: 30,
      status: { state: "paused", why: "Mac busy: load 38 (limit 20)" },
      runs: { CareersApply: 2, CareersScan: 1 },
    });
    writeFeed(
      feeds,
      hostFeed("running", null, [], at, undefined, {
        load: 7.4,
        loadLimit: 25,
        loadAuto: true,
        loadWhy: "Load passed 30 twice. Limit 25 until it stays under 30 for 30 min.",
        loadBand: [25, 30],
      }),
    );
    expect(JSON.parse(readFileSync(join(feeds, "host.json"), "utf8"))).toMatchObject({
      status: { state: "running", why: null },
      runs: {},
      load: 7.4,
      loadLimit: 25,
      loadAuto: true,
      loadWhy: "Load passed 30 twice. Limit 25 until it stays under 30 for 30 min.",
      loadBand: [25, 30],
    });
  });
});
