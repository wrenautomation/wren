# Push everywhere

2026-10-12. William: "webhooks wherever possible", a fake webhook where a platform has none (an
idle tab that waits for a change), and replies that run up to the approval and go out the moment
it comes. Builds on `designs/2026-10-11-push-not-poll.md`: an event wakes the loop, a slow poll
stays as the net.

## What each platform pushes

| Platform | Push | What it takes | Here |
|---|---|---|---|
| Facebook Page | Webhooks, `page` object: `feed` (comments), `messages` | App Live; a Page subscribed (`/{page}/subscribed_apps`); our own Page needs no review, a client's needs Advanced Access | build now |
| Instagram | Webhooks, `instagram` object: `messages`; `comments` | `messages` like the Page; `comments` needs Advanced Access (App Review) for anyone, us included | build now; comments wake on review |
| Google Business Profile | Pub/Sub, `NEW_REVIEW`, `UPDATED_REVIEW` per account | GBP API access (not filed) | build, off until access |
| LinkedIn | Webhooks, organization social actions | Community Management API, Standard tier; the Development tier disables them | tab watcher now; webhook after the tier |
| X | Activity API webhooks, pay per event ($0.005 a reply, $0.01 a DM) | credits: William's money call | tab watcher now |
| YouTube | WebSub: new uploads only, no comments | none | not now: nothing waits on our own uploads |
| TikTok | Webhooks: publish status, revoked access; no comments | callback URL on the app | not now: a post's status is read once after publish |
| Reddit | none | | tab watcher |

Sources: Meta's Instagram Platform webhooks page ("Advanced Access is required to receive
comments", "your app must be published"), LinkedIn's Community Management migration guide
("disables webhooks for social actions during the development tier"), X's pricing page.

## One door per vendor, one wake per owner

```
Meta ──POST /webhooks/meta──┐
GBP Pub/Sub ─/webhooks/gbp──┤ phone Worker: signature, then
autobrowse watcher ─────────┤ SocialPush/{meta,gbp,watch} (event digest = idempotency key)
                            ▼
              SocialPushed/<owner>: keeps what was pushed, wakes SocialWatch/<owner key>
                            ▼
              SocialWatch pass: reads the pushed posts and inboxes first, due or not
```

- `/webhooks/meta`: GET answers Meta's `hub.challenge` when `hub.verify_token` matches
  `META_WEBHOOK_TOKEN`. POST checks `X-Hub-Signature-256` against the app secret
  (`META_APP_SECRET`) or the Instagram app's (`INSTAGRAM_APP_SECRET`), then sends the body to
  `SocialPush/meta` keyed by its digest. Meta batches several entries per body.
- `SocialPush` (service) maps each entry to an owner: our Page or Instagram id
  (`WREN_META_PAGE_ID`, `WREN_META_IG_ID`) is `wren`; otherwise the `social_connections` row
  whose `external_id` (or `extra.pageId`) it names. An unknown id is dropped and counted.
- `SocialPushed/<owner>` (object) `add([{platform, kind, post?}])`: adds to its pending set, then
  `SocialWatch/<key>/wake` (and `ReachWatch/daily/wake` for our own DMs). `take()` hands the
  set to the pass and clears it.
- The pass, first: each pushed post's comments (due or not), a pushed DM's inbox
  (`SocialInbox.read` for a client, the reach inbox for us), a pushed review's platform. Then
  the usual pass. One webhook or many in a burst: one pass.
- Outside 07:00 to 23:00 a push still wakes the pass. A comment at 23:30 waits for no clock.

## Subscribing

- `wren social push meta` (CLI): sets the app's `page` and `instagram` subscriptions
  (autobrowse `meta` `POST /app/subscriptions`: app token, our callback, `META_WEBHOOK_TOKEN`),
  then subscribes our Page (`POST /{page}/subscribed_apps`, `feed,messages`). Idempotent.
  `--check` only reads.
- A client's Meta connect (`connect/oauth.ts`) subscribes its Page the same way. Before App
  Review nothing arrives for it; its 30-minute pass is the net as today.
- `wren social push gbp`: Pub/Sub topic `gbp-push` in `wrenautomation`, publisher
  `mybusiness-api-pubsub@system.gserviceaccount.com`, push to `/webhooks/gbp?token=`; each
  connected Profile's account gets `notificationSetting` with `NEW_REVIEW,UPDATED_REVIEW`.

