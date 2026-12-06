/**
 * The parts a call opens, by value type (designs/2026-12-06-agent-chat-tune.md, the value to part map):
 * chips, a list, tiles (wireframes, button styles), a slider, a stepper, pick-any, a switch, day
 * chips, a month for a date range.
 */
import { LayoutGroup, motion } from "motion/react";
import { useId, useState } from "react";
import type {
  PeekChoiceData,
  PeekControl,
  PeekOption,
  PeekSchema,
  PeekValue,
  WireBlock,
} from "./agent-peeks.js";
import { ButtonFace, PickAny, Range, Seg, Stepper } from "./controls.js";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon } from "./icons.js";
import { MOVE, useStill } from "./motion.js";

const DAY_MS = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const atNoon = (iso: string) => new Date(`${iso}T12:00:00Z`);

/** Today, Tomorrow, then the next five days by weekday. */
function daysFrom(from: string | undefined) {
  const start = atNoon(from ?? isoDay(new Date()));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start.getTime() + i * DAY_MS);
    const label =
      i === 0
        ? "Today"
        : i === 1
          ? "Tomorrow"
          : d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
    return { iso: isoDay(d), label };
  });
}

const MONTH_DAY = { month: "short", day: "numeric", timeZone: "UTC" } as const;

/** "Dec 22 – 29", "Dec 28 – Jan 3": the month once when both ends share it. */
function rangeWord(v: readonly string[]) {
  const [a, b] = v.map((x) => atNoon(x));
  if (!a) return "no dates";
  const first = a.toLocaleDateString("en-US", MONTH_DAY);
  if (!b || +b === +a) return first;
  const last =
    b.getUTCMonth() === a.getUTCMonth()
      ? String(b.getUTCDate())
      : b.toLocaleDateString("en-US", MONTH_DAY);
  return `${first} – ${last}`;
}

/** The value as the word in the sentence: "500 rows", "Skip them", "Email and Phone", "Friday". */
export function wordOf(d: { value: PeekValue; schema?: PeekSchema | undefined }): string {
  const v = d.value;
  const s = d.schema ?? {};
  if (typeof v === "boolean") return (s["x-words"] ?? ["Yes", "No"])[v ? 0 : 1];
  if (typeof v === "number") {
    if (s["x-all"] && v === s.maximum) return s["x-all"];
    const n = `${s["x-prefix"] ?? ""}${v.toLocaleString("en-US")}`;
    return s["x-unit"] ? `${n} ${s["x-unit"]}` : n;
  }
  if (typeof v !== "string") {
    if (s.format === "date-range") return rangeWord(v);
    if (!v.length) return "none";
    if (v.length <= 2) return v.join(" and ");
    return `${v.slice(0, 2).join(", ")} and ${v.length - 2} more`;
  }
  if (s.format === "date") return daysFrom(s["x-from"]).find((x) => x.iso === v)?.label ?? v;
  return v;
}

export const same = (a: PeekValue, b: PeekValue) =>
  typeof a === "object" && typeof b === "object" ? a.join("\u0000") === b.join("\u0000") : a === b;

/** DESIGN.md "A choice": control corners; off is paper on a hair ring, the pick ink on fill. */
const CHIP =
  "relative inline-flex min-h-7 max-w-full pointer-coarse:min-h-11 items-center rounded-(--ui-radius) px-2.5 py-0.5 text-left text-[12.5px] transition-[background-color,color,box-shadow,scale] duration-(--ui-motion-state) active:enabled:scale-[0.97]";
const CHIP_OFF =
  "bg-(--ui-paper) text-(--ui-ink-2) shadow-[inset_0_0_0_1px_var(--ui-hair)] enabled:hover:text-(--ui-ink) enabled:hover:shadow-[inset_0_0_0_1px_var(--ui-edge)]";
const CHIP_ON = "font-medium text-(--ui-ink)";

/** The pick's fill: one per chip row, it slides to the new option (MO-3). */
function PickFill() {
  const still = useStill();
  return (
    <motion.span
      layoutId="pick"
      aria-hidden
      transition={still ? { duration: 0 } : MOVE}
      className="absolute inset-0 rounded-(--ui-radius) bg-(--ui-fill) shadow-[inset_0_0_0_1px_var(--ui-edge)]"
    />
  );
}

