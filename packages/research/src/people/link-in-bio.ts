/**
 * Link-in-bio pages and bio text → the accounts they link (WA-1471,
 * designs/2026-11-30-username-probe.md). An account a known account links to is theirs: the
 * probe's one proof stronger than a name. Pure over one fetch; the caller stores the page.
 */

import type { Fetcher } from "@william_jin/read/fetch";
import { USERNAME_SITES } from "../username-sites.js";
import { type ElsewhereSubject, pageOf } from "./elsewhere.js";

export interface BioLink {
  /** `handle`: a platform key (`pageOf`); `link`: an account on a probe site, or any page */
  kind: "handle" | "link";
  /** `pageOf`'s platform, a probe site's name in lower case, or `site` */
  platform: string;
  /** the handle, the username on that site, or the host */
  value: string;
  url: string;
  /** the page's own label for the link */
  title: string | null;
}

export interface BioPage {
  url: string;
  status: number;
  /** the page's name for its owner: Linktree's page title, JSON-LD's person, YouTube's channel */
  name: string | null;
  description: string | null;
  links: BioLink[];
  /** which parts gave links: `next-data`, `youtube-about`, `json-ld`, `anchors` */
  from: string[];
}

/** link-in-bio hosts: a link to one is read one hop further */
export const BIO_PAGE_PLATFORMS: readonly string[] = [
  "linktr.ee",
  "beacons.ai",
  "lnk.bio",
  "allmylinks",
  "taplink",
  "carrd.co",
  "about.me",
  "stan.store",
];

/** pages past this are cut before parsing; a YouTube About page is about 3 MB */
const MAX_HTML = 6_000_000;
const NO_SUBJECT: ElsewhereSubject = {
  firstName: null,
  lastName: null,
  firm: { name: null, domain: null },
  handles: [],
};
const ASSET = /\.(css|js|mjs|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|mp4|webm|json)$/i;

/** first path words and subdomains that are a site's own pages, never an account */
const RESERVED = new Set(
  "about add api app apps blog c careers channel community contact cookies developers discover docs download en explore faq features help home jobs legal login m mail marketplace open policies press pricing privacy register search security settings shop signin signup status store support terms tos user users videos watch www".split(
    " ",
  ),
);
const NAME = "([A-Za-z0-9._-]+)";
const esc = (s: string) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const bareHost = (h: string) => h.toLowerCase().replace(/^(www|m|en)\./, "");

/**
 * A probe site's account links as patterns over `host/path`: Maigret's own URL (a probe URL at
 * times: Twitch's is twitchtracker), then the site's host with `/name`, `/@name` and `name.host`.
 */
const SITE_PATTERNS: { platform: string; re: RegExp }[] = Object.entries(USERNAME_SITES.sites)
  .flatMap(([name, e]) => {
    const site = e as { url?: string; urlMain?: string };
    const main = (site.urlMain ?? "").replace(/\/+$/, "");
    const forms: string[] = [];
    const tpl = (site.url ?? "").replace("{urlMain}", main);
    if (tpl.includes("{username}"))
      forms.push(
        esc(
          tpl
            .replace(/^https?:\/\//i, "")
            .replace(/^(www|m|en)\./i, "")
            .replace(/\/+$/, ""),
        ).replace(esc("{username}"), NAME),
      );
    let host = "";
    try {
      host = bareHost(new URL(main).hostname);
    } catch {}
    if (host) forms.push(`${esc(host)}/${NAME}`, `${esc(host)}/@${NAME}`, `${NAME}\\.${esc(host)}`);
    return forms.map((f) => ({ platform: name.toLowerCase(), re: new RegExp(`^${f}$`, "i") }));
  })
  // stan.store is not a Maigret site; its pages are link-in-bio pages all the same
  .concat([{ platform: "stan.store", re: new RegExp(`^stan\\.store/${NAME}$`, "i") }]);

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/gi, "/")
    .replace(/&#39;/g, "'")
    .replace(/\\u002F/gi, "/");

/**
 * One link as an account: `https://x.com/https://x.com/jane` keeps its last URL, a bare
 * `twitter.com/jane` gets https. Null for assets and anything not http(s).
 */
/** a platform's own link wrappers: the read's raw answer holds the real address beside them */
const WRAPPERS = new Set(["t.co", "lnkd.in"]);

export function linkOf(raw: string, title: string | null = null): BioLink | null {
  let text = decode(raw.trim());
  const last = Math.max(text.lastIndexOf("https://"), text.lastIndexOf("http://"));
  if (last > 0) text = text.slice(last);
  if (!/^https?:\/\//i.test(text)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(text)) return null;
    text = `https://${text}`;
  }
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  if (ASSET.test(u.pathname) || WRAPPERS.has(bareHost(u.hostname))) return null;
  const page = pageOf(u.toString(), "", NO_SUBJECT);
  if (page) return { ...page, title };
  const host = bareHost(u.hostname);
  const bare = `${host}${u.pathname}`.replace(/\/+$/, "");
  for (const s of SITE_PATTERNS) {
    const name = s.re.exec(bare)?.[1];
    if (name && !RESERVED.has(name.toLowerCase()))
      return {
        kind: "link",
        platform: s.platform,
        value: name.toLowerCase(),
        url: u.toString(),
        title,
      };
  }
  return { kind: "link", platform: "site", value: host, url: u.toString(), title };
}

/**
 * Links in a bio's text: every http(s) URL, and a bare domain only when it names an account
 * (`patreon.com/jane`, not `hello.world`).
 */
export function linksInText(text: string): BioLink[] {
  const out: BioLink[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const l = linkOf(m[0].replace(/[.,;:!?]+$/, ""));
    if (l) out.push(l);
  }
  const rest = text.replace(/https?:\/\/[^\s<>"')\]]+/gi, " ");
  for (const m of rest.matchAll(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s<>"')\]]+/gi)) {
    const l = linkOf(m[0].replace(/[.,;:!?]+$/, ""));
    if (l && l.platform !== "site") out.push(l);
  }
  return dedupe(out);
}

const keyOf = (l: BioLink) => `${l.kind}:${l.platform}:${l.value}`;

function dedupe(links: BioLink[]): BioLink[] {
  const seen = new Map<string, BioLink>();
  for (const l of links) {
    const was = seen.get(keyOf(l));
    if (!was) seen.set(keyOf(l), l);
    else if (!was.title && l.title) was.title = l.title;
  }
  return [...seen.values()];
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Linktree's page data: its links, its social icons, its page title */
function nextData(html: string, add: (url: unknown, title: unknown) => void) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m?.[1]) return null;
  let props: Json;
  try {
    props = (JSON.parse(m[1]) as { props?: { pageProps?: Json } }).props?.pageProps ?? {};
  } catch {
    return null;
  }
  const lists = ["links", "socialLinks", "pinnedLinks"].map((k) => props[k]);
  if (!lists.some(Array.isArray)) return null;
  for (const list of lists)
    for (const l of Array.isArray(list) ? (list as Json[]) : []) add(l.url, l.title ?? l.type);
  const account = (props.account ?? {}) as Json;
  return {
    name: str(props.pageTitle) ?? str(account.pageTitle),
    description: str(props.description) ?? str(account.description),
  };
}

/** a YouTube channel's About links, as the page's own data holds them */
function youtubeAbout(html: string, add: (url: unknown, title: unknown) => void) {
  const re =
    /"channelExternalLinkViewModel":\{"title":\{"content":"((?:[^"\\]|\\.)*)"\},"link":\{"content":"((?:[^"\\]|\\.)*)"/g;
  let n = 0;
  for (const m of html.matchAll(re)) {
    add(m[2], m[1]);
    n++;
  }
  if (!n) return null;
  const name = /"channelMetadataRenderer":\{"title":"((?:[^"\\]|\\.)*)"/.exec(html)?.[1];
  const description = /"channelMetadataRenderer":\{[^{}]*?"description":"((?:[^"\\]|\\.)*)"/.exec(
    html,
  )?.[1];
  const jsonText = (s?: string) => {
    try {
      return s ? (JSON.parse(`"${s}"`) as string) : null;
    } catch {
      return null;
    }
  };
  return { name: jsonText(name), description: jsonText(description) };
}

