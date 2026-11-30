/**
 * Every still of a record in one box (designs/2026-11-30-variants-previews.md, Decision 2): a
 * batch card's samples, an Explorer batch tile. One peek float, shared by every tile: a resting
 * pointer or focus shows that still large (Decision 3; the tree card's look, artifact pass 5).
 */
import { PreviewCard } from "@base-ui/react/preview-card";
import { cn } from "cn";
import { type ReactNode, type RefObject, useRef, useState } from "react";

/** One tile: its still (none: a fill with its label) and its label, "#3", unique in a strip. */
export interface Still {
  url: string | null;
  label: string;
}

/** tiles at most; the last says "+k" when more wait */
const MAX = 8;
/** a resting pointer opens the peek; moving between tiles needs no second wait */
const PEEK_MS = 250;

/** the peek sits off the whole strip, never over its own tiles */
type PeekLoad = Still & { box: RefObject<HTMLDivElement | null> };
const peek = PreviewCard.createHandle<PeekLoad>();

/** A still that fades in once it has loaded; a broken one shows `failed`. */
function Shot({ url, className, failed }: { url: string; className?: string; failed?: ReactNode }) {
  const [shown, setShown] = useState(false);
  const [broken, setBroken] = useState(false);
  if (broken && failed) return failed;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onLoad={() => setShown(true)}
      onError={() => setBroken(true)}
      className={cn(
        "block size-full transition-opacity duration-200 ease-(--ui-ease) motion-reduce:transition-none",
        shown ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}

/**
 * One 16:9 box at every count, so cards in a row line up: 1 whole; 2 side by side; 3–4 a 2×2;
 * 5+ two rows of 4, the last "+k". No empty cell: the first tiles grow to fill (X's 3-photo post).
 */
export function StillStrip({
  stills,
  total = stills.length,
  label,
  className,
}: {
  stills: readonly Still[];
  /** every part, when `stills` holds only the first few */
  total?: number | undefined;
  /** what the strip holds, for a screen reader: "8 samples" */
  label: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  if (!stills.length) return null;
  const over = total > MAX;
  const shown = over ? stills.slice(0, MAX - 1) : stills.slice(0, MAX);
  const cells = shown.length + (over ? 1 : 0);
  const cols = cells === 1 ? 1 : cells <= 4 ? 2 : 4;
  const rows = cells <= 2 ? 1 : 2;
  const holes = cols * rows - cells;
  // 5 in a 4×2: one 2×2 lead; else the first `holes` tiles run both rows
  const span = (i: number) =>
    holes === 3 ? (i === 0 ? "col-span-2 row-span-2" : "") : i < holes ? "row-span-2" : "";
  const fill = (label: string) => (
    <span className="grid size-full place-items-center text-[12px] text-(--ui-ink-3)">{label}</span>
  );
  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      className={cn(
        "grid aspect-video gap-[3px] overflow-hidden rounded-[calc(var(--ui-radius-panel)-6px)]",
        className,
      )}
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {shown.map((s, i) => (
        <PreviewCard.Trigger
          // the tile is no link: a click falls through to the card or tile it sits in
          key={s.label}
          handle={peek}
          payload={{ ...s, box }}
          delay={PEEK_MS}
          closeDelay={80}
          render={<span />}
          className={cn("relative block min-h-0 overflow-hidden bg-(--ui-fill)", span(i))}
        >
          {s.url ? (
            <Shot url={s.url} className="object-cover" failed={fill(s.label)} />
          ) : (
            fill(s.label)
          )}
        </PreviewCard.Trigger>
      ))}
      {over ? (
        <span className="grid min-h-0 place-items-center bg-(--ui-fill) text-[13px] font-semibold text-(--ui-ink-2) tabular-nums">
          +{total - shown.length}
        </span>
      ) : null}
    </div>
  );
}

/** The one peek float every strip opens; mount it once per page. */
export function StillPeek() {
  return (
    <PreviewCard.Root handle={peek}>
      {({ payload }) => (
        <PreviewCard.Portal>
          <PreviewCard.Positioner
            anchor={payload?.box}
            side="top"
            sideOffset={8}
            collisionPadding={16}
            className="z-50 transition-[top,left] duration-120 ease-(--ui-ease) motion-reduce:transition-none"
          >
            <PreviewCard.Popup
              className={cn(
                // the tree card's look (pass 5 .tip): 12 px corner, raise, 140 ms fade and rise
                "w-[320px] max-w-[calc(100vw-32px)] rounded-[12px] bg-(--ui-paper) p-[9px] shadow-(--ui-raise)",
                "origin-(--transform-origin) transition-[opacity,translate] duration-140 ease-(--ui-ease) motion-reduce:transition-none",
                "data-[ending-style]:translate-y-[3px] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[3px] data-[starting-style]:opacity-0",
              )}
            >
              {payload ? (
                <div className="flex flex-col gap-1.5">
                  {payload.url ? (
                    <div className="overflow-hidden rounded-[7px] bg-(--ui-fill)">
                      <Shot
                        key={payload.url}
                        url={payload.url}
                        className="max-h-[320px] object-contain"
                      />
                    </div>
                  ) : (
                    <div className="grid aspect-video place-items-center rounded-[7px] bg-(--ui-fill) text-[12px] text-(--ui-ink-3)">
                      No still yet
                    </div>
                  )}
                  <span className="text-[11.5px] text-(--ui-ink-3)">{payload.label}</span>
                </div>
              ) : null}
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      )}
    </PreviewCard.Root>
  );
}
