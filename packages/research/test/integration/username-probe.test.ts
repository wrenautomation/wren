/**
 * Username probe (WA-1471) on Postgres: the cap over the last 24 hours, and the findings writer,
 * which never lowers a row and never moves another writer's row or a decision. Synthetic rows.
 */
import { resolveProfile } from "@wren/core/profiles";
import { profileFindings } from "@wren/core/profiles-schema";
import { startTestPostgres, type TestPostgres, truncate } from "@wren/db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  failUsernameProbe,
  type ProbeFinding,
  queueUsernameProbe,
  readUsernameProbe,
  spendResidential,
  writeProbeFindings,
} from "../../src/people/username-probe.js";
import { usernameProbes } from "../../src/username-probes-schema.js";

let pg: TestPostgres;
beforeAll(async () => {
  pg = await startTestPostgres();
});
afterAll(() => pg.stop());
beforeEach(() =>
  truncate(pg.db, ["username_probes", "profile_findings", "profile_keys", "profiles", "limits"]),
);

async function jane() {
  const r = await resolveProfile(pg.db, [{ kind: "email", value: "jane@example.test" }], "t", {
    name: "Jane Doe",
  });
  return (r as { id: number }).id;
}
const ask = { username: "@janedoe", why: "test", by: "test-session" };

describe("queueUsernameProbe", () => {
  it("writes a running row with the clean username", async () => {
    const profileId = await jane();
    const q = await queueUsernameProbe(pg.db, { ...ask, profileId });
    expect(q.profileId).toBe(profileId);
    const row = await readUsernameProbe(pg.db, q.probeId);
    expect(row).toMatchObject({
      kind: "probe",
      username: "janedoe",
      state: "running",
      by: "test-session",
    });
    await failUsernameProbe(pg.db, q.probeId, "send failed");
    expect(await readUsernameProbe(pg.db, q.probeId)).toMatchObject({
      state: "failed",
      error: "send failed",
    });
  });

  it("refuses a bad name, an empty why and a missing profile", async () => {
    await expect(queueUsernameProbe(pg.db, { ...ask, username: "jane doe" })).rejects.toThrow(
      "not a username",
    );
    await expect(queueUsernameProbe(pg.db, { ...ask, why: " " })).rejects.toThrow("needs a why");
    await expect(queueUsernameProbe(pg.db, { ...ask, profileId: 999_999 })).rejects.toThrow(
      "no profile",
    );
  });

  it("counts probes, not canaries, over the last 24 hours", async () => {
    await pg.db.execute(sql`
      insert into limits (name, client, per_day, updated_by) values ('research.username-probe', null, 2, 'test')`);
    await pg.db.insert(usernameProbes).values([
      {
        kind: "probe",
        username: "old",
        why: "w",
        by: "t",
        sitesHash: "h",
        at: new Date(Date.now() - 25 * 3_600_000),
      },
      { kind: "canary", username: "-", why: "w", by: "t", sitesHash: "h" },
      { kind: "probe", username: "a", why: "w", by: "t", sitesHash: "h" },
    ]);
    await queueUsernameProbe(pg.db, ask);
    await expect(queueUsernameProbe(pg.db, ask)).rejects.toThrow(
      "daily cap reached: 2 of 2 probes in the last 24 hours",
    );
  });

  it("two callers cannot both take the last probe", async () => {
    await pg.db.execute(sql`
      insert into limits (name, client, per_day, updated_by) values ('research.username-probe', null, 1, 'test')`);
    const got = await Promise.allSettled([
      queueUsernameProbe(pg.db, ask),
      queueUsernameProbe(pg.db, ask),
    ]);
    expect(got.filter((g) => g.status === "fulfilled")).toHaveLength(1);
  });
});

