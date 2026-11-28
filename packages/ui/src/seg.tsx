/**
 * The parts every `.ui-seg` switch shares (kit `Seg`, phone `Segmented`, the top bar's Places):
 * one lit ground that slides, words that keep their width when lit, and links lit at the tap.
 */
import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

const LIT =
  ":scope > :is([aria-current]:not([aria-current='false']), [aria-pressed='true'], [data-lit])";

/**
 * The lit choice's ground: one pill under the row that slides to the lit choice and takes its
 * size. Transform only for the move, so a page that draws as it lands cannot stall the slide.
 * Put it first in the `.ui-seg`; no lit choice, no pill.
 */
export function SegPill() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current;
    const row = pill?.parentElement;
    if (!pill || !row) return;
    const place = () => {
      const lit = row.querySelector<HTMLElement>(LIT);
      pill.style.opacity = lit ? "" : "0";
      if (!lit) return;
      pill.style.transform = `translate(${lit.offsetLeft}px, ${lit.offsetTop}px)`;
      pill.style.width = `${lit.offsetWidth}px`;
      pill.style.height = `${lit.offsetHeight}px`;
    };
    // a count or a ring after a label changes a choice's width: the pill follows
    const ro = new ResizeObserver(place);
    const watch = () => {
      ro.disconnect();
      ro.observe(row);
      for (const c of row.children) if (c !== pill) ro.observe(c);
    };
    const mo = new MutationObserver(() => {
      place();
      watch();
    });
    mo.observe(row, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-current", "aria-pressed", "data-lit"],
    });
    place();
    watch();
    // first place lands still; moves after it slide
    const raf = requestAnimationFrame(() => {
      pill.dataset.ready = "";
    });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);
  return <i ref={ref} aria-hidden="true" className="ui-seg-pill" />;
}

/** Words that keep their width when lit turns them bold: a hidden bold copy holds the room. */
export function Steady({ children }: { children: string }) {
  return (
    <span className="ui-steady" data-text={children}>
      {children}
    </span>
  );
}

/**
 * A row of links lit at the tap, before the page it opens draws; the page's own `current` takes
 * over when it lands. A tap that opens a new tab lights nothing.
 */
export function useGoing(current: string | undefined) {
  const [going, setGoing] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the page on screen changed
  useEffect(() => setGoing(null), [current]);
  // a move the router turned down: back to the page on screen
  useEffect(() => {
    if (going === null) return;
    const t = setTimeout(() => setGoing(null), 3000);
    return () => clearTimeout(t);
  }, [going]);
  return {
    lit: going ?? current,
    go: (id: string) => (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      setGoing(id);
    },
  };
}
