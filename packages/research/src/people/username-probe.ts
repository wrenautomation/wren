/**
 * Username probe (WA-1471, designs/2026-11-30-username-probe.md): one username on the frozen site
 * list through Maigret on the box (`deploy/scripts/box-username-probe.sh`), the daily canary's
 * verdicts, and the findings a probe gives a profile. The service (`restate/username-probe.ts`)
 * runs these as steps; every function here is one step or pure.
 */

import { createHash } from "node:crypto";
import type { Fetcher } from "@william_jin/read/fetch";
import { limitOf } from "@wren/core/limits";
import { profileFindings } from "@wren/core/profiles-schema";
import { atomic, type Queryable } from "@wren/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { pgSafe } from "../findings.js";
import { USERNAME_PROBE_LIMIT, USERNAME_RESIDENTIAL_LIMIT } from "../limits.js";
import { documents } from "../schema.js";
import {
  type UsernameCanaryVerdict,
  type UsernameExit,
  type UsernameExitVerdict,
  type UsernameSiteResult,
  usernameProbes,
} from "../username-probes-schema.js";
import { USERNAME_SITES } from "../username-sites.js";
import {
  BIO_PAGE_PLATFORMS,
  type BioLink,
  linkOf,
  linksInText,
  readBioPage,
} from "./link-in-bio.js";
import { mentionsFirm, sameName } from "./names.js";
import { type readProfileFacts, subjectOf } from "./profile-research.js";

/** the box server, on the box's loopback (`--network host`) */
export const USERNAME_PROBE_URL = "http://127.0.0.1:4790";
/** the box waits 120 s for its one slot and cuts a run at 600 s; the rest is margin */
export const BOX_CALL_MS = 750_000;
/** what a result reads against: the entries sent, hashed */
export const USERNAME_SITES_HASH = createHash("sha256")
  .update(JSON.stringify(USERNAME_SITES))
  .digest("hex");

// ---- the box ---------------------------------------------------------------------------

export interface ProbeAnswer {
  maigret: string;
  seconds: number;
  /** absent from boxes before WA-1477: direct */
  exit?: UsernameExit;
  sites: Record<string, UsernameSiteResult>;
}
export interface SelfCheckAnswer {
  maigret: string;
  seconds: number;
  exit?: UsernameExit;
  sites: Record<string, { issues: string[]; recommendations: string[] }>;
}
/** `exit` by name only: the proxy login lives in the box container's env, never in a request */
export interface BoxAsk {
  exit?: UsernameExit;
  /** a subset of the site list; absent = all */
  sites?: readonly string[];
}
export interface UsernameBox {
  probe(username: string, ask?: BoxAsk): Promise<ProbeAnswer>;
  selfCheck(ask?: BoxAsk): Promise<SelfCheckAnswer>;
}

/** The site list, or only the named sites of it. */
export function sitesDb(names?: readonly string[]) {
  if (!names) return USERNAME_SITES;
  const all = USERNAME_SITES.sites as Record<string, unknown>;
  return {
    ...USERNAME_SITES,
    sites: Object.fromEntries(names.filter((n) => n in all).map((n) => [n, all[n]])),
  };
}