describe("spendResidential", () => {
  const capAt = (n: number) =>
    pg.db.execute(sql`
      insert into limits (name, client, per_day, updated_by) values ('research.username-probe-residential', null, ${n}, 'test')`);
  const row = async (residentialChecks = 0, hoursAgo = 0) => {
    const [r] = await pg.db
      .insert(usernameProbes)
      .values({
        kind: "probe",
        username: "a",
        why: "w",
        by: "t",
        sitesHash: "h",
        residentialChecks,
        at: new Date(Date.now() - hoursAgo * 3_600_000),
      })
      .returning({ id: usernameProbes.id });
    return (r as { id: number }).id;
  };
  const checksOn = async (id: number) =>
    (await pg.db.select().from(usernameProbes).where(eq(usernameProbes.id, id)))[0]
      ?.residentialChecks;

  it("grants what is left in 24 hours and writes it on the row before the send", async () => {
    await capAt(10);
    await row(4);
    await row(50, 25);
    const id = await row();
    expect(await spendResidential(pg.db, id, 9)).toBe(6);
    expect(await checksOn(id)).toBe(6);
    expect(await spendResidential(pg.db, id, 3)).toBe(0);
  });

  it("a self-check site costs 2; an odd unit left is not spent", async () => {
    await capAt(5);
    const id = await row();
    expect(await spendResidential(pg.db, id, 45, 2)).toBe(2);
    expect(await checksOn(id)).toBe(4);
  });

  it("two callers never take more than the cap", async () => {
    await capAt(5);
    const a = await row();
    const b = await row();
    const got = await Promise.all([spendResidential(pg.db, a, 5), spendResidential(pg.db, b, 5)]);
    expect(got.reduce((x, y) => x + y, 0)).toBe(5);
  });
});

describe("writeProbeFindings", () => {
  const f = (o: Partial<ProbeFinding> = {}): ProbeFinding => ({
    kind: "link",
    platform: "patreon",
    value: "https://www.patreon.com/janedoe",
    url: "https://www.patreon.com/janedoe",
    source: "probe",
    confidence: 0.4,
    detail: { probeId: 1, site: "Patreon" },
    ref: "link:patreon:janedoe",
    ...o,
  });
  const read = async (profileId: number) =>
    pg.db.select().from(profileFindings).where(eq(profileFindings.profileId, profileId));

  it("a later probe never lowers a row; it takes the new reading", async () => {
    const id = await jane();
    await writeProbeFindings(pg.db, id, [f({ confidence: 0.9, detail: { probeId: 1 } })]);
    await writeProbeFindings(pg.db, id, [f({ confidence: 0.1, detail: { probeId: 2 } })]);
    const [row] = await read(id);
    expect(row).toMatchObject({ confidence: 0.9, source: "probe", state: "found" });
    expect(row?.detail).toMatchObject({ probeId: 2 });
  });

  it("a decision stays where it was", async () => {
    const id = await jane();
    await writeProbeFindings(pg.db, id, [f()]);
    await pg.db
      .update(profileFindings)
      .set({ state: "dropped", decidedBy: "william", decidedAt: new Date() })
      .where(eq(profileFindings.profileId, id));
    await writeProbeFindings(pg.db, id, [f({ confidence: 0.7, detail: { probeId: 3 } })]);
    const [row] = await read(id);
    expect(row).toMatchObject({ state: "dropped", decidedBy: "william", confidence: 0.7 });
  });

  it("another writer's row keeps its source and value; it only gains the probe's id", async () => {
    const id = await jane();
    await pg.db.insert(profileFindings).values({
      profileId: id,
      kind: "link",
      ref: "link:patreon:janedoe",
      platform: "patreon",
      value: "patreon.com/janedoe",
      url: "https://patreon.com/janedoe",
      source: "weaver",
      confidence: 0.6,
      detail: { run: "r1" },
    });
    await writeProbeFindings(pg.db, id, [f({ confidence: 0.4, detail: { probeId: 4 } })]);
    const [row] = await read(id);
    expect(row).toMatchObject({ source: "weaver", value: "patreon.com/janedoe", confidence: 0.6 });
    expect(row?.detail).toEqual({ run: "r1", probeId: 4 });
  });
});
