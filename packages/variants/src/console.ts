/**
 * VariantsConsole: the portal's Variants app. Reads the queue blind (no change notes,
 * names, parents, guides or agent), signs media for the player, writes William's calls and notes.
 */

import {
  type Anchor,
  BATCH_SORTS,
  type BatchSort,
  GUIDE_STATES,
  KINDS,
  type Kind,
  type NewPin,
  PIN_KINDS,
  type PinMove,
  type PinRow,
  type PinView,
  type SampleRow,
  TONES,
  VERDICTS,
  VireoError,
  WIDTHS,
  type Width,
} from "@william_jin/vireo";
import {
  answer,
  PortalRefusal,
  type PortalRequest,
  portalService,
  type SignedViewer,
} from "@wren/core/portal";
import { PORTAL_FIELDS, serviceHandler } from "@wren/core/restate";
import type { Db } from "@wren/db";
import type * as restate from "@wren/runtime";
import { z } from "zod";
import { blindFeedback } from "./blind.js";
import { VARIANTS_CONSOLE_APPS, VARIANTS_CONSOLE_ROUTES } from "./console-routes.js";
import { variants } from "./index.js";
import { playableUrl, type Sign } from "./media-url.js";

type Req = PortalRequest & Record<string, unknown>;
const by = (req: PortalRequest) => (req.viewer as SignedViewer).email;
const num = (v: unknown, what: string) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new PortalRefusal(`which ${what}?`, 400);
  return n;
};
/** Vireo's no → a PortalRefusal; `answer` sends its status. */
const refuse = async <T>(fn: () => Promise<T>) => {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof VireoError) throw new PortalRefusal(err.message, err.status);
    throw err;
  }
};

/** The host's side of the board (vireo B4, upload): Canon's add queue, the media bucket. */
export interface BoardPorts {
  /** a kept pin's link or file as a Canon add; its id goes on the pin */
  keep?: (a: { what: string; note: string; by: string }) => Promise<{ id: number }>;
  /** the bucket uploads land in: a pin's file must be one of its objects */
  bucket?: string;
}