/** The box server over HTTP. A non-2xx (busy 503, cut 504) throws: the step retries. */
export function usernameBox(url = USERNAME_PROBE_URL, fetchFn: typeof fetch = fetch): UsernameBox {
  const post = async <T>(path: string, body: Record<string, unknown>): Promise<T> => {
    const res = await fetchFn(`${url}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(BOX_CALL_MS),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`username box ${path}: ${res.status} ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  };
  return {
    probe: (username, ask = {}) =>
      post("/probe", {
        username,
        db: sitesDb(ask.sites),
        timeout: 15,
        retries: 1,
        exit: ask.exit ?? "direct",
      }),
    selfCheck: (ask = {}) =>
      post("/selfcheck", { db: sitesDb(ask.sites), exit: ask.exit ?? "direct" }),
  };
}

// ---- the residential exit (Decision 3, WA-1477) ----------------------------------------

/**
 * Takes up to `count` site checks from the daily residential cap and writes them on the row
 * before the send, so failed and retried sends count too. `per`: requests a site check makes
 * (a self-check sends 2: a claimed and an unclaimed name). Returns the site checks granted.
 */
export async function spendResidential(
  db: Queryable,
  rowId: number,
  count: number,
  per = 1,
): Promise<number> {
  if (count <= 0) return 0;
  const max = (await limitOf(db, null, USERNAME_RESIDENTIAL_LIMIT)).perDay;
  return atomic(db, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('username_probes_residential'))`);
    const [{ used } = { used: 0 }] = (await tx.execute(sql`
      select coalesce(sum(residential_checks), 0)::int used from username_probes
      where at > now() - interval '24 hours'`)) as unknown as { used: number }[];
    const granted = Math.max(0, Math.min(count, Math.floor((max - used) / per)));
    if (granted)
      await tx
        .update(usernameProbes)
        .set({ residentialChecks: sql`${usernameProbes.residentialChecks} + ${granted * per}` })
        .where(eq(usernameProbes.id, rowId));
    return granted;
  });
}

/**
 * Sites to check again through the residential exit: the box IP gave `unknown`, and the last
 * canary passed the site through the proxy. A proxy can get a consent or captcha page that reads
 * as `available`, so only a site whose proxied self-check passed is trusted.
 */
export function recheckSites(
  sites: Record<string, UsernameSiteResult>,
  canary: { sites: Record<string, UsernameCanaryVerdict> } | null,
): string[] {
  return Object.entries(sites)
    .filter(([name, r]) => {
      const v = canary?.sites[name];
      return r.status === "unknown" && v?.verdict !== "broken" && v?.residential?.verdict === "ok";
    })
    .map(([name]) => name);
}

/** What the recheck step did: the answer for the sites sent, or why some were not sent. */
export interface Recheck {
  asked: string[];
  sent: string[];
  answer: ProbeAnswer | null;
  /** why `asked` sites were not sent or not answered */
  note: string | null;
}

/**
 * The box IP's answers with the recheck's: a residential answer that is not `unknown` wins.
 * Each rechecked site keeps both whole answers in `exits`; one not sent says why in `recheck`.
 */
export function withResidential(
  direct: Record<string, UsernameSiteResult>,
  recheck: Recheck,
): Record<string, UsernameSiteResult> {
  const out: Record<string, UsernameSiteResult> = {};
  const asked = new Set(recheck.asked);
  for (const [name, r] of Object.entries(direct)) {
    const rr = recheck.answer?.sites[name];
    if (rr) {
      const exits = { direct: r, residential: rr };
      out[name] =
        rr.status === "unknown"
          ? { ...r, exit: "direct", exits }
          : { ...rr, exit: "residential", exits };
    } else if (asked.has(name)) {
      out[name] = {
        ...r,
        exit: "direct",
        recheck: recheck.note ?? "not answered on the residential exit",
      };
    } else out[name] = { ...r, exit: "direct" };
  }
  return out;
}

// ---- queue -----------------------------------------------------------------------------

export interface ProbeAsk {
  username: string;
  why: string;
  /** the agent's id or the person's email */
  by: string;
  profileId?: number | null;
  /** a creator person: the hits land on their profile whose handle is this username */
  personId?: number | null;
}

/** `@Jane.Doe ` → `Jane.Doe`; null when it cannot be a username on any site */
export function usernameOf(raw: string): string | null {
  const u = raw.trim().replace(/^@/, "");
  return /^[A-Za-z0-9._-]{1,100}$/.test(u) ? u : null;
}

/** The creator's profile whose handle key is this username; null when none is. */
export async function creatorProfile(
  db: Queryable,
  personId: number,
  username: string,
): Promise<number | null> {
  const rows = (await db.execute(sql`
    select k.profile_id from tracked_creators c
    join social_handles h on h.id = c.handle_id
    join profile_keys k on k.kind = 'handle:' || h.platform and k.value = h.handle
    where c.person_id = ${personId} and lower(h.handle) = lower(${username})
    order by k.profile_id limit 1`)) as unknown as { profile_id: number }[];
  return rows[0]?.profile_id ?? null;
}

/**
 * A probe's row, `running`, before the send. Refused past the daily cap: probes of kind `probe`
 * in the last 24 h, counted under a lock so two callers cannot both take the last one.
 */
export async function queueUsernameProbe(
  db: Queryable,
  ask: ProbeAsk,
): Promise<{ probeId: number; profileId: number | null }> {
  const username = usernameOf(ask.username);
  if (!username) throw new Error(`not a username: ${ask.username}`);
  const why = ask.why.trim();
  if (!why) throw new Error("a probe needs a why");
  if (ask.personId) {
    const [p] = (await db.execute(
      sql`select id from creator_people where id = ${ask.personId}`,
    )) as unknown as { id: number }[];
    if (!p) throw new Error(`no creator #${ask.personId}`);
  }
  const profileId =
    ask.profileId ?? (ask.personId ? await creatorProfile(db, ask.personId, username) : null);
  if (ask.profileId) {
    const [p] = (await db.execute(
      sql`select id from profiles where id = ${ask.profileId}`,
    )) as unknown as { id: number }[];
    if (!p) throw new Error(`no profile #${ask.profileId}`);
  }
  const max = (await limitOf(db, null, USERNAME_PROBE_LIMIT)).perDay;
  return atomic(db, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('username_probes'))`);
    const [{ n } = { n: 0 }] = (await tx.execute(sql`
      select count(*)::int n from username_probes
      where kind = 'probe' and at > now() - interval '24 hours'`)) as unknown as { n: number }[];
    if (n >= max) throw new Error(`daily cap reached: ${n} of ${max} probes in the last 24 hours`);
    const [row] = await tx
      .insert(usernameProbes)
      .values({
        kind: "probe",
        username,
        why,
        by: ask.by,
        profileId,
        personId: ask.personId ?? null,
        sitesHash: USERNAME_SITES_HASH,
      })
      .returning({ id: usernameProbes.id });
    if (!row) throw new Error("username probe row not written");
    return { probeId: row.id, profileId };
  });
}

/** A send that never reached the service: its row fails, saying so. */
export async function failUsernameProbe(db: Queryable, probeId: number, error: string) {
  await db
    .update(usernameProbes)
    .set({ state: "failed", error: error.slice(0, 10_000), doneAt: sql`now()` })
    .where(and(eq(usernameProbes.id, probeId), eq(usernameProbes.state, "running")));
}

export async function readUsernameProbe(db: Queryable, probeId: number) {
  const [row] = await db.select().from(usernameProbes).where(eq(usernameProbes.id, probeId));
  return row ?? null;
}

// ---- canary ----------------------------------------------------------------------------

/**
 * Maigret's `self_check` issues as one verdict. "Error checking" and "Cannot connect" are the
 * site's status `unknown`: the exit was refused. The rest (a claimed name not seen, an unclaimed
 * one seen, an error) mean the site's check no longer reads the page right.
 */
export function canaryVerdict(issues: string[]): UsernameExitVerdict["verdict"] {
  if (!issues.length) return "ok";
  const refused = issues.every(
    (i) => i.startsWith("Error checking") || i.startsWith("Cannot connect"),
  );
  return refused ? "refused" : "broken";
}

const exitVerdict = (
  s: { issues: string[]; recommendations: string[] } | undefined,
): UsernameExitVerdict =>
  s
    ? { verdict: canaryVerdict(s.issues), issues: s.issues, recommendations: s.recommendations }
    : { verdict: "broken", issues: ["not in the self-check's answer"], recommendations: [] };

/**
 * Per site: the box IP's verdict and, beside it, the residential one. `residential` null: that
 * check did not run (`note` says why), so every site reads `unchecked` there.
 */
export function canaryResults(
  direct: SelfCheckAnswer,
  residential: SelfCheckAnswer | null = null,
  note: string | null = null,
): Record<string, UsernameCanaryVerdict> {
  const out: Record<string, UsernameCanaryVerdict> = {};
  for (const name of Object.keys(USERNAME_SITES.sites)) {
    const r = residential?.sites[name];
    out[name] = {
      ...exitVerdict(direct.sites[name]),
      residential: r
        ? exitVerdict(r)
        : { verdict: "unchecked", why: note ?? "not in the residential self-check" },
    };
  }
  return out;
}

/** The last finished canary's verdicts; null before the first one (every site trusted). */
export async function lastCanary(
  db: Queryable,
  /** a canary's own row, left out when it reads the one before it */
  notId?: number,
): Promise<{ id: number; at: Date; sites: Record<string, UsernameCanaryVerdict> } | null> {
  const [row] = await db
    .select({ id: usernameProbes.id, at: usernameProbes.at, results: usernameProbes.results })
    .from(usernameProbes)
    .where(
      and(
        eq(usernameProbes.kind, "canary"),
        eq(usernameProbes.state, "done"),
        notId === undefined ? undefined : sql`${usernameProbes.id} <> ${notId}`,
      ),
    )
    .orderBy(desc(usernameProbes.at))
    .limit(1);
  if (!row?.results) return null;
  return {
    id: row.id,
    at: row.at,
    sites: row.results as Record<string, UsernameCanaryVerdict>,
  };
}

/** Sites whose verdict got worse since the last canary, and those back to ok. */
export function canaryChanges(
  before: Record<string, UsernameCanaryVerdict> | null,
  now: Record<string, UsernameCanaryVerdict>,
): { worse: string[]; back: string[] } {
  const worse: string[] = [];
  const back: string[] = [];
  for (const [name, v] of Object.entries(now)) {
    const was = before?.[name]?.verdict ?? "ok";
    if (v.verdict !== "ok" && v.verdict !== was) worse.push(name);
    if (v.verdict === "ok" && was !== "ok") back.push(name);
  }
  return { worse, back };
}

/**
 * A broken site reads `unchecked` whatever the box said; the box's own answer stays in `error`.
 * A refused site keeps the box's answer: `unknown` already says it.
 */
export function withCanary(
  sites: Record<string, UsernameSiteResult>,
  canary: { at: Date; sites: Record<string, UsernameCanaryVerdict> } | null,
): Record<string, UsernameSiteResult> {
  if (!canary) return sites;
  const out: Record<string, UsernameSiteResult> = {};
  for (const [name, r] of Object.entries(sites)) {
    const v = canary.sites[name];
    out[name] =
      v?.verdict === "broken"
        ? {
            ...r,
            status: "unchecked",
            error: {
              type: "unchecked",
              desc: `failed the canary of ${new Date(canary.at).toISOString().slice(0, 10)} (${v.issues.join("; ")}); the box said ${r.status}`,
            },
          }
        : r;
  }
  return out;
}

/** The canary's row, `running`: the residential cap counts on it before the send. */
export async function openCanary(db: Queryable, o: { why: string; by: string }): Promise<number> {
  const [row] = await db
    .insert(usernameProbes)
    .values({ kind: "canary", username: "-", why: o.why, by: o.by, sitesHash: USERNAME_SITES_HASH })
    .returning({ id: usernameProbes.id });
  if (!row) throw new Error("canary row not written");
  return row.id;
}

export async function finishCanary(
  db: Queryable,
  canaryId: number,
  o: { answer: SelfCheckAnswer; seconds: number; results: Record<string, UsernameCanaryVerdict> },
) {
  await db
    .update(usernameProbes)
    .set({
      maigret: o.answer.maigret,
      state: "done",
      seconds: o.seconds,
      results: pgSafe(o.results) as Record<string, UsernameCanaryVerdict>,
      doneAt: sql`now()`,
    })
    .where(eq(usernameProbes.id, canaryId));
}

// ---- the probe's row -------------------------------------------------------------------

export async function recordProbe(
  db: Queryable,
  probeId: number,
  answer: ProbeAnswer,
  sites: Record<string, UsernameSiteResult>,
  /** both exits' run time */
  seconds = answer.seconds,
) {
  await db
    .update(usernameProbes)
    .set({
      maigret: answer.maigret,
      seconds,
      results: pgSafe(sites),
      state: "done",
      error: null,
      doneAt: sql`now()`,
    })
    .where(eq(usernameProbes.id, probeId));
}

// ---- known accounts' links -------------------------------------------------------------

/** One known account's links: from its bio's text and fields, and one hop into its link pages. */
export interface AccountLinks {
  bio: BioLink[];
  pages: {
    url: string;
    status: number;
    name: string | null;
    links: BioLink[];
    document: number | null;
  }[];
}

/** link pages read per known account at most */
const PAGES_PER_ACCOUNT = 4;
const MAX_STRING = 20_000;

/** Every string in a read's raw answer, depth-first; bios hide in many fields. */
function stringsOf(v: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 6 || out.length > 400) return out;
  if (typeof v === "string") {
    if (v.length <= MAX_STRING) out.push(v);
  } else if (Array.isArray(v)) for (const x of v) stringsOf(x, out, depth + 1);
  else if (v && typeof v === "object")
    for (const x of Object.values(v as Record<string, unknown>)) stringsOf(x, out, depth + 1);
  return out;
}

/** The profile's accounts we read (`tracked_creators.raw`), keyed `platform:handle`. */
export async function knownAccounts(
  db: Queryable,
  profileId: number,
): Promise<{ key: string; platform: string; handle: string; raw: unknown }[]> {
  const rows = (await db.execute(sql`
    select h.platform, h.handle, c.raw from profile_keys k
    join social_handles h on k.kind = 'handle:' || h.platform and k.value = h.handle
    join tracked_creators c on c.handle_id = h.id
    where k.profile_id = ${profileId} and c.raw is not null
    order by h.platform, h.handle`)) as unknown as {
    platform: string;
    handle: string;
    raw: unknown;
  }[];
  return rows.map((r) => ({ key: `${r.platform}:${r.handle}`, ...r }));
}

/** Keep one fetched page as a document; its id, or null when the row was not written. */
async function keepPage(
  db: Queryable,
  url: string,
  finalUrl: string,
  status: number,
  name: string | null,
  html: string,
  text: string,
): Promise<number | null> {
  const contentHash = createHash("sha256").update(html).digest("hex");
  const [made] = await db
    .insert(documents)
    .values(
      pgSafe({
        url,
        finalUrl,
        kind: "profile" as const,
        statusCode: status,
        contentHash,
        title: name,
        text,
        html,
        fetchTier: "httpx",
      }),
    )
    .onConflictDoNothing({ target: [documents.url, documents.contentHash] })
    .returning({ id: documents.id });
  if (made) return made.id;
  const [had] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.url, url), eq(documents.contentHash, contentHash)));
  return had?.id ?? null;
}

/**
 * Read each known account's links: its bio, then its link-in-bio pages one hop on. A page that
 * fails is a line with its status; the rest go on. No fetcher: bios only.
 */
export async function readKnownLinks(
  db: Queryable,
  profileId: number,
  fetcher: Fetcher | null,
): Promise<Record<string, AccountLinks>> {
  const out: Record<string, AccountLinks> = {};
  for (const a of await knownAccounts(db, profileId)) {
    const bio = linksInText(stringsOf(a.raw).join("\n"));
    const pages: AccountLinks["pages"] = [];
    const hop = bio
      .filter((l) => BIO_PAGE_PLATFORMS.includes(l.platform))
      .slice(0, PAGES_PER_ACCOUNT);
    for (const l of fetcher ? hop : []) {
      try {
        const { page, html } = await readBioPage(fetcher as Fetcher, l.url);
        const text = [page.name, page.description, ...page.links.map((x) => x.url)]
          .filter(Boolean)
          .join("\n");
        const document = await keepPage(db, l.url, page.url, page.status, page.name, html, text);
        pages.push({
          url: page.url,
          status: page.status,
          name: page.name,
          links: page.links,
          document,
        });
      } catch (err) {
        pages.push({
          url: l.url,
          status: 0,
          name: (err instanceof Error ? err.message : String(err)).slice(0, 300),
          links: [],
          document: null,
        });
      }
    }
    out[a.key] = { bio, pages };
  }
  return out;
}

export async function recordLinks(
  db: Queryable,
  probeId: number,
  links: Record<string, AccountLinks>,
) {
  await db
    .update(usernameProbes)
    .set({ links: pgSafe(links) })
    .where(eq(usernameProbes.id, probeId));
}

// ---- findings --------------------------------------------------------------------------

export interface ProbeFinding {
  kind: "handle" | "link";
  platform: string;
  /** a handle, or the account's URL */
  value: string;
  url: string;
  source: "probe" | "bio";
  confidence: number;
  detail: Record<string, unknown>;
  ref: string;
}

const REF_MAX = 400;
const refOf = (kind: string, platform: string, value: string) =>
  `${kind}:${platform}:${value}`.slice(0, REF_MAX);
const idOf = (l: Pick<BioLink, "kind" | "platform" | "value">) =>
  `${l.kind}:${l.platform}:${l.value.toLowerCase()}`;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** A hit as an account: `pageOf`'s platform when it knows the host, else the site's own id. */
export function accountOf(
  site: string,
  url: string,
  username: string,
): Pick<BioLink, "kind" | "platform" | "value" | "url"> {
  const l = linkOf(url);
  if (l && l.platform !== "site")
    return { kind: l.kind, platform: l.platform, value: l.value, url: l.url };
  return { kind: "link", platform: site.toLowerCase(), value: username.toLowerCase(), url };
}

/**
 * The findings a done probe gives a profile. A hit scores on `judge`'s terms: the name it shows
 * (0.4), the firm in its bio (0.3); a link to it from a known account makes it 0.9. A hit that
 * shows another name is 0.05, a bare hit 0.1. A link on a known account that no hit covers is a
 * `bio` row. A handle the profile holds is no finding.
 */
export function probeFindings(
  probeId: number,
  username: string,
  sites: Record<string, UsernameSiteResult>,
  facts: Awaited<ReturnType<typeof readProfileFacts>>,
  known: Record<string, AccountLinks>,
): ProbeFinding[] {
  const subject = subjectOf(facts);
  const fullName = [subject.firstName, subject.lastName].filter(Boolean).join(" ");
  const held = new Set(facts.handles.map((h) => `${h.platform}:${h.handle.toLowerCase()}`));
  const linked = new Map<string, { from: string; via: string | null; link: BioLink }>();
  for (const [account, a] of Object.entries(known)) {
    for (const l of a.bio)
      if (!linked.has(idOf(l))) linked.set(idOf(l), { from: account, via: null, link: l });
    for (const p of a.pages)
      for (const l of p.links)
        if (!linked.has(idOf(l))) linked.set(idOf(l), { from: account, via: p.url, link: l });
  }
  const out = new Map<string, ProbeFinding>();
  const add = (f: ProbeFinding) => {
    const had = out.get(f.ref);
    if (!had || had.confidence < f.confidence) out.set(f.ref, f);
  };
  for (const [site, r] of Object.entries(sites)) {
    if (r.status !== "claimed" || !r.url) continue;
    const acct = accountOf(site, r.url, username);
    if (held.has(`${acct.platform}:${acct.value.toLowerCase()}`)) continue;
    const ids = r.ids ?? {};
    const shown = str(ids.fullname) ?? str(ids.name);
    const bio = [ids.bio, ids.publication_bio, ids.description].map(str).filter(Boolean).join(" ");
    const name = !!shown && sameName(subject, shown);
    const firm = !!bio && mentionsFirm(bio, subject.firm, fullName ? [fullName] : []);
    const self = linked.get(idOf(acct));
    const otherName = !!shown && !name && !!subject.firstName && !!subject.lastName;
    const confidence = self
      ? 0.9
      : name || firm
        ? (name ? 0.4 : 0) + (firm ? 0.3 : 0)
        : otherName
          ? 0.05
          : 0.1;
    add({
      kind: acct.kind,
      platform: acct.platform,
      value: acct.kind === "handle" ? acct.value : r.url,
      url: acct.url,
      source: "probe",
      confidence: Math.round(confidence * 100) / 100,
      detail: {
        probeId,
        site,
        matched: { name, firm, selfLinked: !!self },
        ...(self ? { linkedFrom: self.from, ...(self.via ? { via: self.via } : {}) } : {}),
        ids: r.ids,
      },
      ref: refOf(acct.kind, acct.platform, acct.value.toLowerCase()),
    });
  }
  for (const [id, l] of linked) {
    const ref = refOf(l.link.kind, l.link.platform, l.link.value.toLowerCase());
    if (out.has(ref) || held.has(`${l.link.platform}:${l.link.value.toLowerCase()}`)) continue;
    if (l.from === `${l.link.platform}:${l.link.value}`) continue;
    add({
      kind: l.link.kind,
      platform: l.link.platform,
      value: l.link.kind === "handle" ? l.link.value : l.link.url,
      url: l.link.url,
      source: "bio",
      // a link the account wrote itself; one page further on, a little less sure
      confidence: l.via ? 0.7 : 0.8,
      detail: {
        probeId,
        linkedFrom: l.from,
        ...(l.via ? { via: l.via } : {}),
        title: l.link.title,
        id,
      },
      ref,
    });
  }
  return [...out.values()].sort((a, b) => b.confidence - a.confidence);
}

/**
 * Write a probe's findings. A row the probe or a bio wrote before moves to the new reading, its
 * confidence never lower. Another writer's row keeps its source, value and confidence floor; it
 * only gains the probe's id. What was decided (state, decidedBy, decidedAt) never moves.
 */
export async function writeProbeFindings(
  db: Queryable,
  profileId: number,
  rows: ProbeFinding[],
): Promise<number> {
  await atomic(db, async (tx) => {
    for (const f of rows) {
      const ours = sql`${profileFindings.source} in ('probe', 'bio')`;
      const keep = <T>(col: T, fresh: unknown) =>
        sql`case when ${ours} then ${fresh} else ${col} end`;
      await tx
        .insert(profileFindings)
        .values({
          profileId,
          kind: f.kind,
          ref: f.ref,
          platform: f.platform,
          value: f.value,
          url: f.url,
          source: f.source,
          confidence: f.confidence,
          detail: pgSafe(f.detail),
        })
        .onConflictDoUpdate({
          target: [profileFindings.profileId, profileFindings.ref],
          set: {
            value: keep(profileFindings.value, sql`excluded.value`),
            url: keep(profileFindings.url, sql`excluded.url`),
            source: keep(profileFindings.source, sql`excluded.source`),
            confidence: sql`greatest(${profileFindings.confidence}, excluded.confidence)`,
            detail: keep(profileFindings.detail, sql`excluded.detail`) as unknown as Record<
              string,
              unknown
            >,
            at: sql`case when ${ours} then now() else ${profileFindings.at} end`,
          },
        });
      // another writer's row: the probe's id added, the rest as that writer left it
      await tx.execute(sql`
        update profile_findings
        set detail = coalesce(detail, '{}'::jsonb) || jsonb_build_object('probeId', ${f.detail.probeId as number}::int)
        where profile_id = ${profileId} and ref = ${f.ref} and source not in ('probe', 'bio')`);
    }
  });
  return rows.length;
}