/** schema.org Person or ProfilePage: the owner's name and `sameAs` links */
function jsonLd(html: string, add: (url: unknown, title: unknown) => void) {
  let name: string | null = null;
  let found = false;
  for (const m of html.matchAll(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let data: unknown;
    try {
      data = JSON.parse(m[1] ?? "");
    } catch {
      continue;
    }
    for (const node of [data].flat() as Json[]) {
      const who = ((node?.["@type"] === "ProfilePage" ? node.mainEntity : node) ?? {}) as Json;
      if (who["@type"] !== "Person" && who["@type"] !== "Organization") continue;
      found = true;
      name ??= str(who.name);
      for (const s of [who.sameAs ?? []].flat()) add(s, null);
    }
  }
  return found ? { name, description: null } : null;
}

/** A link-in-bio page or a profile with links: every account it links, and its owner's name. */
export function parseBioPage(url: string, status: number, htmlIn: string): BioPage {
  const html = htmlIn.slice(0, MAX_HTML);
  const links: BioLink[] = [];
  const from: string[] = [];
  let self: string | null = null;
  try {
    self = bareHost(new URL(url).hostname);
  } catch {}
  const add = (u: unknown, t: unknown) => {
    const l = typeof u === "string" ? linkOf(u, str(t)) : null;
    if (l && !(l.platform === "site" && l.value === self)) links.push(l);
  };
  let name: string | null = null;
  let description: string | null = null;
  for (const [part, read] of [
    ["next-data", nextData],
    ["youtube-about", youtubeAbout],
    ["json-ld", jsonLd],
  ] as const) {
    const got = read(html, add);
    if (!got) continue;
    from.push(part);
    name ??= got.name;
    description ??= got.description;
  }
  // anchors only where no page data spoke: Linktree's and YouTube's carry footers of other pages
  if (!from.includes("next-data") && !from.includes("youtube-about")) {
    const before = links.length;
    for (const m of html.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"]+)"/gi)) add(m[1], null);
    if (links.length > before) from.push("anchors");
  }
  name ??= str(decode(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? ""));
  description ??= str(
    decode(
      /<meta (?:property="og:description"|name="description") content="([^"]*)"/.exec(html)?.[1] ??
        "",
    ),
  );
  return { url, status, name, description, links: dedupe(links), from };
}

/** Fetch one page and read it. The page's text comes back too: the caller stores it. */
export async function readBioPage(
  fetcher: Fetcher,
  url: string,
): Promise<{ page: BioPage; html: string }> {
  const res = await fetcher.get(url);
  if (res.status >= 400)
    return {
      page: {
        url: res.url,
        status: res.status,
        name: null,
        description: null,
        links: [],
        from: [],
      },
      html: res.text,
    };
  return { page: parseBioPage(res.url, res.status, res.text), html: res.text };
}