## Tab watchers (autobrowse)

For a platform with no push we can use, autobrowse keeps one tab open as the account on a page
that marks nothing read, and reads the unread count in the tab's title (`(3) Feed | LinkedIn`),
which the site's own live channel keeps current. Design and memory bounds: autobrowse
`designs/2026-10-12-watchers-and-arming.md`.

- Each `SocialWatch/wren` pass sends `desk/watch` per watched login (`watched` in the worker:
  `linkedin@wren`, `x@wren`) with sink `/SocialPush/watch/send` and a lease to 45 minutes past the
  next pass. A loop that stops leaves no tab.
- A rise in the count sends `SocialPush/watch({owner, platform, kind: "activity"})`: an activity
  and a DM push for that platform. `SocialWatch` reads its activity now; `ReachWatch` reads that
  platform's accounts now (`SocialPushed.reach`), due or not.
- Every 10 minutes a signed-in watcher sends `kind: "alive"`. While one beat in the last 25
  minutes (`WATCH_ALIVE_MS`), ReachWatch reads that platform cold (30 minutes) instead of every 2
  after a touch. A signed-out tab never beats, so polling comes back on its own.

## Replies armed before the yes

A reply waiting in To approve gets its browser leg run up to the last step: the post open, the
reply box found. On approve, only the typing and the click remain.

- `InboxDesk.ask` on a Wren comment sends `ReachDesk.armComment`. On our own post it calls
  `Content.arm`, which runs the channel's `reply` over an arming sites client
  (`restateSites({arm})`): reads run, the first write goes to `sites/arm` instead, and
  `ArmedStop` ends the channel there. One code path builds the write for both.
- autobrowse keeps the armed tab under the call's path and target (typed words left out). The
  approve call is unchanged: the same path on the same browser takes the tab. A lapsed arm (20
  minutes, a restart, the tab died) runs the whole flow. Same result either way.
- An API leg answers `{armed: null}`: nothing to warm, and it is already fast.
- The portal's Approve is `optimistic`: the reply leaves To approve at the click with "Sending",
  the next one opens, and a refusal puts it back with its words.

## 10-31 review: the ladder, and what is live

William, 10-30: "webhooks / sses / api usage where we can --> long polling browser automation
where we can't, and all grouped together in the code." This doc is that. Per platform and event,
the first source that works:

1. Official push: Meta webhooks, GBP Pub/Sub, Gmail Pub/Sub.
2. Official stream (none in use).
3. Official API poll: `SocialWatch`, a count read first, comments only where the count moved.
4. A tab that stays open: autobrowse watchers on `linkedin@wren` and `x@wren`.
5. A browser read at human pace, under the site's caps.

Every source enters one path: the phone Worker's doors or the watcher's sink, then `SocialPush`,
then `SocialPushed/<owner>`, then one `SocialWatch` pass. The slow pass is the net.

Live on 10-31 (Restate, 24 h): `desk/watch` 44, `SocialPush/watch` 105, `SocialPushed/alive` 73,
`SocialPush/meta` 1. `wren social push meta --check`: Page `feed,messages` and Instagram
`messages,comments,mentions` subscribed to `/webhooks/meta`.

Gaps:

- Fixed (WA-986): `alive` slowed only `ReachWatch`; `SocialWatch` read each LinkedIn post every
  2 to 8 hours, so the `comments` cap (10 a day on the week-1 ramp) went to the clock. Now, while
  the watcher beats, the activity read runs first and a post is read only when a notification's
  link names it (`postsNamed`; `NAMED` state keeps it until a read takes it). The net reads a post
  daily while young, weekly after, one a pass and 4 a day (`isNetDue`, `NET_PER_DAY`): 6 of the 10
  a day stay for named posts.
  A comment only the net found counts in `unnamed`: the check that the title count rises on a
  comment. No beat: the old clock. While it beats, the notifications clock is the net too: every
  8 hours, not 2 (2 of the 4-a-day cap), so rises after noon still get a read.
- Fixed: the desk carries every `Content` read, API ones too (`sites.call("meta", …)`). When the
  Mac sleeps (lid shut: clamshell sleep, which no assertion stops), each read waited out its 5
  minutes, 10 in a row on 10-31, and a platform that had answered earlier got its posts struck.
  Now SocialWatch, ContentMetrics and ReachWatch use `unitLimits` with `oneHost`: two timeouts in
  a row end the pass's calls, no unit blamed. The 22 holds the old rule made on 10-30 and 10-31
  were let go (`wren loops holds`, `wren loops release`, new).
