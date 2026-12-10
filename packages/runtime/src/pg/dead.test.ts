import { classOf } from "@william_jin/durable";
import { describe, expect, it } from "vitest";
import { deadRule, fingerprintOf, ownFingerprint } from "./dead.js";

describe("fingerprintOf", () => {
  it("drops what changes run to run: urls, ids, numbers, case, spacing", () => {
    expect(
      fingerprintOf(
        "Timeout 30000ms waiting for https://jobs.example.com/a/123?x=1  on  Row 4f3c2a1b9e",
      ),
    ).toBe("timeout <n>ms waiting for <url> on row <id>");
  });
  it("one cause, two runs: one fingerprint", () => {
    const a = fingerprintOf("posting 0b6f9c2e-58a4-4c1e-9d2f-3a1b2c3d4e5f: field 12 missing");
    const b = fingerprintOf("Posting 7a1e0d44-11b2-4c3d-8e9f-001122334455: field 3 missing");
    expect(a).toBe(b);
    expect(a).toBe("posting <id>: field <n> missing");
  });
  it("two causes: two fingerprints", () => {
    expect(fingerprintOf("selector #apply not found")).not.toBe(
      fingerprintOf("selector #submit not found"),
    );
  });
  it("short hex and plain words stay", () => {
    expect(fingerprintOf("cafe beef deadbee")).toBe("cafe beef deadbee");
  });
  it("cuts at 200 chars", () => {
    expect(fingerprintOf("x ".repeat(300))).toHaveLength(200);
  });
  it("a host's own fingerprint is only trimmed and cut", () => {
    expect(ownFingerprint("  ATS spam   flag 2 ")).toBe("ATS spam flag 2");
  });
});

describe("deadRule", () => {
  it("absent or not a whole number ≥ 1: no rule", () => {
    expect(deadRule(undefined)).toBeNull();
    expect(deadRule({ maxAttempts: 5 })).toBeNull();
    expect(deadRule({ deadAfter: 0 })).toBeNull();
    expect(deadRule({ deadAfter: 1.5 })).toBeNull();
  });
  it("deadTotal defaults to 3 × deadAfter", () => {
    expect(deadRule({ deadAfter: 3 })).toEqual({ after: 3, total: 9 });
    expect(deadRule({ deadAfter: 3, deadTotal: 5 })).toEqual({ after: 3, total: 5 });
  });
});

describe("classOf", () => {
  it("retryable: glitch is a glitch; any other error is unknown", () => {
    expect(classOf(Object.assign(new Error("503"), { retryable: "glitch" }))).toBe("glitch");
    expect(classOf(new Error("boom"))).toBe("unknown");
    expect(classOf(null)).toBe("unknown");
  });
});
