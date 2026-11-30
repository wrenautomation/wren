import { describe, expect, it } from "vitest";
import { linkOf, linksInText, parseBioPage, readBioPage } from "./link-in-bio.js";

const short = (p: { links: { kind: string; platform: string; value: string }[] }) =>
  p.links.map((l) => `${l.kind}:${l.platform}:${l.value}`);

// Linktree's shape (11-30): links and social icons in __NEXT_DATA__, a footer of other pages
const LINKTREE = `<html><head>
<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
  props: {
    pageProps: {
      username: "janesample",
      pageTitle: "Jane Sample",
      description: "Coach for small shops",
      links: [
        { type: "YOUTUBE_CHANNEL", title: "Videos", url: "https://www.youtube.com/@janesample" },
        { type: "CLASSIC", title: "Newsletter", url: "https://janesample.substack.com" },
        { type: "CLASSIC", title: "Shop", url: "https://shop.example.org/" },
      ],
      socialLinks: [
        { type: "INSTAGRAM", url: "https://instagram.com/jane.sample" },
        { type: "X", url: "https://x.com/JaneSample" },
      ],
    },
  },
})}</script></head><body>
<a href="https://linktr.ee/someoneelse">Discover</a><a href="https://linktr.ee/privacy">Privacy</a>
</body></html>`;

// YouTube About's shape: links in the page's own data, a channel title
const YOUTUBE = `<script>var ytInitialData = {"channelMetadataRenderer":{"title":"Jane Sample","description":"Weekly videos \\u0026 notes"},
"x":[{"channelExternalLinkViewModel":{"title":{"content":"Twitter"},"link":{"content":"twitter.com/JaneSample"}}},
{"channelExternalLinkViewModel":{"title":{"content":"Patreon"},"link":{"content":"patreon.com/janesample"}}}]};</script>
<a href="https://support.google.com/youtube">Help</a>`;

// a page with only anchors (Stan's shape), one link doubled as Stan writes it, plus JSON-LD
const ANCHORS = `<meta property="og:title" content="janesample (@janesample) | Stan">
<script type="application/ld+json">{"@type":"ProfilePage","mainEntity":{"@type":"Person","name":"Jane Sample","sameAs":["https://github.com/janesample"]}}</script>
<a href="https://x.com/https://x.com/janesample">X</a>
<a href="https://www.twitch.tv/janesample">Twitch</a>
<a href="https://www.snapchat.com/add/janesample">Snap</a>
<a href="https://cdn.example.net/_next/static/app.css">css</a>
<a href="https://stan.store/terms">Terms</a>`;

describe("parseBioPage", () => {
  it("reads Linktree's page data and skips its footer", () => {
    const p = parseBioPage("https://linktr.ee/janesample", 200, LINKTREE);
    expect(p.name).toBe("Jane Sample");
    expect(p.description).toBe("Coach for small shops");
    expect(p.from).toEqual(["next-data"]);
    expect(short(p)).toEqual([
      "handle:youtube:@janesample",
      "link:substack:janesample",
      "link:site:shop.example.org",
      "handle:instagram:jane.sample",
      "handle:x:janesample",
    ]);
    expect(p.links[0]?.title).toBe("Videos");
  });

  it("reads YouTube About links that have no scheme", () => {
    const p = parseBioPage("https://www.youtube.com/@janesample/about", 200, YOUTUBE);
    expect(p.name).toBe("Jane Sample");
    expect(p.description).toBe("Weekly videos & notes");
    expect(short(p)).toEqual(["handle:x:janesample", "link:patreon:janesample"]);
  });

  it("falls back to anchors and JSON-LD, mends doubled links, drops assets and site pages", () => {
    const p = parseBioPage("https://stan.store/janesample", 200, ANCHORS);
    expect(p.name).toBe("Jane Sample");
    expect(p.from).toEqual(["json-ld", "anchors"]);
    expect(short(p)).toEqual([
      "link:github:janesample",
      "handle:x:janesample",
      "link:twitch:janesample",
      "link:snapchat:janesample",
    ]);
  });

  it("gives nothing, not an error, for an empty page", () => {
    const p = parseBioPage("https://example.org/", 200, "");
    expect(p).toMatchObject({ name: null, description: null, links: [], from: [] });
  });
});

describe("linkOf", () => {
  it("keeps a site's own pages off the account list", () => {
    expect(linkOf("https://www.patreon.com/login")).toMatchObject({ platform: "site" });
    expect(linkOf("https://www.patreon.com/janesample")).toMatchObject({
      platform: "patreon",
      value: "janesample",
    });
  });

  it("refuses non-web links", () => {
    expect(linkOf("mailto:jane@example.org")).toBeNull();
    expect(linkOf("javascript:void(0)")).toBeNull();
  });

  it("drops a platform's link wrapper; the real address sits beside it", () => {
    expect(linkOf("https://t.co/AbC123")).toBeNull();
    expect(linkOf("https://lnkd.in/eXyZ")).toBeNull();
    expect(linkOf("https://janedoe.example/")?.platform).toBe("site");
  });
});

describe("linksInText", () => {
  it("takes URLs and account-shaped bare links, never loose dotted words", () => {
    const t = "Coach. patreon.com/janesample | https://janesample.substack.com, hello.world/x.";
    expect(short({ links: linksInText(t) })).toEqual([
      "link:substack:janesample",
      "link:patreon:janesample",
    ]);
  });
});

describe("readBioPage", () => {
  it("returns the status and no links on a refusal", async () => {
    const fetcher = {
      userAgent: "test",
      get: async (url: string) => ({ status: 403, url, text: "blocked" }),
    };
    const r = await readBioPage(fetcher, "https://beacons.ai/janesample");
    expect(r.page).toMatchObject({ status: 403, links: [] });
    expect(r.html).toBe("blocked");
  });
});