- Instagram `comments` arrive only with Advanced Access (App Review). Not filed (WA-987): the
  Graph read every 30 minutes is official, uncapped for us and never flagged, and every answer
  waits on William anyway. A client's Page needs the same review, so it is filed once, with the
  first client that connects Meta.
- Each platform's source is set in several places: `watched` (worker `content.ts`),
  `ACTIVITY_EVERY_MS` (`social.ts`), `WATCH_SPECS` (autobrowse), `LOOK_TIERS` (stats).

## Not now

- X Activity API: cents a month at our volume, but it needs credits. William's call; the tab
  watcher covers X meanwhile.
- YouTube WebSub and TikTok's webhooks: they push nothing anyone waits on.

## Decision log

- The webhook wakes the pass, it does not carry the comment: the pass's read is the one path that
  keeps a comment, so a lost, repeated or reordered webhook changes nothing.
- One `SocialPushed` per owner, not per platform: one pass serves a burst across platforms.
- Title counts, not the site's socket frames or badge selectors: every site keeps its title
  count current from its own channel, and one regex covers them all. Frames change shape without
  notice.
- An armed tab is its own page in the profile's browser, not the parked page, so another flow on
  the same profile can run meanwhile without losing it.
- Arms matched by path and target, not an id carried to the approve: the yes reaches autobrowse
  through four layers (InboxDesk, ReachDesk, Content, the channel). Threading an id through each
  buys nothing the path does not already say.
- Arming by running the channel over an arming client, not an `armReply` per channel: each
  channel already knows its write; a second copy per channel would drift.
- 10-31: title counts kept over the site's realtime frames (William asked for a "persistent fake
  SSE"; the watcher is that). Frames would name the post, but they change shape without notice,
  and a count read per platform already finds the post.
- 10-31: no per-platform source registry yet. Four places set sources today, all small. One
  registry comes when a fifth platform gets a watcher or a webhook.
- 12-02: option A kept for the rebuild (webhook first, reconcile poll as the net); pushes become rows in `inbound_events` before any work. See "Rebuild target".

## Rebuild target (2026-12-02)

William picked option A for the next rebuild of the multi-platform system. The current shape
stays: a webhook where a platform pushes, a slow reconcile poll as the net everywhere, and tab
watchers as fake webhooks where a platform pushes nothing.

| Option | Gain | Cost |
|---|---|---|
| **A. Webhook first, reconcile poll as the net** | Replies in seconds where a platform pushes; slow polls spare rate limits (YouTube: 10k units a day) | Two paths per platform |
| B. Poll only | One path | Slow replies; fast polls burn rate limits |
| C. Hosted unified social API (Ayrshare, Unipile) | One integration | $ a month, vendor risk, breaks the self-host rule |
| D. Tab watchers everywhere | Covers platforms with no API | Fragile; dead while the Mac sleeps |

Ranked: no lost events, reply speed, money, rate limits. Fewer than half the platforms push the
events we care about (comments, DMs), so a webhook only ever makes a platform faster; it never
replaces its poll.

Changes in the rebuild:

1. **Every push is a row first.** The door checks the signature, inserts the raw body into an
   `inbound_events` table keyed by the provider's event id (or the body digest), and answers 2xx.
   A Postgres NOTIFY wakes the worker, as `/rt/claim` does. Replaces the in-memory
   `SocialPushHold`: keeps all data, dedupes for free, and any event can be replayed.
2. **A push is a hint.** The worker reads the comment or DM from the platform's API. Carry the
   body only where the read costs quota (Meta comments today).
3. **One intake.** One table, one worker. A platform adds only its signature check and its
   map from event to account (owner).
4. **A reconcile poll per platform**, its rate set from that platform's limits. Each poll logs
   what it found that no push announced: that count is how far each platform's webhooks are
   trusted.
5. **Webhooks land on Cloudflare (the phone Worker), never the Mac.** The Mac's tab watchers
   stay as the fake webhook for X, LinkedIn and Reddit.

No webhook framework for intake: it is a signature check and an insert, and the runtime already
queues. If wren ever sends webhooks to clients, use Svix's open-source server (check its license
first). X Activity API ($0.005 a reply, $0.01 a DM) stays William's money call.
