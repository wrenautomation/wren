import {
  awakeableId,
  childId,
  millis,
  newInvocationId,
  parseAwakeableId,
  Rand,
} from "@william_jin/durable";
import { describe, expect, it } from "vitest";
import { parseDelay } from "./door.js";
import { glitchRetry, retryDelay } from "./store.js";

describe("ids", () => {
  it("child id is a pure function of parent and seq", () => {
    expect(childId("inv_a", 3)).toBe(childId("inv_a", 3));
    expect(childId("inv_a", 3)).not.toBe(childId("inv_a", 4));
    expect(childId("inv_a", 3)).toMatch(/^inv_[0-9a-z]{26}$/);
  });
  it("new ids differ and carry Restate's prefix", () => {
    const a = newInvocationId();
    expect(a).toMatch(/^inv_[0-9a-z]{26}$/);
    expect(newInvocationId()).not.toBe(a);
  });
  it("awakeable ids round-trip", () => {
    const inv = newInvocationId();
    expect(parseAwakeableId(awakeableId(inv, 7))).toEqual({ invocation: inv, seq: 7 });
    expect(parseAwakeableId("sign_1abc")).toBeUndefined();
  });
});

describe("Rand", () => {
  it("same seed, same sequence; other seed, other sequence", () => {
    const a = new Rand("inv_x");
    const b = new Rand("inv_x");
    const c = new Rand("inv_y");
    const xs = [a.random(), a.random(), a.uuidv4()];
    expect([b.random(), b.random(), b.uuidv4()]).toEqual(xs);
    expect(c.random()).not.toBe(xs[0]);
  });
  it("random is in [0, 1) and uuidv4 has version and variant bits", () => {
    const r = new Rand("inv_z");
    for (let i = 0; i < 1000; i++) {
      const v = r.random();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(r.uuidv4()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe("retryDelay", () => {
  it("defaults to Restate's: 500 ms doubling, capped at 1 min", () => {
    expect(retryDelay(undefined, 1)).toBe(500);
    expect(retryDelay(undefined, 2)).toBe(1000);
    expect(retryDelay(undefined, 30)).toBe(60_000);
  });
  it("takes the handler's policy", () => {
    const p = { initialInterval: { seconds: 1 }, exponentiationFactor: 3, maxInterval: 5000 };
    expect(retryDelay(p, 1)).toBe(1000);
    expect(retryDelay(p, 2)).toBe(3000);
    expect(retryDelay(p, 3)).toBe(5000);
  });
});

describe("glitchRetry", () => {
  const e = { message: "offline" };
  const now = Date.parse("2026-12-10T12:00:00Z");
  it("starts a streak: 30 s, then doubles up to 5 min", () => {
    const a = glitchRetry(null, e, undefined, now);
    expect(a?.runAt.getTime()).toBe(now + 30_000);
    expect(a?.error).toMatchObject({
      message: "offline",
      glitches: 1,
      glitchSince: "2026-12-10T12:00:00.000Z",
    });
    expect(glitchRetry(a?.error, e, undefined, now)?.runAt.getTime()).toBe(now + 60_000);
    expect(glitchRetry({ ...a?.error, glitches: 9 }, e, undefined, now)?.runAt.getTime()).toBe(
      now + 300_000,
    );
  });
  it("keeps the streak start; retryAfterMs wins", () => {
    const prev = { glitchSince: "2026-12-10T10:00:00.000Z", glitches: 4 };
    const g = glitchRetry(prev, e, 1_000, now);
    expect(g?.error).toMatchObject({ glitchSince: prev.glitchSince, glitches: 5 });
    expect(g?.runAt.getTime()).toBe(now + 1_000);
  });
  it("past 3 h: null (the normal rule); a plain failure before it: a new streak", () => {
    expect(
      glitchRetry({ glitchSince: "2026-12-10T09:00:00.000Z", glitches: 30 }, e, undefined, now),
    ).toBeNull();
    expect(glitchRetry({ message: "boom" } as never, e, undefined, now)?.error.glitches).toBe(1);
  });
});

describe("millis", () => {
  it("reads numbers and durations", () => {
    expect(millis(undefined)).toBeUndefined();
    expect(millis(1.9)).toBe(1);
    expect(millis({ minutes: 1, seconds: 2, milliseconds: 3 })).toBe(62_003);
  });
});

describe("parseDelay", () => {
  it("reads Restate's humantime and ISO 8601 forms", () => {
    expect(parseDelay(null)).toBe(0);
    expect(parseDelay("")).toBe(0);
    expect(parseDelay("10s")).toBe(10_000);
    expect(parseDelay("500ms")).toBe(500);
    expect(parseDelay("1h30m")).toBe(5_400_000);
    expect(parseDelay("2d")).toBe(172_800_000);
    expect(parseDelay("PT10S")).toBe(10_000);
    expect(parseDelay("PT1.5S")).toBe(1500);
    expect(parseDelay("P1DT2H")).toBe(93_600_000);
  });
  it("refuses what is not a duration", () => {
    for (const v of ["10", "abc", "10x", "-5s", "P", "PT", "1.5s"])
      expect(parseDelay(v)).toBeNull();
  });
});