export function variantsConsoleApi(db: Db, sign: Sign | null = null, ports: BoardPorts = {}) {
  const v = variants(db);
  const url = playableUrl(sign);
  /** a pin with its file, poster and sample signed for the browser */
  const pinMedia = async (p: PinView | PinRow) => {
    const s = "sample" in p ? p.sample : undefined;
    return {
      ...p,
      fileUrl: await url(p.file),
      posterUrl: await url(p.poster),
      ...(s
        ? { sample: { ...s, mediaUrl: await url(s.media), posterUrl: await url(s.poster) } }
        : {}),
    };
  };
  /** an uploaded file must be one this host's bucket took: never a key from elsewhere */
  const ownFile = (f: unknown) => {
    if (f == null) return;
    if (!ports.bucket || !String(f).startsWith(`s3://${ports.bucket}/`))
      throw new PortalRefusal("that file isn't one uploaded here", 400);
  };
  const media = async <T extends Pick<SampleRow, "media" | "poster">>(s: T) => ({
    ...s,
    mediaUrl: await url(s.media),
    posterUrl: await url(s.poster),
  });
  return {
    queue: (req: Req) =>
      refuse(async () => {
        // his own calls and notes only (vireo D11)
        const open = await v.queue((req.subject as string | undefined) ?? undefined, by(req));
        return Promise.all(
          open.map(async (o) => ({
            batch: {
              id: o.batch.id,
              n: o.batch.n,
              title: o.batch.title,
              createdAt: o.batch.createdAt,
              note: o.batch.note,
            },
            subject: {
              id: o.subject.id,
              slug: o.subject.slug,
              name: o.subject.name,
              kind: o.subject.kind,
              brief: o.subject.brief,
            },
            // Blind: what William sees is the work, not where it came from.
            samples: await Promise.all(
              o.samples.map((s) =>
                media({
                  id: s.id,
                  // what the sample tries: shows beside its number while blind (vireo 0.15.1)
                  name: s.name,
                  body: s.body,
                  media: s.media,
                  poster: s.poster,
                  // footage spans: lets the page play cuts of one footage in step
                  source: s.source,
                  score: s.score,
                  verdict: s.verdict,
                  keptAt: s.keptAt,
                  notes: s.notes,
                }),
              ),
            ),
          })),
        );
      }),
    subjects: () => refuse(() => v.listSubjects()),
    subject: (req: Req) =>
      refuse(async () => {
        // blind: an open batch shows only his own calls and notes until it closes
        const f = blindFeedback(await v.feedback(num(req.id, "subject")), by(req));
        return {
          ...f,
          batches: await Promise.all(
            f.batches.map(async (b) => ({
              ...b,
              samples: await Promise.all(b.samples.map((x) => media(x))),
            })),
          ),
        };
      }),
    /**
     * A page of batches (vireo D11): filters, a sort, an offset. Open batches show only his own
     * marks. `subjects`: the page's folder, as subject ids.
     */
    batches: (req: Req) =>
      refuse(async () => {
        const kind = KINDS.includes(req.kind as Kind) ? (req.kind as Kind) : null;
        const sort = (BATCH_SORTS as readonly string[]).includes(String(req.sort))
          ? (req.sort as BatchSort)
          : null;
        const state = ["open", "closed", "waits"].includes(String(req.state))
          ? (req.state as "open" | "closed" | "waits")
          : null;
        const page = await v.batches(
          {
            ...(Array.isArray(req.subjects)
              ? { subjects: req.subjects.map((x) => num(x, "subject")) }
              : {}),
            ...(req.subject != null ? { subject: String(req.subject) } : {}),
            ...(kind ? { kind } : {}),
            ...(state ? { state } : {}),
            // "me": the login, so the page needs no email
            ...(req.who ? { who: req.who === "me" ? by(req) : String(req.who) } : {}),
            ...(sort ? { sort } : {}),
            ...(req.after != null ? { after: Number(req.after) || 0 } : {}),
            ...(req.limit != null ? { limit: Number(req.limit) || 30 } : {}),
          },
          by(req),
        );
        return {
          ...page,
          rows: await Promise.all(
            page.rows.map(async (r) => ({
              ...r,
              thumbs: await Promise.all(
                r.thumbs.map(async (t) => ({ ...t, posterUrl: await url(t.poster) })),
              ),
            })),
          ),
        };
      }),
    /** One batch whole by `<subject>:<n>` or id; open: blind, his own marks only. */
    batch: (req: Req) =>
      refuse(async () => {
        const ref = String(req.ref ?? "");
        if (!ref) throw new PortalRefusal("which batch?", 400);
        const b = await v.batch(ref, by(req));
        // an answer's other end plays beside this one: sign it too
        const end = <T extends Pick<SampleRow, "media" | "poster"> | null>(x: T) =>
          x ? media(x) : null;
        return {
          ...b,
          samples: await Promise.all(
            b.samples.map(async (x) => ({
              ...(await media(x)),
              notes: await Promise.all(
                x.notes.map(async (n) => ({
                  ...n,
                  answers: await Promise.all(
                    n.answers.map(async (a) => ({ ...a, child: await end(a.child) })),
                  ),
                })),
              ),
              answers: await Promise.all(
                x.answers.map(async (a) => ({ ...a, parent: await end(a.parent) })),
              ),
            })),
          ),
        };
      }),
    catalog: (req: Req) =>
      refuse(async () => {
        const kind = KINDS.includes(req.kind as Kind) ? (req.kind as Kind) : null;
        const rows = await v.catalog(kind ? { kind } : {});
        return Promise.all(rows.map(async (r) => ({ ...r, sample: await media(r.sample) })));
      }),
    judge: (req: Req) =>
      refuse(() => {
        // a 1-10 score, or a verdict (its tap score); vireo checks the range
        const call = req.score ?? req.verdict ?? null;
        if (typeof call === "string" && !(VERDICTS as readonly string[]).includes(call))
          throw new PortalRefusal(`1-10 or one of ${VERDICTS.join(", ")}`, 400);
        if (call != null && typeof call !== "string" && typeof call !== "number")
          throw new PortalRefusal("1-10 or a verdict", 400);
        return v.judge(
          num(req.sample, "sample"),
          call as number | (typeof VERDICTS)[number] | null,
          by(req),
        );
      }),
    note: (req: Req) =>
      refuse(() => {
        const tone = req.tone == null ? null : String(req.tone);
        if (tone && !(TONES as readonly string[]).includes(tone))
          throw new PortalRefusal("good or bad", 400);
        return v.addNote(
          num(req.sample, "sample"),
          {
            anchor: (req.anchor as Anchor | undefined) ?? null,
            tone: tone as "good" | "bad" | null,
            text: (req.text as string) ?? null,
          },
          by(req),
        );
      }),
    unnote: (req: Req) => refuse(() => v.dropNote(num(req.id, "note"), by(req))),
    close: (req: Req) =>
      refuse(() => v.closeBatch(num(req.batch, "batch"), (req.note as string) ?? null, by(req))),
    keep: (req: Req) => refuse(() => v.keep(num(req.sample, "sample"), req.on !== false, by(req))),
    // a subject's shown name (slug stays), a batch's title or a sample's name; one of the three
    rename: (req: Req) =>
      refuse<unknown>(() => {
        if ([req.subject, req.batch, req.sample].filter((x) => x != null).length !== 1)
          throw new PortalRefusal("a subject, a batch or a sample", 400);
        if (req.subject != null)
          return v.renameSubject(num(req.subject, "subject"), String(req.name ?? ""), by(req));
        if (req.batch != null)
          // no name: the list's Rename box left unchanged (inputOf drops it); never a clear
          return req.name === undefined
            ? Promise.resolve({ id: num(req.batch, "batch") })
            : v.renameBatch(num(req.batch, "batch"), String(req.name ?? ""), by(req));
        return v
          .editSamples(
            [{ id: num(req.sample, "sample"), name: (req.name as string | null) ?? null }],
            by(req),
          )
          .then(([row]) => ({ id: row?.id, name: row?.name ?? null }));
      }),
    guide: (req: Req) =>
      refuse(() =>
        v.addGuide({
          text: String(req.text ?? ""),
          subject: req.subject == null ? null : num(req.subject, "subject"),
          kind: KINDS.includes(req.kind as Kind) ? (req.kind as Kind) : null,
          by: by(req),
        }),
      ),
    setGuide: (req: Req) =>
      refuse(() => {
        const state = String(req.state);
        if (!(GUIDE_STATES as readonly string[]).includes(state))
          throw new PortalRefusal(`one of ${GUIDE_STATES.join(", ")}`, 400);
        return v.setGuide(num(req.id, "guide"), state as (typeof GUIDE_STATES)[number], by(req));
      }),
    /** His hand on the tree (vireo D10): pin, prune, cross, width. */
    steer: (req: Req) =>
      refuse(() => {
        const why = (req.why as string | null | undefined) ?? null;
        switch (req.kind) {
          case "pin":
          case "prune":
            return v.steer({ kind: req.kind, sample: num(req.sample, "sample"), why }, by(req));
          case "cross":
            return v.steer(
              {
                kind: "cross",
                sample: num(req.sample, "sample"),
                other: num(req.other, "sample"),
                why,
              },
              by(req),
            );
          case "width": {
            const width = String(req.width);
            if (!(WIDTHS as readonly string[]).includes(width))
              throw new PortalRefusal(`one of ${WIDTHS.join(", ")}`, 400);
            return v.steer(
              { kind: "width", subject: num(req.subject, "subject"), width: width as Width, why },
              by(req),
            );
          }
          default:
            throw new PortalRefusal("pin, prune, cross or width", 400);
        }
      }),
    unsteer: (req: Req) => refuse(() => v.unsteer(num(req.id, "steer"), by(req))),
    /** A subject's board (vireo B1): every pin at its board position, media signed. */
    board: (req: Req) =>
      refuse(async () => {
        const b = await v.board(num(req.subject, "subject"));
        return { ...b, pins: await Promise.all(b.pins.map(pinMedia)) };
      }),
    pin: (req: Req) =>
      refuse(async () => {
        const list = (req.pins as NewPin[]) ?? [];
        for (const p of list) ownFile(p.file);
        const rows = await v.pin(num(req.subject, "subject"), list, by(req));
        return Promise.all(rows.map(pinMedia));
      }),
    pinMove: (req: Req) => refuse(() => v.movePins((req.moves as PinMove[]) ?? [], by(req))),
    pinEdit: (req: Req) =>
      refuse(async () =>
        pinMedia(
          await v.editPin(
            {
              id: num(req.id, "pin"),
              ...(req.title !== undefined ? { title: req.title as string | null } : {}),
              ...(req.body !== undefined ? { body: req.body as string | null } : {}),
              ...(req.url !== undefined ? { url: req.url as string | null } : {}),
            },
            by(req),
          ),
        ),
      ),
    unpin: (req: Req) =>
      refuse(() =>
        v.unpin(
          ((req.ids as unknown[]) ?? []).map((x) => num(x, "pin")),
          by(req),
        ),
      ),
    /** A person keeps a pin (vireo B4): first keep enqueues the Canon add; un-keep leaves Canon. */
    pinKeep: (req: Req) =>
      refuse(async () => {
        const on = req.on !== false;
        let row = await v.keepPin(num(req.id, "pin"), on, by(req));
        const what = row.url ?? row.file;
        if (on && !row.canon && what && ports.keep) {
          const { subject } = await v.board(row.subjectId);
          const words = [row.title, row.body, row.why].filter(Boolean).join("\n\n");
          const add = await ports.keep({
            what,
            note: `Kept from the Vireo board of ${subject.name}.${words ? `\n\n${words}` : ""}`,
            by: by(req),
          });
          row = await v.setPinCanon(row.id, `add:${add.id}`, by(req));
        }
        return pinMedia(row);
      }),
  };
}