/** The options as chips; the one in force is filled. Read-only: the same chips, disabled. */
export function Chips({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly PeekOption[];
  value: string | undefined;
  onPick: ((label: string) => void) | null;
}) {
  const group = useId();
  return (
    <LayoutGroup id={group}>
      <fieldset
        disabled={!onPick}
        className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
        aria-label={label}
      >
        {options.map((o) => {
          const on = o.label === value;
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={on}
              onClick={() => onPick?.(o.label)}
              {...tipProps(o.hint)}
              className={cx(CHIP, on ? CHIP_ON : CHIP_OFF)}
            >
              {on ? <PickFill /> : null}
              <span className="relative min-w-0 wrap-anywhere">{o.label}</span>
            </button>
          );
        })}
      </fieldset>
    </LayoutGroup>
  );
}

/** The part for the value (the map in the design doc). */
export function Part({
  control,
  d,
  value,
  onChange,
  disabled,
}: {
  control: PeekControl;
  d: PeekChoiceData;
  value: PeekValue;
  onChange: (v: PeekValue) => void;
  disabled: boolean;
}) {
  const s = d.schema ?? {};
  const pick = disabled ? null : (v: string) => onChange(v);
  switch (control) {
    case "range": {
      const min = s.minimum ?? 0;
      const max = s.maximum ?? 100;
      return (
        <Range
          label={d.question}
          value={value as number}
          min={min}
          max={max}
          step={s.multipleOf}
          disabled={disabled}
          onChange={onChange}
          ends={[wordOf({ value: min, schema: s }), wordOf({ value: max, schema: s })]}
        />
      );
    }
    case "stepper":
      return (
        <Stepper
          label={d.question}
          value={value as number}
          min={s.minimum}
          max={s.maximum}
          step={s.multipleOf}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "any":
      return (
        <PickAny
          label={d.question}
          options={d.options.map((o) => ({ value: o.label, label: o.label, hint: o.hint }))}
          value={value as readonly string[]}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "switch": {
      const [on, off] = s["x-words"] ?? ["Yes", "No"];
      // long words do not fit a half each on a phone: chips wrap
      if (on.length > 14 || off.length > 14)
        return (
          <Chips
            label={d.question}
            options={[{ label: on }, { label: off }]}
            value={value ? on : off}
            onPick={pick ? (v) => onChange(v === on) : null}
          />
        );
      return (
        <Seg
          label={d.question}
          fill
          value={value ? "on" : "off"}
          items={[
            { value: "on", label: on },
            { value: "off", label: off },
          ]}
          onChange={(v) => (disabled ? undefined : onChange(v === "on"))}
        />
      );
    }
    case "days": {
      const days = daysFrom(s["x-from"]);
      return (
        <Chips
          label={d.question}
          options={days.map((x) => ({ label: x.label }))}
          value={days.find((x) => x.iso === value)?.label}
          onPick={
            pick ? (label) => onChange(days.find((x) => x.label === label)?.iso ?? label) : null
          }
        />
      );
    }
    case "dates":
      return (
        <MonthRange
          label={d.question}
          value={value as readonly string[]}
          from={s["x-from"]}
          onChange={disabled ? null : onChange}
        />
      );
    case "list":
      return (
        <OptionList label={d.question} options={d.options} value={value as string} onPick={pick} />
      );
    case "tiles":
      return (
        <Tiles
          label={d.question}
          options={d.options}
          value={value as string}
          who={
            !same(value, d.value)
              ? "set"
              : d.state === "open"
                ? "blank"
                : d.state === "picked"
                  ? "guess"
                  : "set"
          }
          onPick={pick}
        />
      );
    default:
      return <Chips label={d.question} options={d.options} value={value as string} onPick={pick} />;
  }
}

const LINE = "h-1 rounded-full bg-[color-mix(in_oklch,var(--ui-ink)_30%,transparent)]";
// static class names, so Tailwind sees each one
const FILL = {
  bar: "bg-[color-mix(in_oklch,var(--ui-ink)_9%,transparent)]",
  panel: "bg-[color-mix(in_oklch,var(--ui-ink)_13%,transparent)]",
  image: "bg-[color-mix(in_oklch,var(--ui-ink)_20%,transparent)]",
} as const;

/** One block of a wireframe: its height says its kind, so a row of them reads as a page. */
function Block({ kind }: { kind: WireBlock }) {
  const box = "min-w-0 flex-1 rounded-[3px]";
  switch (kind) {
    case "nav":
    case "footer":
      return <span className={cx(box, "h-2", FILL.bar)} />;
    case "hero":
      return (
        <span className={cx(box, "grid h-10 content-center gap-1 px-1.5", FILL.panel)}>
          <span className={cx(LINE, "w-3/5")} />
          <span className={cx(LINE, "w-2/5")} />
        </span>
      );
    case "image":
      return <span className={cx(box, "h-8", FILL.image)} />;
    case "text":
      return (
        <span className={cx(box, "grid h-8 content-center gap-1")}>
          <span className={cx(LINE, "w-4/5")} />
          <span className={cx(LINE, "w-3/5")} />
          <span className={cx(LINE, "w-2/3")} />
        </span>
      );
    case "card":
      return (
        <span
          className={cx(
            box,
            "grid h-8 content-end gap-1 p-1 shadow-[inset_0_0_0_1px_var(--ui-hair)]",
          )}
        >
          <span className={cx(LINE, "w-3/4")} />
        </span>
      );
    case "form":
      return (
        <span className={cx(box, "grid h-8 content-center gap-1 px-1")}>
          <span className="h-2 rounded-[2px] shadow-[inset_0_0_0_1px_var(--ui-edge)]" />
          <span className="h-2 rounded-[2px] shadow-[inset_0_0_0_1px_var(--ui-edge)]" />
        </span>
      );
  }
}

// the pick's ring says who set it, as the word's line does (Decision 2)
const RING = {
  guess: "shadow-[inset_0_0_0_1.5px_var(--ui-ink-2)]",
  set: "shadow-[inset_0_0_0_1.5px_var(--ui-live)]",
  blank: "outline-dashed outline-[1.5px] -outline-offset-[1.5px] outline-(--ui-ink-2)",
} as const;

/** Options as tiles: a wireframe draws row by row as the part opens; a style shows its real button. */
function Tiles({
  label,
  options,
  value,
  who,
  onPick,
}: {
  label: string;
  options: readonly PeekOption[];
  value: string;
  /** who set the value, as on the word (AG-26) */
  who: keyof typeof RING;
  onPick: ((label: string) => void) | null;
}) {
  return (
    <div className="@container">
      <fieldset
        disabled={!onPick}
        aria-label={label}
        className={cx(
          "m-0 grid min-w-0 gap-2.5 border-0 p-0",
          // four: 2 x 2 when narrow, never one left alone on a row
          options.length === 4 ? "grid-cols-2 @md:grid-cols-4" : "grid-cols-3",
        )}
      >
        {options.map((o) => {
          const on = o.label === value;
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={on}
              onClick={() => onPick?.(o.label)}
              className="group row-span-2 grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-subgrid gap-1.5 text-left transition-[scale] duration-(--ui-motion-state) active:enabled:scale-(--ui-motion-press-scale)"
            >
              <span
                className={cx(
                  // 3:2 at least; a narrow column grows the row to the tallest wireframe, so none clips
                  "@container grid aspect-[3/2] w-full self-stretch gap-1 rounded-(--ui-radius) bg-(--ui-paper) p-1.5 transition-shadow duration-(--ui-motion-state)",
                  o.face ? "place-items-center" : "content-start",
                  // the person's own pick lands with a squish; the agent's guess doesn't
                  on && who === "set" && "ui-confirm",
                  on
                    ? RING[who]
                    : "shadow-[inset_0_0_0_1px_var(--ui-hair)] group-enabled:group-hover:shadow-[inset_0_0_0_1px_var(--ui-edge)]",
                )}
              >
                {o.face ? (
                  // a preview never wraps: a narrow tile drops the icon first
                  <ButtonFace
                    tone={o.face.tone}
                    size="dense"
                    icon={o.face.icon}
                    className="@max-[6rem]:[&>svg]:hidden [&>span]:whitespace-nowrap [&>span]:[overflow-wrap:normal]"
                  >
                    {o.face.text}
                  </ButtonFace>
                ) : null}
                {o.wire?.map((row, i) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: a row has no id; the list never reorders
                    key={i}
                    className="flex gap-1 [animation:ui-enter_var(--ui-motion-enter)_var(--ui-ease)_both]"
                    style={{ animationDelay: `${i * 70}ms` }}
                  >
                    {row.map((b, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: as above
                      <Block key={j} kind={b} />
                    ))}
                  </span>
                ))}
              </span>
              <span
                className={cx(
                  // whole label, wrapped: the subgrid keeps the tiles in line
                  "min-w-0 text-[12.5px]/[1.4] wrap-anywhere transition-colors duration-(--ui-motion-state)",
                  on && who !== "blank"
                    ? "font-medium text-(--ui-ink)"
                    : "text-(--ui-ink-2) group-hover:text-(--ui-ink)",
                )}
              >
                {o.label}
              </span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}

/** Five or more options: one per row, the one in force checked. */
function OptionList({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly PeekOption[];
  value: string;
  onPick: ((label: string) => void) | null;
}) {
  return (
    <fieldset
      disabled={!onPick}
      aria-label={label}
      className="-mx-2 m-0 grid max-h-64 min-w-0 gap-px overflow-y-auto border-0 p-0"
    >
      {options.map((o) => {
        const on = o.label === value;
        return (
          <button
            key={o.label}
            type="button"
            aria-pressed={on}
            onClick={() => onPick?.(o.label)}
            className={cx(
              "flex min-h-8 pointer-coarse:min-h-11 items-center gap-2 rounded-(--ui-radius) px-2 py-1.5 text-left text-[13px] transition-colors duration-(--ui-motion-state) enabled:hover:bg-[color-mix(in_oklch,var(--ui-ink)_6%,transparent)]", // shows on paper and on the box's fill
              on
                ? "bg-[color-mix(in_oklch,var(--ui-ink)_4%,transparent)] font-medium text-(--ui-ink)"
                : "text-(--ui-ink-2)",
            )}
          >
            {o.icon ? (
              <Icon name={o.icon} size={14} className="flex-none text-(--ui-ink-3)" />
            ) : null}
            {/* one row: the label, its hint after it in ink-3, the check at the end */}
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 wrap-anywhere">
              {o.label}
              {o.hint ? (
                <small className="text-[12px] font-normal text-(--ui-ink-3)">{o.hint}</small>
              ) : null}
            </span>
            {on ? <Icon name="check" size={14} className="flex-none text-(--ui-live)" /> : null}
          </button>
        );
      })}
    </fieldset>
  );
}

const WEEK = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * A month to pick a range on: the first click starts it, the second ends it, a third starts over.
 * The ends are filled in ink, the days between tinted. No date library: one month, no locale rules.
 */
function MonthRange({
  label,
  value,
  from,
  onChange,
}: {
  label: string;
  value: readonly string[];
  /** The month it opens on, as any ISO day in it; left out: the range's first day. */
  from: string | undefined;
  onChange: ((v: readonly string[]) => void) | null;
}) {
  const [start, end] = value;
  const first = atNoon(`${(start ?? from ?? isoDay(new Date())).slice(0, 7)}-01`);
  const [shown, setShown] = useState(first);
  const y = shown.getUTCFullYear();
  const m = shown.getUTCMonth();
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lead = shown.getUTCDay();
  const step = (k: number) => setShown(new Date(Date.UTC(y, m + k, 1, 12)));
  const pick = (iso: string) => {
    if (!onChange) return;
    if (!start || end) onChange([iso]);
    else onChange(iso < start ? [iso] : [start, iso]);
  };
  const nav =
    "grid size-7 place-items-center rounded-(--ui-radius) text-(--ui-ink-2) transition-colors duration-(--ui-motion-state) hover:bg-(--ui-fill) hover:text-(--ui-ink)";
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Last month" onClick={() => step(-1)} className={nav}>
          <Icon name="left" size={14} />
        </button>
        <span key={`${y}-${m}`} className="ui-mark-swap text-[13px] font-medium text-(--ui-ink)">
          {shown.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}
        </span>
        <button type="button" aria-label="Next month" onClick={() => step(1)} className={nav}>
          <Icon name="right" size={14} />
        </button>
      </div>
      <fieldset
        disabled={!onChange}
        aria-label={label}
        className="m-0 grid min-w-0 grid-cols-7 gap-y-0.5 border-0 p-0"
      >
        {WEEK.map((w, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two days share a letter
          <span key={i} className="grid h-6 place-items-center text-[11px] text-(--ui-ink-3)">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: empty cells before the 1st
          <span key={`lead${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = new Date(Date.UTC(y, m, i + 1, 12));
          const iso = isoDay(d);
          const isEnd = iso === start || iso === end;
          const inside = !!start && !!end && iso > start && iso < end;
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={isEnd}
              aria-label={d.toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              })}
              onClick={() => pick(iso)}
              className={cx(
                "grid h-8 pointer-coarse:h-11 place-items-center text-[12.5px] tabular-nums transition-colors duration-(--ui-motion-state)",
                // the band runs edge to edge; its ends round off
                inside && "bg-(--ui-fill) text-(--ui-ink)",
                iso === start && end && "rounded-l-(--ui-radius) bg-(--ui-fill)",
                iso === end && "rounded-r-(--ui-radius) bg-(--ui-fill)",
                !inside &&
                  !isEnd &&
                  "rounded-(--ui-radius) text-(--ui-ink-2) enabled:hover:bg-(--ui-fill)",
              )}
            >
              <span
                className={cx(
                  "grid size-7 place-items-center rounded-(--ui-radius) transition-colors duration-(--ui-motion-state)",
                  isEnd && "bg-(--ui-ink) font-medium text-(--ui-paper)",
                )}
              >
                {i + 1}
              </span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
