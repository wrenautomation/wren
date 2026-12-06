/**
 * Explorer: one route through a product's tree, as Columns (the default), a folding List or a
 * Gallery, beside the adapter's preview (designs/2026-11-12-explorer.md, "The part"). It knows no
 * server: `read` brings the answers; `hrefFor` and `onRoute` move. Rows are links.
 */
import {
  type Column,
  type Item,
  isFolder,
  type Page,
  type PathErrorCode,
  type Shown,
  segments,
  type Whole,
} from "@wren/core/paths";
import { cn } from "cn";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Seg, type TagTone } from "./controls.js";
import { useCopy } from "./copy.js";
import { useLoad } from "./data/query.js";
import { MapPane, type MapRead } from "./explorer-map.js";
import { FindResults, Narrow, WideColumns, WideGallery, WideList } from "./explorer-panes.js";
import {
  type Ctx,
  follow,
  type Look,
  type Looks,
  PathFailed,
  postered,
  within,
} from "./explorer-rows.js";
import { LoadFailed } from "./feedback.js";
import { Icon, type IconName } from "./icons.js";

export type ExplorerView = "columns" | "list" | "gallery" | "map";
export const EXPLORER_VIEWS: readonly ExplorerView[] = ["columns", "list", "gallery", "map"];

/** The answers Explorer reads: PathsConsole's routes, or an adapter in the browser. */
export interface ExplorerRead extends Partial<MapRead> {
  columns(route: string): Promise<Shown>;
  children(path: string, after?: string): Promise<Page>;
  find(q: string, under: string): Promise<Item[]>;
}

export interface ExplorerProps {
  /** where it stands: `canon/topics/ui-design` */
  route: string;
  view: ExplorerView;
  /** the root's name in the breadcrumb: "Canon" */
  name: string;
  /** a route's address, in this view or another */
  hrefFor: (route: string, view?: ExplorerView) => string;
  /** go there: a plain click on a row, a key, Back, a find pick, the view switch */
  onRoute: (route: string, view?: ExplorerView) => void;
  read: ExplorerRead;
  /** the app's cache scope: a route seen before shows at once */
  scope?: object | undefined;
  /** the adapter's body for an item; the default shows its text */
  preview?: ((w: Whole, route: string) => ReactNode) | undefined;
  /** beside a folder's rows (Canon's root: its overview); none leaves the rows alone */
  folderPage?: ((c: Column) => ReactNode) | undefined;
  /** the adapter's picture for a Gallery tile; the default is the poster, else the kind's icon */
  tile?: ((i: Item) => ReactNode) | undefined;
  /** how a row's `mark` reads: a line's backing, `retired` */
  marks?: Readonly<Record<string, { label: string; tone?: TagTone }>> | undefined;
  /** the way out of each path error, in the product's words */
  errorText?: Partial<Record<PathErrorCode, ReactNode>> | undefined;
  /** what fills an empty folder and the way there (ui-design SV-8); none: it says only that it is empty */
  emptyText?: ((c: Column) => ReactNode) | undefined;
  /** the folder fills on its own (a sync): its empty state waits, no action to give */
  emptyWaits?: ((c: Column) => boolean) | undefined;
  /**
   * The host page's crumb names the root already: the part's root crumb is this glyph, and at the
   * root it draws no crumbs at all.
   */
  crumbIcon?: IconName | undefined;
  /** A folder that searches its own way (full text): Find writes there, not the tree's find. */
  findAt?: ((route: string) => HostFind | undefined) | undefined;
  /** The host page fills the window (the shell's `fill`): the frame takes the height left. */
  fill?: boolean | undefined;
  /** "crumbs": the host page's bar finds and switches views, so the part draws only the crumbs and Copy link */
  bar?: "full" | "crumbs" | undefined;
  className?: string | undefined;
}

/** Find, kept by the host: the text it holds, the word in the box, the ask (debounced here). */
export interface HostFind {
  text: string;
  placeholder: string;
  ask: (q: string) => void;
}

// the part goes one pane under this width (its own, not the window's)
const WIDE = 720;