const ID = z.union([z.string(), z.number()]);
const ANCHOR = z.union([
  z.object({
    type: z.literal("quote"),
    exact: z.string().max(2000),
    prefix: z.string().max(200).optional(),
    suffix: z.string().max(200).optional(),
  }),
  z.object({ type: z.literal("box"), x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  z.object({
    type: z.literal("point"),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    t: z.number().min(0).optional(),
  }),
  z.object({
    type: z.literal("time"),
    start: z.number().min(0),
    end: z.number().min(0).optional(),
    box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional(),
  }),
]);
const INPUTS = {
  queue: { subject: ID.nullish() },
  subjects: {},
  subject: { id: ID },
  batches: {
    subjects: z.array(ID).max(500).nullish().describe("only these subjects (a folder's)"),
    subject: ID.nullish(),
    kind: z.string().nullish(),
    state: z.string().nullish().describe("open, closed or waits"),
    who: z.string().max(320).nullish().describe('batches this person called in; "me" = the login'),
    sort: z.string().nullish().describe(BATCH_SORTS.join(", ")),
    after: z.number().int().min(0).nullish(),
    limit: z.number().int().min(1).max(100).nullish(),
  },
  batch: { ref: ID.describe("<subject>:<n> or id") },
  catalog: { kind: z.string().nullish() },
  judge: {
    sample: ID,
    score: z.number().int().min(1).max(10).nullish().describe("1-10; wins over verdict"),
    verdict: z
      .string()
      .nullish()
      .describe(`${VERDICTS.join(", ")}; null clears`),
  },
  note: {
    sample: ID,
    anchor: ANCHOR.nullish(),
    tone: z.string().nullish(),
    text: z.string().max(4000).nullish(),
  },
  unnote: { id: ID },
  close: {
    batch: ID,
    note: z.string().max(8000).nullish().describe("Guide note for the next batch"),
  },
  keep: { sample: ID, on: z.boolean().nullish() },
  rename: {
    subject: ID.nullish(),
    batch: ID.nullish(),
    sample: ID.nullish(),
    name: z
      .string()
      .max(120)
      .nullish()
      .describe("A batch's title, or a name; blank clears a sample's name"),
  },
  guide: { text: z.string().max(2000), subject: ID.nullish(), kind: z.string().nullish() },
  setGuide: { id: ID, state: z.string() },
  steer: {
    kind: z.enum(["pin", "prune", "cross", "width"]),
    sample: ID.nullish().describe("pin, prune, cross: the sample"),
    other: ID.nullish().describe("cross: the second sample"),
    subject: ID.nullish().describe("width: the subject"),
    width: z.string().nullish().describe("narrow, normal or wide"),
    why: z.string().max(2000).nullish(),
  },
  unsteer: { id: ID },
  board: { subject: ID },
  pin: {
    subject: ID,
    pins: z
      .array(
        z.object({
          kind: z.enum(PIN_KINDS).nullish(),
          url: z.string().max(2048).nullish(),
          file: z.string().max(512).nullish().describe("s3:// from canon/upload"),
          poster: z.string().max(2048).nullish(),
          title: z.string().max(300).nullish(),
          body: z.string().max(8000).nullish(),
          sampleId: z.number().int().nullish(),
          frameId: z.number().int().nullish(),
          // a run's References tab names its run and page; Canon's gallery, its record (board B6)
          from: z
            .union([
              z.object({ weaver: z.object({ run: z.string(), page: z.string() }) }),
              z.object({ canon: z.string().max(200) }),
            ])
            .nullish(),
          x: z.number().nullish(),
          y: z.number().nullish(),
          w: z.number().positive().nullish(),
          h: z.number().positive().nullish(),
        }),
      )
      .min(1)
      .max(200),
  },
  pinMove: {
    moves: z
      .array(
        z.object({
          id: z.number().int(),
          x: z.number().optional(),
          y: z.number().optional(),
          w: z.number().positive().nullable().optional(),
          h: z.number().positive().nullable().optional(),
          z: z.number().int().optional(),
          frameId: z.number().int().nullable().optional(),
        }),
      )
      .max(500),
  },
  pinEdit: {
    id: ID,
    title: z.string().max(300).nullish(),
    body: z.string().max(8000).nullish(),
    url: z.string().max(2048).nullish(),
  },
  unpin: { ids: z.array(ID).min(1).max(500) },
  pinKeep: { id: ID, on: z.boolean().nullish() },
} as const;

export function makeVariantsConsole(db: Db, sign: Sign | null, ports: BoardPorts = {}) {
  const api = variantsConsoleApi(db, sign, ports);
  const h = (k: keyof typeof INPUTS) =>
    serviceHandler(
      { input: z.looseObject({ ...PORTAL_FIELDS, ...INPUTS[k] }) },
      (_: restate.Context, req: Req): Promise<unknown> =>
        answer(() => (api[k] as (r: Req) => Promise<unknown>)(req)),
    );
  const handlers = {
    queue: h("queue"),
    subjects: h("subjects"),
    subject: h("subject"),
    batches: h("batches"),
    batch: h("batch"),
    catalog: h("catalog"),
    judge: h("judge"),
    note: h("note"),
    unnote: h("unnote"),
    close: h("close"),
    keep: h("keep"),
    rename: h("rename"),
    guide: h("guide"),
    setGuide: h("setGuide"),
    steer: h("steer"),
    unsteer: h("unsteer"),
    board: h("board"),
    pin: h("pin"),
    pinMove: h("pinMove"),
    pinEdit: h("pinEdit"),
    unpin: h("unpin"),
    pinKeep: h("pinKeep"),
  };
  return portalService({
    name: "VariantsConsole",
    main: db,
    routes: VARIANTS_CONSOLE_ROUTES,
    apps: VARIANTS_CONSOLE_APPS,
    unnamed: "wren",
    handlers,
  });
}
