/** Username probe's pure steps (WA-1471): canary verdicts, the canary over a probe, the findings. */
import { describe, expect, it } from "vitest";
import type { UsernameCanaryVerdict, UsernameSiteResult } from "../username-probes-schema.js";
import { USERNAME_SITES } from "../username-sites.js";
import type { ProfileFacts } from "./profile-research.js";
import {
  type AccountLinks,
  accountOf,
  canaryChanges,
  canaryResults,
  canaryVerdict,
  probeFindings,
  recheckSites,
  usernameBox,
  usernameOf,
  withCanary,
  withResidential,
} from "./username-probe.js";

const hit = (url: string, ids: Record<string, unknown> | null = null): UsernameSiteResult => ({
  status: "claimed",
  url,
  http_status: 200,
  rank: 1,
  ids,
  query_time: 0.4,
  error: null,
  tags: [],
});
const miss = (status: UsernameSiteResult["status"] = "available"): UsernameSiteResult => ({
  ...hit("https://example.test/x"),
  status,
  url: null,
});
const facts = (o: Partial<ProfileFacts> = {}): ProfileFacts => ({
  name: "Jane Doe",
  emails: ["jane@verdano.example"],
  handles: [],
  person: null,
  employers: [],
  ...o,
});
const v = (
  verdict: UsernameCanaryVerdict["verdict"],
  issues: string[] = [],
): UsernameCanaryVerdict => ({
  verdict,
  issues,
  recommendations: [],
});

describe("usernameOf", () => {
  it("drops the @ and refuses what no site takes", () => {
    expect(usernameOf(" @Jane.Doe ")).toBe("Jane.Doe");
    expect(usernameOf("jane doe")).toBeNull();
    expect(usernameOf("")).toBeNull();
    expect(usernameOf("a/b")).toBeNull();
  });
});

describe("canaryVerdict", () => {
  it("no issue is ok", () => expect(canaryVerdict([])).toBe("ok"));
  it("only refusals mean the exit was turned away", () => {
    expect(canaryVerdict(["Error checking HodgeTwins: 403"])).toBe("refused");
    expect(canaryVerdict(["Cannot connect to host x", "Error checking y"])).toBe("refused");
  });
  it("a misread claimed name is broken, even beside a refusal", () => {
    expect(canaryVerdict(["Claimed user 'HodgeTwins' not detected as claimed"])).toBe("broken");
    expect(canaryVerdict(["Error checking a", "Unclaimed user 'x' detected as claimed"])).toBe(
      "broken",
    );
  });
});

describe("canaryResults", () => {
  it("covers every site on the list; a site the answer left out is broken", () => {
    const [first, second] = Object.keys(USERNAME_SITES.sites);
    const r = canaryResults({
      maigret: "0.6.7",
      seconds: 6.6,
      sites: { [first as string]: { issues: [], recommendations: [] } },
    });
    expect(Object.keys(r)).toHaveLength(Object.keys(USERNAME_SITES.sites).length);
    expect(r[first as string]?.verdict).toBe("ok");
    expect(r[second as string]).toEqual({
      verdict: "broken",
      issues: ["not in the self-check's answer"],
      recommendations: [],
      residential: { verdict: "unchecked", why: "not in the residential self-check" },
    });
  });

  it("puts the residential verdict beside the box IP's, never over it", () => {
    const [first, second] = Object.keys(USERNAME_SITES.sites) as [string, string];
    const refused = { issues: [`Error checking ${first}: timeout`], recommendations: [] };
    const r = canaryResults(
      { maigret: "0.6.7", seconds: 6, sites: { [first]: refused, [second]: refused } },
      {
        maigret: "0.6.7",
        seconds: 9,
        exit: "residential",
        sites: { [first]: { issues: [], recommendations: [] }, [second]: refused },
      },
    );
    expect(r[first]?.verdict).toBe("refused");
    expect(r[first]?.residential?.verdict).toBe("ok");
    expect(r[second]?.residential?.verdict).toBe("refused");
  });

  it("no residential run: every site says why", () => {
    const r = canaryResults(
      { maigret: "0.6.7", seconds: 6, sites: {} },
      null,
      "daily residential cap reached",
    );
    expect(Object.values(r).every((s) => s.residential?.verdict === "unchecked")).toBe(true);
    expect(Object.values(r)[0]?.residential).toEqual({
      verdict: "unchecked",
      why: "daily residential cap reached",
    });
  });
});

describe("recheckSites", () => {
  const passed = (verdict: UsernameCanaryVerdict["verdict"], proxied: "ok" | "refused") => ({
    ...v(verdict),
    residential: v(proxied),
  });
  it("only unknown answers on sites the canary passed through the proxy", () => {
    const sites = {
      A: miss("unknown"),
      B: miss("unknown"),
      C: miss("unknown"),
      D: hit("https://d.test/janedoe"),
      E: miss("unknown"),
    };
    const canary = {
      sites: {
        A: passed("refused", "ok"),
        B: passed("refused", "refused"),
        C: passed("broken", "ok"),
        D: passed("refused", "ok"),
        E: v("ok"),
      },
    };
    expect(recheckSites(sites, canary)).toEqual(["A"]);
  });
  it("before a canary with a residential check, nothing", () => {
    expect(recheckSites({ A: miss("unknown") }, null)).toEqual([]);
  });
});