/** Whether the part is at least `min` wide; measured before paint. */
function useWide(ref: RefObject<HTMLElement | null>, min: number) {
  const [wide, setWide] = useState(() =>
    typeof window === "undefined" ? true : window.innerWidth >= min,
  );
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const at = () => setWide(el.getBoundingClientRect().width >= min);
    at();
    const ro = new ResizeObserver(at);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min]);
  return wide;
}

/** The frame's own height, for the map's canvas; local px, right under the page's zoom too. */
function useFrameHeight(ref: RefObject<HTMLElement | null>, on: boolean) {
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const ro = new ResizeObserver(([e]) => e && setH(Math.round(e.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, on]);
  return h;
}

/** A host that does not fill: the frame from its top to the window's foot. */
function useWindowFit(ref: RefObject<HTMLElement | null>, on: boolean) {
  const [h, setH] = useState<number | null>(null);
  const at = useCallback(() => {
    const el = ref.current;
    if (el) setH(Math.max(420, window.innerHeight - el.getBoundingClientRect().top - 16));
  }, [ref]);
  // each render: what sits above the frame moves its top
  useLayoutEffect(() => {
    if (on) at();
  });
  useEffect(() => {
    if (!on) return;
    window.addEventListener("resize", at);
    return () => window.removeEventListener("resize", at);
  }, [on, at]);
  return h;
}

/** Pages read past a column's first, by the column's route. */
type More = Record<string, { items: Item[]; next: string | null; busy: boolean; failed: boolean }>;
function useMore(read: ExplorerRead) {
  const [more, setMore] = useState<More>({});
  const rowsOf = (route: string, first: readonly Item[], next?: string) => {
    const m = more[route];
    return {
      items: m ? [...first, ...m.items] : [...first],
      next: m ? m.next : (next ?? null),
      busy: !!m?.busy,
      failed: !!m?.failed,
    };
  };
  const load = (route: string, after: string) => {
    setMore((s) => ({
      ...s,
      [route]: { items: s[route]?.items ?? [], next: after, busy: true, failed: false },
    }));
    read.children(route, after).then(
      (p) =>
        setMore((s) => ({
          ...s,
          [route]: {
            items: [...(s[route]?.items ?? []), ...p.items],
            next: p.next ?? null,
            busy: false,
            failed: false,
          },
        })),
      () =>
        setMore((s) => ({
          ...s,
          [route]: { items: s[route]?.items ?? [], next: after, busy: false, failed: true },
        })),
    );
  };
  return { rowsOf, load };
}
export type Pager = ReturnType<typeof useMore>;

// a viewer's choices only: tiles is a poster column's default
const LOOK_KEY = "wren:explorer:look";
const LOOKS_KEPT = 200;
const readLooks = (): Record<string, Look> => {
  try {
    return JSON.parse(localStorage.getItem(LOOK_KEY) ?? "{}") as Record<string, Look>;
  } catch {
    return {};
  }
};

/** Each column's look, kept per column route on the device (as List folds). */
function useLooks(): Looks {
  const [looks, setLooks] = useState(readLooks);
  return {
    of: (c) => (postered(c) ? (looks[c.route] ?? "tiles") : "rows"),
    set: (route, look) => {
      // newest last: the oldest choices go past the cap
      const { [route]: _, ...rest } = looks;
      const next = Object.fromEntries(
        Object.entries({ ...rest, [route]: look }).slice(-LOOKS_KEPT),
      );
      setLooks(next);
      try {
        localStorage.setItem(LOOK_KEY, JSON.stringify(next));
      } catch {
        // private window: the look lasts the page
      }
    },
  };
}

export function Explorer(p: ExplorerProps) {
  const { view, read, scope, hrefFor, onRoute } = p;
  const box = useRef<HTMLDivElement>(null);
  const wide = useWide(box, WIDE);
  const got = useLoad<Shown>(`paths:columns:${p.route}`, () => read.columns(p.route), scope);
  const pager = useMore(read);
  const look = useLooks();
  const shown = got.data;
  // the answer is this route's; else another's, held while this one reads (Moving)
  const settled = shown !== null && !got.placeholder;
  const cols = useMemo(() => {
    const all = !shown
      ? []
      : settled
        ? shown.columns
        : shown.columns.filter((c) => within(c.route, p.route));
    // core names the root by its path; the host's name labels its column, as in the crumbs
    return all.map((c, i) => (i === 0 ? { ...c, item: { ...c.item, name: p.name } } : c));
  }, [shown, settled, p.route, p.name]);
  // a moved path walks on from its new home: show that route, not the old name
  const walked = settled && !shown.error ? shown.columns.at(-1)?.route : undefined;
  const route = walked ?? p.route;
  const error = settled ? shown?.error : undefined;
  const whole = shown?.whole;
  const last = cols.at(-1);
  const aside =
    settled && !error && !whole && last && isFolder(last.item) ? p.folderPage?.(last) : undefined;
  const go = (r: string) => onRoute(r, view);
  const ctx: Ctx = { p, pager, go, look };

  // the side a narrow pane slides in from: deeper comes from the right
  const depth = segments(route).length;
  const was = useRef(depth);
  const deeper = depth >= was.current;
  useEffect(() => {
    was.current = depth;
  }, [depth]);

  // Find: 250 ms after the last key, under the route; a new route ends it. A host's Find (a folder
  // that searches its own way) gets the text instead, and its address fills the box.
  const host = p.findAt?.(p.route);
  const hostText = host?.text;
  const ask = useRef(host?.ask);
  ask.current = host?.ask;
  const [text, setText] = useState(hostText ?? "");
  const [asked, setAsked] = useState<{ q: string; under: string } | null>(null);
  useEffect(() => {
    const q = text.trim();
    if (hostText !== undefined) {
      if (q === hostText) return;
      const t = setTimeout(() => ask.current?.(q), 250);
      return () => clearTimeout(t);
    }
    if (!q) {
      setAsked(null);
      return;
    }
    const t = setTimeout(() => setAsked((a) => (a?.q === q ? a : { q, under: route })), 250);
    return () => clearTimeout(t);
  }, [text, route, hostText]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new route, or the host's address, sets the box
  useEffect(() => {
    setText((t) => (hostText !== undefined && t.trim() === hostText ? t : (hostText ?? "")));
    setAsked(null);
  }, [p.route, hostText]);
  const found = useLoad<Item[]>(
    asked ? `paths:find:${asked.under}:${asked.q}` : null,
    () => (asked ? read.find(asked.q, asked.under) : Promise.resolve([])),
    scope,
  );

  // a step that failed has no column: its row above still names it
  const names = new Map(cols.flatMap((c) => c.items.map((i) => [i.path, i.name] as const)));
  for (const c of cols) names.set(c.route, c.item.name);
  const segs = segments(route);
  const crumbs = segs.map((s, i) => {
    const r = segs.slice(0, i + 1).join("/");
    return { route: r, name: i === 0 ? p.name : (names.get(r) ?? s) };
  });
  const here = crumbs.at(-1)?.name ?? p.name;
  // the host's crumb names the root: here the root is a glyph, and alone it is no crumb
  const shownCrumbs = p.crumbIcon && crumbs.length < 2 ? [] : crumbs;
  const home = settled && last ? last.home : route;

  const frameBox = useRef<HTMLDivElement>(null);
  const fills = wide && !!p.fill;
  const frame = useFrameHeight(frameBox, wide);
  const fit = useWindowFit(frameBox, wide && !p.fill);
  // the Map needs both reads; a read without them has no Map
  const mapRead: MapRead | null =
    read.map && read.line ? { map: read.map.bind(read), line: read.line.bind(read) } : null;
  const body = asked ? (
    <FindResults
      ctx={ctx}
      q={asked.q}
      underName={asked.under === route ? here : p.name}
      atRoot={asked.under === segs[0]}
      load={found}
      onAll={() => setAsked({ q: asked.q, under: segs[0] ?? route })}
      onPick={() => {
        setText("");
        setAsked(null);
      }}
    />
  ) : got.error && !settled ? (
    // the frame's body, not a card in it: the retry sits under its message
    <div className="min-w-0 flex-1 p-4">
      <LoadFailed error={got.error} onRetry={got.retry} className="mb-0" />
    </div>
  ) : error && !cols.length ? (
    // the root failed: no column to stand in, so the frame's body
    <div className="min-w-0 flex-1 p-1">
      <PathFailed ctx={ctx} error={error} onRetry={got.retry} />
    </div>
  ) : view === "map" && mapRead ? (
    <MapPane
      ctx={ctx}
      read={mapRead}
      route={route}
      home={home}
      cols={cols}
      whole={settled ? whole : undefined}
      aside={aside}
      dim={!settled}
      error={error}
      onRetry={got.retry}
      wide={wide}
      height={frame}
    />
  ) : !wide ? (
    <Narrow
      ctx={ctx}
      cols={cols}
      whole={settled ? whole : undefined}
      aside={aside}
      error={error}
      waiting={!settled}
      deeper={deeper}
      route={route}
      onRetry={got.retry}
    />
  ) : view === "list" ? (
    <WideList
      ctx={ctx}
      cols={cols}
      whole={whole}
      aside={aside}
      dim={!settled}
      error={error}
      waiting={!settled}
      route={route}
      onRetry={got.retry}
    />
  ) : view === "gallery" ? (
    <WideGallery
      ctx={ctx}
      cols={cols}
      whole={whole}
      aside={aside}
      dim={!settled}
      error={error}
      waiting={!settled}
      route={route}
      onRetry={got.retry}
    />
  ) : (
    <WideColumns
      ctx={ctx}
      cols={cols}
      whole={whole}
      aside={aside}
      dim={!settled}
      error={error}
      waiting={!settled}
      first={!shown}
      route={route}
      onRetry={got.retry}
    />
  );

  return (
    // a filling host hands its height down; min-h-0, or the frame's whole content sets the floor
    <div
      ref={box}
      className={cn("flex min-w-0 flex-col gap-3", fills && "min-h-0 flex-1", p.className)}
    >
      {/* narrow under a host's bar: Back and the pane's title carry it; a lone link row is noise */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-2",
          !wide && p.bar === "crumbs" && "hidden",
        )}
      >
        {/* narrow: no crumb; the pane's Back row names the parent, its title where it stands */}
        {wide ? <Crumbs crumbs={shownCrumbs} ctx={ctx} icon={p.crumbIcon} /> : null}
        <div
          className={cn(
            "flex min-w-0 items-center gap-2",
            wide ? "flex-none" : "flex-1 basis-full",
          )}
        >
          {p.bar === "crumbs" ? null : (
            <>
              <FindBox
                text={text}
                onText={setText}
                where={here}
                wide={wide}
                placeholder={host?.placeholder}
              />
              <Seg
                dense
                label="View"
                value={view}
                onChange={(v) => onRoute(route, v)}
                items={[
                  {
                    value: "columns",
                    label: <ViewLabel icon="columns" text="Columns" short={!wide} />,
                  },
                  { value: "list", label: <ViewLabel icon="list" text="List" short={!wide} /> },
                  {
                    value: "gallery",
                    label: <ViewLabel icon="apps" text="Gallery" short={!wide} />,
                  },
                  ...(mapRead
                    ? [
                        {
                          value: "map" as const,
                          label: <ViewLabel icon="workflow" text="Map" short={!wide} />,
                        },
                      ]
                    : []),
                ]}
              />
            </>
          )}
          <CopyLink href={hrefFor(home)} />
        </div>
      </div>
      <div
        ref={frameBox}
        // wide: one frame to the window's foot; each pane scrolls inside it
        style={wide && !fills && fit ? { height: fit } : undefined}
        className={cn(
          "min-w-0",
          wide && "flex overflow-hidden",
          // a filling host: the page's card is the frame; bleed to its sides and foot, one hairline on top
          fills
            ? "-mx-(--page-x) -mb-(--page-b) min-h-[420px] flex-1 border-t border-(--ui-hair)"
            : wide && "rounded-(--ui-radius-panel) border border-(--ui-hair)",
        )}
      >
        <div
          key={`${view}:${asked ? "find" : "body"}`}
          className="flex min-h-0 min-w-0 flex-1 transition-opacity duration-(--ui-motion-enter) ease-out starting:opacity-0"
        >
          {body}
        </div>
      </div>
    </div>
  );
}

function ViewLabel({ icon, text, short }: { icon: IconName; text: string; short: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon name={icon} size={14} />
      <span className={short ? "sr-only" : undefined}>{text}</span>
    </span>
  );
}

function Crumbs({
  crumbs,
  ctx,
  icon,
}: {
  crumbs: { route: string; name: string }[];
  ctx: Ctx;
  icon?: IconName | undefined;
}) {
  return (
    <nav aria-label="Path" className="min-w-0 flex-[1_1_24rem]">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-1 gap-y-0.5 p-0 text-[13.5px]/[1.4]">
        {crumbs.map((c, i) => {
          const end = i === crumbs.length - 1;
          return (
            // the separator trails its crumb: a wrapped line never opens on one
            <li key={c.route} className="flex min-w-0 items-center gap-1">
              {end ? (
                <span aria-current="page" className="font-semibold text-(--ui-ink) wrap-anywhere">
                  {c.name}
                </span>
              ) : (
                <a
                  href={ctx.p.hrefFor(c.route, ctx.p.view)}
                  onClick={follow(() => ctx.go(c.route))}
                  aria-label={icon && i === 0 ? c.name : undefined}
                  className={cn(
                    "text-(--ui-ink-2) no-underline wrap-anywhere hover:text-(--ui-ink) hover:underline",
                    icon &&
                      i === 0 &&
                      "grid size-6 place-items-center rounded-[6px] hover:bg-(--ui-fill)",
                  )}
                >
                  {icon && i === 0 ? <Icon name={icon} size={15} /> : c.name}
                </a>
              )}
              {end ? null : <Icon name="right" size={12} className="flex-none text-(--ui-ink-3)" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function FindBox({
  text,
  onText,
  where,
  wide,
  placeholder,
}: {
  text: string;
  onText: (t: string) => void;
  where: string;
  wide: boolean;
  /** a host's Find says what it searches */
  placeholder?: string | undefined;
}) {
  return (
    <label
      className={cn(
        "flex h-8 min-w-0 cursor-text items-center gap-1.5 rounded-[8px] bg-(--ui-fill) pr-1 pl-2.5 text-(--ui-ink-2) focus-within:outline-2 focus-within:outline-(--ui-focus)",
        wide ? "w-56 flex-none" : "flex-1",
      )}
    >
      <Icon name="search" size={15} className="flex-none" />
      <input
        // edit-ok: search box
        type="search"
        value={text}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && text) {
            e.preventDefault();
            onText("");
          }
        }}
        // a placeholder can't wrap: a long name or a phone gets the short one
        placeholder={placeholder ?? (wide && where.length <= 20 ? `Find in ${where}` : "Find here")}
        aria-label={placeholder ?? `Find in ${where}`}
        className="h-6 min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-(--ui-ink) outline-none placeholder:text-(--ui-ink-3) [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          aria-label="Clear find"
          onClick={() => onText("")}
          className="grid size-6 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent text-(--ui-ink-3) hover:text-(--ui-ink)"
        >
          <Icon name="close" size={14} />
        </button>
      ) : null}
    </label>
  );
}

function CopyLink({ href }: { href: string }) {
  const { copied, copy } = useCopy();
  return (
    <button
      type="button"
      aria-label={copied ? "Link copied" : "Copy link"}
      onClick={() => copy(new URL(href, location.href).href)}
      className="relative grid size-8 flex-none cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent text-(--ui-ink-2) transition-[background-color,color] duration-(--ui-motion-state) hover:bg-(--ui-fill) hover:text-(--ui-ink) focus-visible:outline-2 focus-visible:outline-(--ui-focus)"
    >
      <Icon
        name="link"
        size={15}
        className={cn(
          "col-start-1 row-start-1 transition-opacity duration-(--ui-motion-state)",
          copied && "opacity-0",
        )}
      />
      <Icon
        name="check"
        size={15}
        className={cn(
          "col-start-1 row-start-1 text-(--ui-good) transition-opacity duration-(--ui-motion-state)",
          !copied && "opacity-0",
        )}
      />
    </button>
  );
}
