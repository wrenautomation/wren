/**
 * The shell on a phone, under 900px, walked as the big apps are walked. The bottom bar's ends never
 * move: Home first, Apps last. The four tabs between are the section's: the daily picks at home,
 * the app's own pages inside one; its other pages open from Apps. Each
 * tab keeps its stack, so a tap on another tab and back lands where he was, scrolled where he
 * was. The bar at the top is iOS's: back, named for where it goes, the page's title once its own
 * heading scrolls under, and the app's buttons.
 */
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
import { PinButton } from "./customize.js";
import { num } from "./format.js";
import { Icon, type IconName } from "./icons.js";
import { BottomSheet, EDGE, PullToRefresh, Segmented, useSheet } from "./phone.js";
import {
  BAR_SIZE,
  type BarTab,
  backOf,
  barOf,
  HOME,
  HOME_TAB,
  headed,
  pathOfUrl,
  runs,
  type Step,
  stepTo,
  type TabPage,
  tabOfPage,
  tapOf,
} from "./phone-nav.js";
import { useGoing } from "./seg.js";
import type { DockItem, NavArea, NavHome, OpenApp, RailPins } from "./shell.js";
import { PanelButton, type PanelDoor } from "./side-panel.js";

export const PHONE = "(max-width: 900px)";

/** Under 900px: the phone's walk is on. */
export function usePhone(): boolean {
  const [on, setOn] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.(PHONE).matches,
  );
  useEffect(() => {
    const m = window.matchMedia?.(PHONE);
    if (!m) return;
    const set = () => setOn(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);
  return on;
}

/** Opened from Home Screen: no Safari around it, so its back swipe is ours to give. */
const standalone = () =>
  typeof window !== "undefined" &&
  ((navigator as { standalone?: boolean }).standalone === true ||
    !!window.matchMedia?.("(display-mode: standalone)").matches);

// --- Stacks ---------------------------------------------------------------------------------

/** How the next page was reached: a tab, the app switcher, back, or a link on the page. */
type Move = "tab" | "apps" | "back" | "push";
let NEXT: Move | null = null;
/** The next page was reached this way. */
export const moving = (how: Move) => {
  NEXT = how;
};

interface Stack {
  steps: Step[];
  /** Where it was opened from, another tab or app: the back button at its first page. */
  from?: Step | undefined;
}
interface Walk {
  stacks: Record<string, Stack>;
  /** Each app's last tab. */
  last: Record<string, string>;
}
const WALK = "wren:phone-walk";
const readWalk = (): Walk => {
  try {
    const w = JSON.parse(sessionStorage.getItem(WALK) ?? "") as Walk;
    if (w && typeof w === "object" && w.stacks && w.last) return w;
  } catch {}
  return { stacks: {}, last: {} };
};
const keepWalk = (w: Walk) => {
  try {
    sessionStorage.setItem(WALK, JSON.stringify(w));
  } catch {}
};
/** Where each page was scrolled to, so back and a tab switch land there. */
const SCROLLS = new Map<string, number>();

/** This screen's bottom tabs, the one it sits under, and its stack. */
export function usePhoneWalk({
  app,
  dock,
  home,
  at,
}: {
  app: OpenApp | null;
  dock: DockItem[] | undefined;
  home: NavHome | undefined;
  at: string;
}) {
  const walk = useRef<Walk>({ stacks: {}, last: {} });
  const [, bump] = useState(0);
  // Read once, as the tab opens.
  useLayoutEffect(() => {
    walk.current = readWalk();
    bump((n) => n + 1);
  }, []);

  const appId = app ? (app.id ?? app.name) : HOME;
  const bar = useMemo((): { tabs: BarTab[]; more: TabPage[] } => {
    const items = dock ?? (home ? [{ ...home, id: HOME, icon: "home" as IconName }] : []);
    const homeTab = items.find((d) => d.id === HOME);
    // No badge on Home: what waits there is counted again on the tabs and apps it waits in.
    const first = homeTab ? [{ ...homeTab, count: undefined, holds: [HOME] }] : [];
    if (!app)
      return {
        tabs: [
          ...first,
          ...items.filter((d) => d.id !== HOME).map((d) => ({ ...d, holds: d.holds ?? [d.id] })),
        ].slice(0, BAR_SIZE + 1),
        more: [],
      };
    const picks = app.dock?.map((d) => ({ ...d, holds: d.holds ?? [] }));
    const own = barOf(app.tabs, picks);
    const homeIn = first.map((t) => ({ ...t, id: HOME_TAB, holds: [] }));
    return { tabs: [...homeIn, ...own.tabs], more: own.more };
  }, [app, dock, home]);

  // A page left for Apps lights no tab; one no tab holds (a record) stays under the tab it came from.
  const current = app
    ? bar.more.some((p) => p.id === app.current)
      ? undefined
      : tabOfPage(bar.tabs, app.current, walk.current.last[appId])
    : (dock?.find((d) => d.on)?.id ?? HOME);
  const key = `${appId}:${current ?? ""}`;

  // Each move puts the page in its tab's stack.
  const was = useRef<{ key: string; step: Step } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` names the app and the tab.
  useLayoutEffect(() => {
    const how = NEXT ?? "push";
    NEXT = null;
    const w = walk.current;
    const stack = w.stacks[key];
    const prev = was.current;
    const inStack = !!stack?.steps.some((s) => pathOfUrl(s.url) === pathOfUrl(at));
    // A page walked before, a tab coming back, or a step inside the tab: on its stack. A link from
    // another tab or app opens a fresh one that comes back to it; the switcher starts fresh.
    const next: Stack =
      stack && (inStack || how === "tab" || how === "back" || prev?.key === key)
        ? { ...stack, steps: stepTo(stack.steps, at) }
        : {
            steps: [{ url: at, title: "" }],
            from: how === "push" && prev && prev.key !== key ? prev.step : undefined,
          };
    w.stacks[key] = next;
    if (app && current) w.last[appId] = current;
    keepWalk(w);
    was.current = { key, step: next.steps.at(-1) ?? { url: at, title: "" } };
    bump((n) => n + 1);
  }, [key, at]);

  const stack = walk.current.stacks[key];
  const back = stack ? backOf(stack.steps, stack.from) : undefined;
  return {
    tabs: bar.tabs,
    more: bar.more,
    current,
    back,
    /** The title on screen, kept for the back button that comes back here. */
    title: useCallback(
      (title: string) => {
        const top = walk.current.stacks[key]?.steps.at(-1);
        if (top && top.title !== title) {
          top.title = title;
          if (was.current) was.current.step = top;
          keepWalk(walk.current);
        }
      },
      [key],
    ),
    /** Where a tab tap goes. Home, from inside an app, is Home's own stack. */
    tap: (tab: BarTab) =>
      tab.id === HOME_TAB
        ? tapOf(false, walk.current.stacks[`${HOME}:${HOME}`]?.steps, tab.href, at)
        : tapOf(tab.id === current, walk.current.stacks[`${appId}:${tab.id}`]?.steps, tab.href, at),
    /** An app as he left it. */
    resume: (id: string, href: string) => {
      const tab = walk.current.last[id];
      return (tab && walk.current.stacks[`${id}:${tab}`]?.steps.at(-1)?.url) || href;
    },
  };
}
type PhoneWalk = ReturnType<typeof usePhoneWalk>;

/** On a phone, the window scrolls: each page's place is kept, and a way back lands there. */
export function useScrollKeep(on: boolean, at: string) {
  const here = useRef(at);
  here.current = at;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const save = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => SCROLLS.set(here.current, scrollY));
    };
    addEventListener("scroll", save, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", save);
    };
  }, [on]);
  const path = pathOfUrl(at);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page, by its path.
  useLayoutEffect(() => {
    if (!on) return;
    const y = RESTORE ? (SCROLLS.get(at) ?? 0) : 0;
    RESTORE = false;
    scrollTo(0, 0);
    if (!y) return;
    // The page's data lands after it: try until it's tall enough, or he touches it.
    let n = 0;
    let raf = 0;
    const stop = () => cancelAnimationFrame(raf);
    const again = () => {
      const room = document.documentElement.scrollHeight - innerHeight;
      if (room >= y || n++ > 90) return scrollTo(0, Math.min(y, room));
      raf = requestAnimationFrame(again);
    };
    raf = requestAnimationFrame(again);
    addEventListener("touchstart", stop, { once: true, passive: true });
    return () => {
      stop();
      removeEventListener("touchstart", stop);
    };
  }, [on, path]);
}
/** The next page lands where it was left: a back or a tab switch. */
let RESTORE = false;
const landBack = () => {
  RESTORE = true;
};
// route-ok: it only listens, to land a back where it was left; the router moves the page.
if (typeof window !== "undefined") addEventListener("popstate", landBack);

// --- The bar at the top ---------------------------------------------------------------------

const BAR_BUTTON =
  "inline-flex min-h-11 min-w-0 items-center gap-0.5 border-0 bg-transparent p-0 text-[16px] text-(--ui-link) no-underline active:opacity-50";

/** The heading the page opens with, the one the bar's title takes over from. */
function useHeading(
  main: RefObject<HTMLElement | null>,
  at: string,
  bar: RefObject<HTMLElement | null>,
) {
  const [title, setTitle] = useState("");
  const [under, setUnder] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page has a new heading.
  useEffect(() => {
    const root = main.current;
    if (!root) return;
    let seen: Element | null = null;
    let io: IntersectionObserver | null = null;
    const watch = () => {
      // a page with panes keeps a hidden one's heading in the DOM
      const shown = (sel: string) =>
        [...root.querySelectorAll(sel)].find((e) => e.checkVisibility?.() ?? true) ?? null;
      const h = shown("h1") ?? shown("h2");
      setTitle(h?.textContent?.trim() ?? "");
      if (h === seen) return;
      seen = h;
      io?.disconnect();
      if (!h) return setUnder(true);
      const top = bar.current?.getBoundingClientRect().bottom ?? 56;
      io = new IntersectionObserver(
        ([e]) => setUnder(!!e && !e.isIntersecting && e.boundingClientRect.top < top),
        { rootMargin: `-${Math.round(top)}px 0px 0px 0px` },
      );
      io.observe(h);
    };
    watch();
    // The heading may come with the page's data.
    const mo = new MutationObserver(watch);
    // class: a pane shown or hidden
    mo.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      mo.disconnect();
      io?.disconnect();
    };
  }, [at]);
  return { title, under };
}

/** iOS: a back named for a long title says "Back" (the full name stays in its label). */
const BACK_CHARS = 18;
const backWord = (title: string | undefined) =>
  title && title.length <= BACK_CHARS ? title : "Back";

/**
 * iOS's navigation bar: back (named for where it goes), the page's title once its heading has
 * scrolled under, the app's buttons. A group's pages sit under it as a segmented control.
 */
export function PhoneTop({
  app,
  walk,
  at,
  main,
  pins,
  deep,
  agent,
}: {
  app: OpenApp;
  walk: PhoneWalk;
  at: string;
  main: RefObject<HTMLElement | null>;
  pins: RailPins | undefined;
  /** A record's own page: with nothing walked before it, back is its list. */
  deep: boolean;
  agent?: PanelDoor | undefined;
}) {
  const bar = useRef<HTMLElement>(null);
  const backLink = useRef<HTMLAnchorElement>(null);
  const { title, under } = useHeading(main, at, bar);
  // Its height, for what sticks under it: a list's group heads.
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty("--phone-bar", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty("--phone-bar");
    };
  }, []);
  const slot = useRef<HTMLSpanElement>(null);
  const said = useRef<HTMLSpanElement>(null);
  const fits = useFits(slot, said);
  const { title: keep } = walk;
  useEffect(() => {
    if (title) keep(title);
  }, [title, keep]);
  const list = app.tabs.find((t) => t.id === app.current);
  const back = walk.back ?? (deep && list ? { url: list.href, title: list.label } : undefined);
  const group = runs(app.tabs).find((r) => r.tabs.some((t) => t.id === app.current));
  useEdgeBack(back ? backLink : null);
  return (
    <header
      ref={bar}
      className="sticky top-0 z-20 hidden border-b border-(--ui-hair) bg-[color-mix(in_srgb,var(--ui-canvas)_86%,transparent)] backdrop-blur-[14px] backdrop-saturate-[1.6] pt-[env(safe-area-inset-top)] max-[900px]:block"
    >
      <div className="relative grid min-h-12 grid-cols-[minmax(min-content,max-content)_minmax(0,1fr)_max-content] items-center gap-2 px-2">
        <div className="flex min-w-0 items-center">
          {back ? (
            <a
              ref={backLink}
              className={cn(BAR_BUTTON, "pr-2")}
              href={back.url}
              aria-label={
                (back.title?.length ?? 0) > BACK_CHARS ? `Back to ${back.title}` : undefined
              }
              onClick={(e) => {
                moving("back");
                landBack();
                if ((history.state as { from?: string } | null)?.from === back.url) {
                  e.preventDefault();
                  history.back();
                }
              }}
            >
              <Icon name="left" size={24} className="flex-none" />
              <span className="break-words whitespace-normal">{backWord(back.title)}</span>
            </a>
          ) : (
            <a
              className="inline-flex min-h-11 min-w-0 items-center gap-2 px-2 py-1 text-[13px] font-semibold tracking-(--ui-label-tracking) text-(--ui-ink-2) [text-transform:var(--ui-label-case)] no-underline"
              href={app.href}
              onClick={() => moving("tab")}
            >
              <Icon name={app.icon} size={20} className="flex-none" />
              <span className="break-words whitespace-normal">{app.name}</span>
            </a>
          )}
        </div>
        {/* the room between the sides; the app name keeps its line (audit R8.5) */}
        <span ref={slot} className="block h-11 min-w-0" />
        <div className="flex min-w-0 items-center justify-end gap-1">
          {app.action}
          {pins ? <PinButton pinned={pins.here} onToggle={pins.onToggle} compact /> : null}
          {agent ? <PanelButton {...agent} compact /> : null}
        </div>
        {/* out of flow, centred on the screen: the bar keeps one height whatever the title's length */}
        <span
          ref={said}
          className="pointer-events-none absolute top-1/2 left-1/2 w-max max-w-[44vw] -translate-x-1/2 -translate-y-1/2 wrap-anywhere whitespace-normal text-center text-[16px] leading-5 font-semibold transition-opacity duration-200 ease-(--ui-ease)"
          style={{ opacity: under && title && fits ? 1 : 0 }}
          aria-hidden={!under || !fits}
        >
          {title}
        </span>
      </div>
      {headed(group) && group ? (
        <Segmented
          label={group.group ?? ""}
          className="px-4 pb-2"
          items={group.tabs.map((t) => ({
            id: t.id,
            label: t.label,
            href: t.href,
            count: t.count,
            on: t.id === app.current,
          }))}
        />
      ) : null}
    </header>
  );
}

/** The title fits the room between the sides whole (two lines); else it stays hidden: the page heading shows it whole, never cut. */
function useFits(slot: RefObject<HTMLSpanElement | null>, said: RefObject<HTMLSpanElement | null>) {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const box = slot.current;
    const text = said.current;
    if (!box || !text) return;
    const check = () => {
      const room = box.getBoundingClientRect();
      const it = text.getBoundingClientRect();
      setFits(it.height <= room.height && it.left >= room.left && it.right <= room.right);
    };
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check);
    ro.observe(box);
    ro.observe(text);
    return () => ro.disconnect();
  }, [slot, said]);
  return fits;
}

/**
 * Opened from Home Screen, a swipe in from the left edge goes back, as Safari's does in the
 * browser. In Safari it's left to Safari.
 */
function useEdgeBack(link: RefObject<HTMLAnchorElement | null> | null) {
  const on = !!link;
  useEffect(() => {
    if (!on || !standalone()) return;
    const g = { live: false, x0: 0, y0: 0, dx: 0, t0: 0 };
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      g.live = !!t && e.touches.length === 1 && t.clientX < EDGE;
      if (!t) return;
      g.x0 = t.clientX;
      g.y0 = t.clientY;
      g.dx = 0;
      g.t0 = e.timeStamp;
    };
    const move = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!g.live || !t) return;
      g.dx = t.clientX - g.x0;
      if (Math.abs(t.clientY - g.y0) > Math.abs(g.dx) + 10) g.live = false;
    };
    const end = (e: TouchEvent) => {
      if (!g.live) return;
      g.live = false;
      const fast = g.dx / Math.max(1, e.timeStamp - g.t0) > 0.5;
      if (g.dx > innerWidth * 0.3 || (fast && g.dx > 40)) link?.current?.click();
    };
    addEventListener("touchstart", start, { passive: true });
    addEventListener("touchmove", move, { passive: true });
    addEventListener("touchend", end);
    return () => {
      removeEventListener("touchstart", start);
      removeEventListener("touchmove", move);
      removeEventListener("touchend", end);
    };
  }, [on, link]);
}

// --- The bottom tabs ------------------------------------------------------------------------

const TAB =
  "group relative flex flex-col items-center justify-center gap-[2px] border-0 bg-transparent p-0 text-[10.5px] leading-none font-medium whitespace-nowrap text-(--ui-ink-2) no-underline [-webkit-tap-highlight-color:transparent] aria-[current=page]:font-semibold aria-[current=page]:text-(--ui-ink) aria-expanded:font-semibold aria-expanded:text-(--ui-ink)";
/** The icon's seat: the sidebar's radius in the tint under the tab on screen; it gives a little under a thumb. */
const SEAT =
  "relative grid h-[30px] w-[min(52px,100%)] place-items-center rounded-(--ui-radius) transition-[background-color,scale] duration-150 ease-(--ui-ease) group-active:scale-[0.9] group-aria-[current=page]:bg-(--ui-accent-tint) group-aria-expanded:bg-(--ui-accent-tint)";
/** What waits under a tab: the sidebar's count pill (the artifact's `.nav .n`) at the icon's top right. */
const BADGE =
  "absolute top-[-3px] left-[30px] h-[17px] min-w-[17px] rounded-full bg-(--ui-primary) px-[5px] text-center text-[11px]/[17px] font-semibold text-(--ui-on-accent) tabular-nums in-data-[counts=off]:hidden";

function TabFace({
  icon,
  label,
  count,
}: {
  icon: IconName;
  label: string;
  count?: number | undefined;
}) {
  return (
    <>
      <span className={SEAT}>
        <Icon name={icon} size={22} />
        {count ? <span className={BADGE}>{count > 99 ? "99+" : num(count)}</span> : null}
      </span>
      {/* one line: a column grows to its word, never splits it */}
      <span>{label}</span>
    </>
  );
}

/**
 * The tabs at the thumb: Home, the section's four, Apps. A tap on another tab opens it where he
 * left it; on the tab on screen, it goes back to the tab's first page, and from there up to the
 * top. Hidden on a record's own page, which brings its buttons down here instead.
 */
export function PhoneTabs({
  walk,
  app,
  hidden,
  apps,
  onApps,
}: {
  walk: PhoneWalk;
  app: OpenApp | null;
  hidden: boolean;
  /** The Apps sheet is up. */
  apps: boolean;
  onApps: () => void;
}) {
  const { lit, go: light } = useGoing(walk.current);
  return (
    <nav
      aria-label={app ? `${app.name} tabs` : "Tabs"}
      data-tab-bar={hidden ? undefined : ""}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 hidden border-t border-(--ui-hair) bg-[color-mix(in_srgb,var(--ui-canvas)_86%,transparent)] backdrop-blur-[14px] backdrop-saturate-[1.6] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
        !hidden && "max-[900px]:block",
      )}
    >
      <ul className="mx-auto grid h-[54px] max-w-[640px] list-none grid-flow-col auto-cols-[minmax(min-content,1fr)]">
        {walk.tabs.map((t) => {
          const on = !apps && t.id === lit;
          const go = walk.tap(t);
          return (
            <li key={t.id} className="contents">
              <a
                className={TAB}
                href={go === "top" ? t.href : go.go}
                aria-current={on ? "page" : undefined}
                onClick={(e) => {
                  if (go === "top") {
                    e.preventDefault();
                    scrollTo({ top: 0, behavior: "smooth" });
                    return;
                  }
                  moving(app || t.id === HOME ? "tab" : "apps");
                  if (!on) landBack();
                  light(t.id)(e);
                }}
              >
                <TabFace icon={t.icon} label={t.label} count={t.count} />
              </a>
            </li>
          );
        })}
        <li className="contents">
          {/* Apps last; the columns share the width however many tabs. */}
          <button
            type="button"
            className={TAB}
            onClick={onApps}
            aria-haspopup="dialog"
            aria-expanded={apps}
            aria-label="Apps"
          >
            <TabFace icon="apps" label="Apps" />
          </button>
        </li>
      </ul>
    </nav>
  );
}

// --- Sheet: every app, and the section's other pages ------------------------------------------------------------

/** A sheet's row: the sidebar's row at a thumb's height, the page on screen in the tint. */
const SHEET_ROW =
  "mx-2 flex min-h-12 items-center gap-3 rounded-(--ui-radius) px-2 text-[16px] text-(--ui-ink) no-underline active:bg-(--ui-accent-wash) aria-[current=page]:bg-(--ui-accent-tint) aria-[current=page]:font-semibold";
/** A sheet's group heading: the sidebar's `.nl`, held at the top while its rows pass under. */
const SHEET_HEAD =
  "sticky top-0 z-1 bg-(--ui-paper) px-4 pt-3 pb-1 text-[12px] leading-[1.55] font-semibold text-(--ui-ink-3)";

/** A link in a sheet: shuts it as it goes. */
function SheetLink({
  href,
  how,
  className,
  current,
  children,
}: {
  href: string;
  how: Move;
  className: string;
  current?: boolean;
  children: ReactNode;
}) {
  const sheet = useSheet();
  return (
    <a
      className={className}
      href={href}
      aria-current={current ? "page" : undefined}
      onClick={() => {
        moving(how);
        if (how === "apps") landBack();
        sheet?.close();
      }}
    >
      {children}
    </a>
  );
}

const TILE_BADGE =
  "absolute -top-2 -right-2 min-w-[18px] rounded-full bg-(--ui-primary) px-[5px] text-center text-[11px]/[17px] font-semibold text-(--ui-on-accent) tabular-nums in-data-[counts=off]:hidden";
const TILE =
  "flex min-w-0 flex-col items-center gap-1.5 py-2 text-center text-[12px] leading-tight font-medium text-(--ui-ink) no-underline active:opacity-60";
/** An app's mark: paper on the raise with the card radius; the open app in the tint. */
const TILE_MARK =
  "relative grid size-14 place-items-center rounded-(--ui-radius-panel) bg-(--ui-paper) text-(--ui-ink-2) shadow-(--ui-raise) in-aria-[current=page]:bg-(--ui-accent-tint) in-aria-[current=page]:text-(--ui-ink)";

/**
 * Every app, as a phone's home screen: by area, a grid of marks. Whose workspace it is and his
 * own buttons sit at its head; the open app's pages past its four tabs come first. Opens at half height; pull it up for the rest.
 */
export function AppsSheet({
  head,
  areas,
  pins,
  app,
  walk,
  onClose,
}: {
  head: ReactNode;
  areas: NavArea[];
  pins: RailPins | undefined;
  app: OpenApp | null;
  walk: PhoneWalk;
  onClose: () => void;
}) {
  const openId = app ? (app.id ?? "") : null;
  return (
    <BottomSheet label="Apps" onClose={onClose} start="medium">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-(--ui-hair) px-3 pb-3">
        {head}
      </div>
      {app && walk.more.length ? (
        <section>
          <h3 className={SHEET_HEAD}>More in {app.name}</h3>
          {runs(walk.more).map((r) => (
            <div key={`${r.group ?? ""}:${r.tabs[0]?.id}`}>
              {r.tabs.map((p) => (
                <SheetLink
                  key={p.id}
                  href={p.href}
                  how="tab"
                  className={SHEET_ROW}
                  current={p.id === app.current}
                >
                  <span className="min-w-0 flex-1 wrap-anywhere whitespace-normal">
                    {r.group && headed(r) ? (
                      <span className="text-(--ui-ink-2)">{r.group} · </span>
                    ) : null}
                    {p.label}
                  </span>
                  {p.count ? (
                    <span className="min-w-5 rounded-full bg-(--ui-primary) px-[7px] text-center text-[12px]/[1.55] font-semibold text-(--ui-on-accent) tabular-nums in-data-[counts=off]:hidden">
                      {num(p.count)}
                    </span>
                  ) : null}
                  <Icon name="right" className="flex-none text-(--ui-ink-3)" />
                </SheetLink>
              ))}
            </div>
          ))}
        </section>
      ) : null}
      {pins?.pins.length ? (
        <section>
          <h3 className={SHEET_HEAD}>Pinned</h3>
          {pins.pins.map((p) => (
            <SheetLink
              key={p.href}
              href={p.href}
              how="apps"
              className={SHEET_ROW}
              current={p.href === pins.current}
            >
              <Icon name={p.icon} className="flex-none text-(--ui-ink-2)" />
              <span className="min-w-0 flex-1 wrap-anywhere whitespace-normal">{p.label}</span>
            </SheetLink>
          ))}
        </section>
      ) : null}
      {areas.map((area) => (
        <section key={area.id}>
          <h3 className={SHEET_HEAD}>{area.label}</h3>
          <ul className="grid list-none grid-cols-4 gap-x-2 gap-y-1 px-3 py-3">
            {area.apps.map((a) => (
              <li key={a.id} className="min-w-0">
                <SheetLink
                  href={a.id === openId ? a.href : walk.resume(a.id, a.href)}
                  how="apps"
                  className={cn(TILE, a.off && "opacity-55")}
                  current={a.id === openId}
                >
                  <span className={TILE_MARK}>
                    <Icon name={a.icon} size={24} />
                    {a.count ? (
                      <span className={TILE_BADGE}>{a.count > 99 ? "99+" : num(a.count)}</span>
                    ) : null}
                  </span>
                  <span className="w-full break-words">{a.name}</span>
                </SheetLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </BottomSheet>
  );
}

/** Pull to refresh, under the bar at the top. */
export function PhonePull({ on, app }: { on: boolean; app: boolean }) {
  return (
    <PullToRefresh
      on={on}
      top={app ? "calc(env(safe-area-inset-top) + 56px)" : "calc(env(safe-area-inset-top) + 60px)"}
    />
  );
}