describe("withResidential", () => {
  const direct = { A: miss("unknown"), B: miss("unknown"), C: miss("unknown"), D: miss() };
  it("a residential answer wins unless it is unknown too; both stay in exits", () => {
    const found = hit("https://a.test/janedoe");
    const r = withResidential(direct, {
      asked: ["A", "B", "C"],
      sent: ["A", "B"],
      answer: {
        maigret: "0.6.7",
        seconds: 2,
        exit: "residential",
        sites: { A: found, B: miss("unknown") },
      },
      note: "daily residential cap reached",
    });
    expect(r.A).toMatchObject({
      status: "claimed",
      exit: "residential",
      exits: { direct: direct.A, residential: found },
    });
    expect(r.B).toMatchObject({
      status: "unknown",
      exit: "direct",
      exits: { residential: miss("unknown") },
    });
    expect(r.C).toMatchObject({
      status: "unknown",
      exit: "direct",
      recheck: "daily residential cap reached",
    });
    expect(r.D).toEqual({ ...miss(), exit: "direct" });
  });
  it("a failed recheck keeps every box IP answer and says why", () => {
    const r = withResidential(direct, {
      asked: ["A"],
      sent: [],
      answer: null,
      note: "residential recheck failed: 409",
    });
    expect(r.A).toMatchObject({
      status: "unknown",
      exit: "direct",
      recheck: "residential recheck failed: 409",
    });
  });
});

describe("canaryChanges", () => {
  it("before the first canary every site counts as ok", () => {
    expect(canaryChanges(null, { A: v("ok"), B: v("broken") })).toEqual({ worse: ["B"], back: [] });
  });
  it("names a site that got worse or came back, never one that stayed", () => {
    const before = { A: v("ok"), B: v("refused"), C: v("broken"), D: v("broken") };
    const now = { A: v("refused"), B: v("broken"), C: v("broken"), D: v("ok"), E: v("refused") };
    expect(canaryChanges(before, now)).toEqual({ worse: ["A", "B", "E"], back: ["D"] });
  });
});

describe("withCanary", () => {
  const sites = {
    Patreon: hit("https://www.patreon.com/janedoe"),
    Calendly: hit("https://calendly.com/janedoe"),
    Substack: miss("unknown"),
  };
  it("no canary yet: the box's answer stands", () => {
    expect(withCanary(sites, null)).toBe(sites);
  });
  it("a broken site reads unchecked and keeps what the box said; refused and ok stay", () => {
    const out = withCanary(sites, {
      at: new Date("2026-11-30T14:00:00Z"),
      sites: {
        Patreon: v("broken", ["Claimed user 'x' not detected as claimed"]),
        Substack: v("refused"),
      },
    });
    expect(out.Patreon?.status).toBe("unchecked");
    expect(out.Patreon?.url).toBe("https://www.patreon.com/janedoe");
    expect(out.Patreon?.error?.desc).toContain("2026-11-30");
    expect(out.Patreon?.error?.desc).toContain("the box said claimed");
    expect(out.Substack).toEqual(sites.Substack);
    expect(out.Calendly).toEqual(sites.Calendly);
  });
});

describe("accountOf", () => {
  it("a known host is its platform's account", () => {
    expect(accountOf("YouTube", "https://www.youtube.com/@janedoe", "janedoe")).toMatchObject({
      kind: "handle",
      platform: "youtube",
      value: "@janedoe",
    });
  });
  it("an unknown host falls back to the site's name", () => {
    expect(accountOf("Speakerdeck", "https://speakerdeck.com/JaneDoe", "JaneDoe")).toMatchObject({
      kind: "link",
      platform: "speakerdeck",
      value: "janedoe",
    });
  });
});

