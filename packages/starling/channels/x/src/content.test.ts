import { SiteCallError, type SiteClient } from "@wren/core/autobrowse";
import { describe, expect, it } from "vitest";
import { xContent } from "./content.js";

function fakeSites(answers: Record<string, (input?: Record<string, unknown>) => unknown>) {
  const calls: Array<[string, string, Record<string, unknown> | undefined]> = [];
  const sites: SiteClient = {
    async call(site, method, path, input) {
      expect(site).toBe("x");
      calls.push([method, path, input]);
      const a = answers[`${method} ${path}`];
      if (!a) throw new Error(`no fake for ${method} ${path}`);
      return a(input) as never;
    },
    async via() {
      return "api";
    },
  };
  return { sites, calls };
}

describe("x content channel", () => {
  const now = () => new Date("2026-09-22T10:00:00Z");
  it("uploads media then posts, lists own posts, reads metrics, replies", async () => {
    const { sites, calls } = fakeSites({
      "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
      "POST /2/media/upload": (i) => {
        expect(i).toEqual({ file: "/data/short.mp4" });
        return { data: { id: "m1" } };
      },
      "POST /2/tweets": (i) => ({ data: { id: i?.reply ? "r1" : "t1" } }),
      "GET /2/users/u1/tweets": () => ({
        data: [
          { id: "t0", text: "old", created_at: "2026-09-01T00:00:00Z" },
          { id: "t1", text: "new", created_at: "2026-09-02T00:00:00Z" },
        ],
      }),
      "GET /2/tweets/t1": () => ({
        data: {
          id: "t1",
          public_metrics: {
            impression_count: 100,
            like_count: 5,
            reply_count: 2,
            retweet_count: 1,
            quote_count: 1,
          },
        },
      }),
    });
    const ch = xContent(sites, { now });
    const out = await ch.publish({
      text: "hi",
      media: { kind: "video", source: "/data/short.mp4" },
    });
    expect(out).toEqual({
      id: "t1",
      url: "https://x.com/wren/status/t1",
      publishedAt: "2026-09-22T10:00:00.000Z",
      fetchedWith: "api",
    });
    expect(calls[1]).toEqual(["POST", "/2/tweets", { text: "hi", media: { media_ids: ["m1"] } }]);
    const rows = await ch.list({ limit: 1 });
    expect(rows.map((r) => r.id)).toEqual(["t1"]);
    expect(calls.filter((c) => c[1] === "/2/users/me")).toHaveLength(1); // who am I: once
    expect(await ch.metrics("t1")).toMatchObject({
      views: 100,
      reactions: 5,
      comments: 2,
      shares: 2,
    });
    await ch.reply?.("t1", "thanks");
    expect(calls.at(-1)).toEqual([
      "POST",
      "/2/tweets",
      { text: "thanks", reply: { in_reply_to_tweet_id: "t1" } },
    ]);
  });

  it("posts the file and the attachments in order, or a poll; refuses both before uploading", async () => {
    let n = 0;
    const { sites, calls } = fakeSites({
      "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
      "POST /2/media/upload": () => ({ data: { id: `m${++n}` } }),
      "POST /2/tweets": () => ({ data: { id: "t9" } }),
    });
    const ch = xContent(sites, { now });
    await ch.publish({
      text: "three",
      media: { kind: "video", source: "/data/a.mp4" },
      extra: { attachments: ["/data/b.mp4", "/data/c.png"] },
    });
    await ch.publish({ text: "pick", extra: { poll: ["Yes", "No"], pollMinutes: 60 } });
    const tweets = calls.filter(([m, p]) => m === "POST" && p === "/2/tweets").map((c) => c[2]);
    expect(tweets[0]).toEqual({ text: "three", media: { media_ids: ["m1", "m2", "m3"] } });
    expect(tweets[1]).toEqual({
      text: "pick",
      poll: { options: ["Yes", "No"], duration_minutes: 60 },
    });

    const before = calls.length;
    await expect(
      ch.publish({
        text: "x",
        media: { kind: "image", source: "/data/a.jpg" },
        extra: { poll: ["Yes", "No"] },
      }),
    ).rejects.toThrow(/poll or a file/);
    await expect(
      ch.publish({ text: "x", extra: { poll: ["Yes", "No"], attachments: ["/data/b.jpg"] } }),
    ).rejects.toThrow(/poll or attachments/);
    await expect(
      ch.publish({
        text: "x",
        media: { kind: "image", source: "/data/a.jpg" },
        extra: { attachments: ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg"] },
      }),
    ).rejects.toThrow(/up to 4/);
    expect(calls.length).toBe(before);
  });

  it("posts a long single post whole, in one call", async () => {
    const { sites, calls } = fakeSites({
      "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
      "POST /2/tweets": () => ({ data: { id: "t1" } }),
    });
    const text = `${"a".repeat(1500)}\n\n---\n\n${"b".repeat(1500)}`;
    await xContent(sites, { now }).publish({ text });
    const posts = calls.filter(([m, p]) => m === "POST" && p === "/2/tweets");
    expect(posts).toEqual([["POST", "/2/tweets", { text }]]);
  });

  it("names comment authors by username: the page's, else the API's includes", async () => {
    const { sites } = fakeSites({
      "GET /2/tweets/search/recent": () => ({
        data: [
          { id: "t2", text: "a", author_id: "11", created_at: "2026-10-09T10:00:00Z" },
          { id: "t3", text: "b", author_username: "PageName", created_at: "2026-10-09T10:00:00Z" },
          { id: "t4", text: "c", author_id: "99", created_at: "2026-10-09T10:00:00Z" },
        ],
        includes: { users: [{ id: "11", username: "ApiName" }] },
      }),
    });
    const rows = await xContent(sites, { now }).comments("t1");
    expect(rows.map((r) => r.author)).toEqual(["ApiName", "PageName", "99"]);
  });

  it("answers no comments when search is a tier the account lacks", async () => {
    const sites: SiteClient = {
      async call(_s, _m, path) {
        throw new SiteCallError("x", "GET", path, 402, "upgrade");
      },
      async via() {
        return "api";
      },
    };
    expect(await xContent(sites).comments("t1")).toEqual([]);
  });
  it("lists our replies, as comment or reply, and skips our own threads and plain posts", async () => {
    const { sites, calls } = fakeSites({
      "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
      "GET /2/users/u1/tweets": () => ({
        data: [
          { id: "p1", text: "a post", created_at: "2026-09-21T09:00:00Z", conversation_id: "p1" },
          {
            id: "r1",
            text: "@ann nice",
            created_at: "2026-09-21T08:00:00Z",
            conversation_id: "a1",
            in_reply_to_status_id: "a1",
            in_reply_to: { username: "ann", name: "Ann Lee" },
          },
          {
            id: "r2",
            text: "@bob yes",
            created_at: "2026-09-21T07:00:00Z",
            conversation_id: "a1",
            in_reply_to_status_id: "b1",
            in_reply_to: { username: "bob", name: "bob" },
          },
          {
            id: "r3",
            text: "2/ more",
            conversation_id: "p1",
            in_reply_to_status_id: "p1",
            in_reply_to: { username: "Wren", name: "Wren" },
          },
        ],
      }),
    });
    expect(await xContent(sites, { now }).ownComments?.()).toEqual([
      {
        id: "r1",
        url: "https://x.com/wren/status/r1",
        at: "2026-09-21T08:00:00Z",
        text: "@ann nice",
        postId: "a1",
        reply: false,
        to: { handle: "ann", name: "Ann Lee" },
      },
      {
        id: "r2",
        url: "https://x.com/wren/status/r2",
        at: "2026-09-21T07:00:00Z",
        text: "@bob yes",
        postId: "a1",
        reply: true,
        to: { handle: "bob", name: null },
      },
    ]);
    expect(calls.find(([, p]) => p === "/2/users/u1/tweets")?.[2]).toEqual({
      max_results: 100,
      exclude: "retweets",
    });
  });
  describe("batch reads", () => {
    const page = {
      data: [
        {
          id: "300",
          public_metrics: { impression_count: 90, like_count: 4, reply_count: 3, retweet_count: 1 },
        },
        { id: "200", public_metrics: { impression_count: 40, reply_count: 0, quote_count: 2 } },
        { id: "150", public_metrics: { impression_count: 7, reply_count: 9 } },
      ],
    };
    it("reads several posts' numbers in one timeline read since just before the oldest", async () => {
      const { sites, calls } = fakeSites({
        "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
        "GET /2/users/u1/tweets": () => page,
      });
      const got = await xContent(sites, { now }).metricsMany?.([{ id: "200" }, { id: "300" }]);
      const reads = calls.filter((c) => c[1] === "/2/users/u1/tweets");
      expect(reads).toEqual([
        [
          "GET",
          "/2/users/u1/tweets",
          { max_results: 100, since_id: "199", exclude: "replies,retweets" },
        ],
      ]);
      // Only the posts asked about; "150" came back too and is ignored.
      expect(got?.map((m) => [m.id, m.views, m.comments, m.shares])).toEqual([
        ["300", 90, 3, 1],
        ["200", 40, 0, 2],
      ]);
      // `insights` takes the post's own tweet as its read, so a look costs no second call.
      expect(got?.[0]?.read).toEqual({ data: page.data[0] });
    });
    it("leaves a post the page doesn't hold out, for the caller to read alone", async () => {
      const { sites } = fakeSites({
        "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
        "GET /2/users/u1/tweets": () => page,
      });
      const got = await xContent(sites, { now }).metricsMany?.([{ id: "300" }, { id: "999" }]);
      expect(got?.map((m) => m.id)).toEqual(["300"]);
    });
    it("counts replies for every post from the same read, in one call", async () => {
      const { sites, calls } = fakeSites({
        "GET /2/users/me": () => ({ data: { id: "u1", username: "wren" } }),
        "GET /2/users/u1/tweets": () => page,
      });
      const counts = await xContent(sites, { now }).commentCounts?.(["150", "300", "200", "x1"]);
      expect(counts).toEqual({ "150": 9, "300": 3, "200": 0 });
      expect(calls.filter((c) => c[1] === "/2/users/u1/tweets")).toHaveLength(1);
    });
    it("makes no call for ids that are not X ids", async () => {
      const { sites, calls } = fakeSites({});
      expect(await xContent(sites, { now }).commentCounts?.(["abc"])).toEqual({});
      expect(calls).toHaveLength(0);
    });
  });
});
