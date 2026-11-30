# Username probe and link-in-bio reader (WA-1471)

## William's words (11-30)

- On the Sherlock audit (https://claude.ai/artifact/1kRbxnv4aGCRR7hNXbNfZe): "Makes sense to include maigret". "Widen the research scope."
- "people who interact with us are inherently leads its unecessary retriction on ur end. Gdpr and ccpa are fine though"
- "I agree with datacenter ip."
- The agent picks the tool, "in the same wya skills are not epxlcitiy chosen (but can be)".

## Goal

Given one username, find the person's accounts on about 40 long-tail sites (Patreon, Substack, Gumroad, Twitch, GitHub, Linktree...). Read their link-in-bio pages. An account that links to another account of theirs proves both. Every hit waits for a person or the agent to keep or drop it. Nothing is auto-kept.

Order of trust: the probe finds candidates; a self-link or an identity check confirms; Weaver goes deep.

## Terms

- **Probe**: one username checked against the frozen site list. One `username_probes` row.
- **Site list**: `packages/research/src/username-sites.json`, the Maigret site entries we keep, frozen in git. An update is a reviewed diff.
- **Hit**: a site where the username exists. A hit proves the name is taken, not that the person took it.
- **Link-in-bio page**: Linktree, Beacons, Stan, lnk.bio, AllMyLinks, Carrd, a YouTube About page, or a bio text that holds links.
- **Self-linked**: account B is on a link-in-bio page or bio of account A, and A is already known (kept, tracked, or the start of the probe). Proof that B is theirs.
- **Canary**: a daily probe of each kept site with Maigret's own known-taken and known-free names for it.

## What exists (11-30)

- `profile_findings` (`packages/core/src/profiles-schema.ts:644`): kind `handle|link|employer`, state `found|kept|dropped`, `source` varchar(24) with no check constraint, `detail` jsonb, `ref` unique per profile. A kept handle becomes a key, and a key can merge two profiles.
- Profile research writes findings in `packages/research/src/people/profile-research.ts` (`FindingRow`, sources `cache|google|search|linkedin|elsewhere`).
- `lead-fit.ts:99` `foundFor` reads `found` and `kept` rows into the lead-fit check.
- Creator find (`packages/research/src/creator-find.ts`): search hits → `candidatesOf` → a pick labels them → tracking. Six platforms only.
- `tracked_creators.raw` holds Instagram `biography` and X `profile_bio`. YouTube and TikTok reads hold no bio.
- `normalizeHandle` (`packages/core/src/touches.ts:172`) knows the platforms we track.
- Box units: `deploy/scripts/box-*.sh`, sent by CI's `box_script` over SSM (`deploy.sh:62-65`). Each is idempotent: same config and image, left running.
- Alerts: one notifier, one channel (#ops, WA-1472).

## Measured (11-30, `scratchpad/probe-measure/`)

Maigret 0.6.7, 49 sites, `--timeout 15 --retries 1`, five names: three public creators, two made-up.

| Fact | Value |
|---|---|
| Hits per real creator | 16 to 27 of 49 |
| Hits per made-up name | 0 |
| EC2 box vs Mac (residential) | same hits |
| Peak RSS, full Maigret db loaded | 269 MB |
| Peak RSS, our sites only | 168 MB |
| Blocked from both IPs | ProductHunt, Behance, BuyMeACoffee (Cloudflare), Hashnode (timeout) |

Taken-by-someone-else is common: one creator's name hit Snapchat and Telegram accounts with no link to him. A username-only hit is weak.

Sherlock is broken on Instagram, TikTok, X and Reddit (the audit). We read those platforms through autobrowse and the creator reads, so the probe skips them, plus LinkedIn and Facebook.

## Decision 1: where the probe runs

Priorities, in order: (1) no harm to an IP that does other work, (2) one deploy path and one alert path, (3) cost, (4) hit quality. William accepted a datacenter IP, and the measurement shows no loss against the Mac.

| Option | For | Against |
|---|---|---|
| **A. EC2 box, a `box-username-probe.sh` unit (recommended)** | CI deploys it like nats and pgbouncer. The worker calls 127.0.0.1, so no auth and no network hop. The canary runs from the same IP as the probe. $0 more | Shares the box IP. A site that bans it bans only our probes there; the box reads no other of these sites |
| B. RackNerd VPS | Spare memory | Manual deploy (`deploy-vps.sh`). Its IP is the mailifier's SMTP HELO identity: a block list hit from probes hurts address checks. A second alert path |
| C. Python Lambda | A new IP per cold start, so bans do not stick | A third runtime and deploy path. The canary cannot test "our IP", since there is none. Bigger cold starts with the Maigret db |
| D. The Mac desk | Residential IP | Sleeps; the measurement showed no gain over the box |

**Pick A.** If bans start (the canary shows it), C is the way out: the server's request shape does not change.

## Decision 2: library run per request, not a CLI per request

The container runs one small Python stdlib HTTP server on 127.0.0.1. Each `/probe` request runs Maigret as a library with the site entries the request sends. Options:

- CLI per request: writes report files, parses stdout, loads Maigret's full db (269 MB).
- Library per request (pick): the request carries only our entries, so the db on the box never matters and an update is a git diff. 168 MB peak. One run at a time, under a 256 MB container cap.
- A long-lived Maigret process with a warm db: saves about a second, holds memory all day.

## Design

### 1. Link-in-bio reader (`packages/research/src/people/link-in-bio.ts`)

- In: a URL (a link page, or a profile with a bio) or a bio text.
- Fetch with `PoliteFetcher` (`@william_jin/read/fetch`). Linktree and Beacons pages carry their links as JSON in the page (`__NEXT_DATA__`); read that first, the anchors second.
- Out: every link, each through `normalizeHandle`. A known platform gives `{platform, handle}`; the rest stay links.
- Bio text from `tracked_creators.raw` (IG `biography`, X `profile_bio`) goes through the same link pass with no fetch.
- Store the fetched page in the page store like every other read (keep data).

### 2. Box unit `deploy/scripts/box-username-probe.sh`

- Image `wren-username-probe:0.6.7`, built on the box from `python:3.12-slim` and `pip install maigret==0.6.7`. Same image and server file: left running.
- `--network host`, server on `127.0.0.1:4790`, `--memory 256m`, logs capped like nats.
- `POST /probe {username, sites: [<Maigret entries>], timeout}` → `{maigret, sites: {<name>: {status, url, http_status, ids, error}}}`. Maigret's `ids` (profile fields it extracts) stay whole.
- One run at a time. A second request waits on the lock; the worker's timeout covers the wait.
- `GET /health` for the unit's up check and the canary.
- `deploy.sh`: `bg username-probe box_script username-probe box-username-probe.sh`.

### 3. `UsernameProbe` service (box lane)

- Handler `probe({username, why, by, profileId?, personId?})`. Added to `BOX_SERVICES`.
- One journaled step calls the box server and writes the `username_probes` row. A retry replays the journal; it never probes again.
- Then, per hit with a bio or a link page, the link-in-bio reader. Then the `matched` score (below).
- A daily cap (setting `usernameProbe.dailyMax`, default 200). Over the cap: the call fails with the count.

### 4. Table `username_probes` (packages/research)

| Column | Holds |
|---|---|
| id, at | |
| username | as asked |
| why | the caller's reason, required |
| by | agent id or person |
| profile_id, person_id | nullable: the profile or creator person it was for |
| maigret, sites_hash | the version and the site list's hash, so a result can be read against its list |
| state | `running`, `done`, `failed` |
| results | jsonb: every site's whole result, hits and misses |
| links | jsonb: what the link-in-bio reader found per hit |
| error | text |

### 5. Findings

- Each hit with a `profileId` becomes a `profile_findings` row: source `probe`, state `found`.
- Kind `handle` when `normalizeHandle` knows the platform, else `link`.
- `detail.matched = {name, firm, selfLinked}`:
  - `name`: the display name on the hit matches the profile's name.
  - `firm`: the bio names their firm.
  - `selfLinked`: a known account links to it, or it links to a known account.
- Confidence: self-linked 0.9; name and firm 0.6; name 0.4; username only 0.1. A username-only hit sorts last.
- A link-in-bio finding gets source `bio`.
- Never auto-kept: a kept handle is a key, and a wrong key merges two people.

### 6. Lead fit

`foundFor` skips `source = 'probe' and state = 'found'`. A probe hit feeds lead fit only after someone keeps it. Self-linked `bio` rows still count.

### 7. Canary (daily job)

- For each site in the list: probe Maigret's `usernameClaimed` and `usernameUnclaimed` for that site, through the same `/probe`.
- Broken = the claimed name reads absent, or the free name reads present.
- Broken sites go to the notifier (#ops) as one message with each site and its result. The probe marks results from a broken site as `unchecked` until the next green canary.
- The canary writes its own `username_probes` rows (`why: canary`), so its history is a query.

### 8. CLI `wren people probe <username> --why "<reason>" [--profile <id>] [--json]`

The agent's tool. JSON out: the hits, the matched scores, the row id. Weaver and the people skill call it; the agent decides when (the same as skills: implicit, or named).

### 9. Creator find

Each find with a handle runs one probe on it. Hits enter `candidatesOf` as `FindHit` with `sources: ["probe"]` and the `matched` detail. The pick labels them like search hits. This is the UI proof: a find's sheet shows the long-tail accounts with their proof.

## States (the box server and the service)

| State | Shows | Next |
|---|---|---|
| running | the row, `state: running` | done, failed |
| done, hits | per-site results, findings written | |
| done, no hits | per-site results, no findings | |
| site timeout | that site `error: timeout`; the rest stand | |
| server down | step fails, the runtime retries | done, failed |
| over the daily cap | failed with the count | |
| canary red | site results `unchecked`, one #ops message | canary green |

## Non-goals

- Instagram, TikTok, X, LinkedIn, Reddit, Facebook. Their reads exist elsewhere.
- Adult-tagged sites.
- Maigret's recursive search (`--no-recursion`): one username in, one probe out. The agent probes again on a new name.
- Auto-keep of any hit.
- Rotating IPs, until the canary shows bans.

## Risks

- **Wrong person.** A taken name is often someone else. Mitigation: confidence by proof, never auto-kept, lead fit skips unkept hits.
- **Site drift.** A site changes its page and reads wrong. Mitigation: the daily canary, the frozen list, a reviewed diff on update.
- **Box memory.** 256 MB cap, one run at a time. The box's other containers keep their caps.
- **Box IP bans.** A ban hits only probes; the canary shows it. Way out: option C.

## Build order

1. Link-in-bio reader, with fixtures from real Linktree and Beacons pages (synthetic names in tests).
2. `box-username-probe.sh` and the server; first run on the box by SSM.
3. `UsernameProbe` service and `username_probes`.
4. Findings and `matched`.
5. `foundFor` filter.
6. Canary job.
7. `wren people probe`.
8. Creator find, proved on a real find.

## Decision log

- 2026-11-30: host A (EC2 box unit). William accepted a datacenter IP; measurement showed the box equal to the Mac.
- 2026-11-30: library run per request with our site entries sent in, over a CLI run with Maigret's full db (168 vs 269 MB, and the list lives in git).