describe("probeFindings", () => {
  const none: Record<string, AccountLinks> = {};
  const run = (sites: Record<string, UsernameSiteResult>, f = facts(), known = none) =>
    probeFindings(7, "janedoe", sites, f, known);

  it("scores a hit by the name and firm it shows", () => {
    const rows = run({
      Patreon: hit("https://www.patreon.com/janedoe", { fullname: "Jane Doe" }),
      Substack: hit("https://janedoe.substack.com", {
        fullname: "Jane Doe",
        bio: "Founder at Verdano",
      }),
      Calendly: hit("https://calendly.com/janedoe", { fullname: "Bob Smith" }),
      GitHub: hit("https://github.com/janedoe"),
      Medium: miss(),
      Twitch: miss("unchecked"),
    });
    const by = Object.fromEntries(rows.map((r) => [r.platform, r]));
    expect(by.substack?.confidence).toBe(0.7);
    expect(by.patreon?.confidence).toBe(0.4);
    expect(by.github?.confidence).toBe(0.1);
    expect(by.calendly?.confidence).toBe(0.05);
    expect(by.medium).toBeUndefined();
    expect(by.twitch).toBeUndefined();
    expect(rows.map((r) => r.confidence)).toEqual([0.7, 0.4, 0.1, 0.05]);
    expect(by.patreon).toMatchObject({
      source: "probe",
      ref: "link:patreon:janedoe",
      kind: "link",
    });
    expect(by.patreon?.detail).toMatchObject({ probeId: 7, site: "Patreon" });
  });

  it("another name counts only when the profile has a full name", () => {
    const rows = run(
      { Calendly: hit("https://calendly.com/janedoe", { fullname: "Bob Smith" }) },
      facts({ name: "Jane" }),
    );
    expect(rows[0]?.confidence).toBe(0.1);
  });

  it("a hit a known account links to is 0.9; a handle the profile holds is no finding", () => {
    const known: Record<string, AccountLinks> = {
      "instagram:janedoe": {
        bio: [
          {
            kind: "link",
            platform: "patreon",
            value: "janedoe",
            url: "https://www.patreon.com/janedoe",
            title: null,
          },
        ],
        pages: [],
      },
    };
    const rows = run(
      {
        Patreon: hit("https://www.patreon.com/janedoe"),
        YouTube: hit("https://www.youtube.com/@janedoe"),
      },
      facts({ handles: [{ platform: "youtube", handle: "@janedoe", url: null }] }),
      known,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ platform: "patreon", confidence: 0.9, source: "probe" });
    expect(rows[0]?.detail).toMatchObject({
      linkedFrom: "instagram:janedoe",
      matched: { selfLinked: true },
    });
  });

  it("a link no hit covers is a bio row: 0.8 from the bio, 0.7 one page on", () => {
    const known: Record<string, AccountLinks> = {
      "tiktok:janedoe": {
        bio: [
          {
            kind: "link",
            platform: "linktr.ee",
            value: "janedoe",
            url: "https://linktr.ee/janedoe",
            title: null,
          },
          // the account itself: no finding
          {
            kind: "handle",
            platform: "tiktok",
            value: "janedoe",
            url: "https://www.tiktok.com/@janedoe",
            title: null,
          },
        ],
        pages: [
          {
            url: "https://linktr.ee/janedoe",
            status: 200,
            name: "Jane",
            document: 3,
            links: [
              {
                kind: "link",
                platform: "gumroad",
                value: "jd",
                url: "https://jd.gumroad.com/",
                title: "Shop",
              },
              // seen in the bio first: stays the bio's row
              {
                kind: "link",
                platform: "linktr.ee",
                value: "janedoe",
                url: "https://linktr.ee/janedoe",
                title: null,
              },
            ],
          },
        ],
      },
    };
    const rows = run({}, facts(), known);
    expect(rows.map((r) => [r.platform, r.source, r.confidence])).toEqual([
      ["linktr.ee", "bio", 0.8],
      ["gumroad", "bio", 0.7],
    ]);
    expect(rows[1]?.detail).toMatchObject({ via: "https://linktr.ee/janedoe", title: "Shop" });
  });

  it("two sites on one account give one row, the higher score", () => {
    const rows = run({
      "mastodon.social": hit("https://mastodon.social/@janedoe"),
      Mastodon: hit("https://mastodon.social/@janedoe", { fullname: "Jane Doe" }),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.confidence).toBe(0.4);
  });
});

describe("usernameBox", () => {
  it("names the exit, never a proxy; sends a subset; throws on a busy box", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const box = usernameBox("http://box.test", (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return calls.length === 1
        ? new Response(JSON.stringify({ maigret: "0.6.7", seconds: 3, sites: {} }))
        : new Response("busy", { status: 503 });
    }) as typeof fetch);
    const [first] = Object.keys(USERNAME_SITES.sites) as [string];
    expect(
      await box.probe("janedoe", { exit: "residential", sites: [first, "NoSuchSite"] }),
    ).toEqual({
      maigret: "0.6.7",
      seconds: 3,
      sites: {},
    });
    expect(calls[0]?.url).toBe("http://box.test/probe");
    expect(calls[0]?.body).toMatchObject({ username: "janedoe", exit: "residential" });
    const sent = calls[0]?.body.db as { sites: Record<string, unknown> } | undefined;
    expect(Object.keys(sent?.sites ?? {})).toEqual([first]);
    expect(calls[0]?.body).not.toHaveProperty("proxy");
    await expect(box.selfCheck()).rejects.toThrow("503 busy");
    expect(calls[1]?.body).toMatchObject({ exit: "direct", db: USERNAME_SITES });
  });
});
