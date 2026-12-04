/**
 * Canon › Library's Records folder (WA-1565): every record of every type, newest change first,
 * beside the folder's type rows. Filters live in the address: `type`, `status`, `topic`, `tag`, `q`.
 * The Explorer's Find box writes `q` here (one search: full text); it also lists the files whose
 * path or text matches. Type, topic and status are the kit's Filter chip and pills.
 */
import { sizeLabel } from "@wren/core/paths";
import type { Counted, RecordsPage } from "@wren/research/canon-library";
import {
  type BarField,
  BarLayout,
  Button,
  CHIP,
  Empty,
  type IconName,
  LoadFailed,
  Loading,
  num,
  PickList,
  Tag,
  useFilterTools,
  useNarrow,
  useSeen,
} from "@wren/ui";
import { useState } from "react";
import { call } from "../../api.js";
import { useCall } from "../../load.js";
import { href, navigate } from "../../route.js";
import { dayLabel } from "../work/bits.js";
import { Section, typeName } from "./parts.js";
import { fileHref, recordHref } from "./record.js";

const HERE = "/canon/library";
export const RECORDS = "canon/records";
export const FILTERS = ["type", "status", "topic", "tag", "q"] as const;
/** The Filter chip's fields; `q` is the Explorer's Find. */
const PICKS = ["type", "topic", "status", "tag"] as const;

/** The Explorer's Find box in the Records folder: it writes `q`, the list's full-text search. */
export const recordsFind = (params: URLSearchParams) => ({
  text: params.get("q") ?? "",
  placeholder: "Search records",
  ask: (q: string) => navigate(href(HERE, { q: q || null }, params), true),
});

/** The Records folder's list and filters. */
export function RecordsList({ params }: { params: URLSearchParams }) {
  const q = {
    type: params.get("type") || null,
    status: params.get("status") || null,
    topic: params.get("topic") || null,
    tag: params.get("tag") || null,
    q: params.get("q") || null,
  };
  const key = JSON.stringify(q);
  const got = useCall(`canon-records:${key}`, () => call<RecordsPage>("canon/records", q));
  const [extra, setExtra] = useState<{ key: string; pages: RecordsPage[] }>({ key, pages: [] });
  const more = extra.key === key ? extra.pages : [];
  const [loading, setLoading] = useState(false);
  useSeen("list", {
    label: "Library",
    icon: "book",
    text: `Canon records${q.type ? `, ${typeName(q.type, true)}` : ""}${q.topic ? `, topic ${q.topic}` : ""}${q.q ? `, matching "${q.q}"` : ""}`,
  });
  const go = (next: Record<string, string | null>) => navigate(href(HERE, next, params));
  const narrow = useNarrow();
  const fields = fieldsOf(q, got.data ?? null, go);
  const on = fields.filter((f) => f.set);
  const tools = useFilterTools({
    fields,
    narrow,
    say: on.map((f) => f.set?.say).join(" · ") || undefined,
    clearAll: () => go(Object.fromEntries(PICKS.map((k) => [k, null]))),
  });

  if (got.error && !got.data) return <LoadFailed error={got.error} onRetry={got.retry} />;
  if (!got.data) return <Loading shape="rows" lines={6} />;
  const data = got.data;
  if (!data.indexed)
    return (
      <Empty title="No index here yet" waits>
        Canon reaches this page after its first sync.
      </Empty>
    );
  const rows = [data, ...more].flatMap((p) => p.rows);
  const next = [data, ...more].at(-1)?.next ?? null;
  const filtered = FILTERS.some((k) => params.has(k));
  return (
    <div className="flex flex-col gap-4">
      {/* wide: the bar stays at the pane's top while the list scrolls under it; -top-5 = the pane's padding, else rows peek above */}
      <div className="@min-[720px]/main:sticky @min-[720px]/main:-top-5 @min-[720px]/main:z-10 @min-[720px]/main:-mx-5 @min-[720px]/main:-mt-5 @min-[720px]/main:bg-(--ui-paper) @min-[720px]/main:px-5 @min-[720px]/main:pt-5 @min-[720px]/main:pb-3">
        <BarLayout
          narrow={narrow}
          hug
          pills={on.length ? tools.pills() : []}
          clear={
            on.length ? (
              <a
                href={href(HERE, Object.fromEntries(PICKS.map((k) => [k, null])), params)}
                className={CHIP}
              >
                Clear
              </a>
            ) : null
          }
          sheet={tools.sheet}
          tools={
            <>
              {tools.tool}
              <span className="px-1 text-[13px] text-(--ui-ink-3) tabular-nums">
                {num(data.total)} {data.total === 1 ? "record" : "records"}
              </span>
            </>
          }
        />
      </div>

      {data.files.length > 0 && (
        <Section title={`Files (${data.files.length})`}>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {data.files.map((f) => (
              <li key={f.path} className="flex flex-wrap items-baseline gap-x-2 text-[13.5px]">
                <a href={fileHref(HERE, f.path, params)} className="wrap-anywhere">
                  {f.path}
                </a>
                <span className="text-[12px] text-(--ui-ink-3)">{sizeLabel(f.size)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!rows.length ? (
        filtered ? (
          <Empty
            action={
              <a href={href(HERE, Object.fromEntries(FILTERS.map((k) => [k, null])), params)}>
                Clear filters
              </a>
            }
          >
            No record matches these filters.
          </Empty>
        ) : (
          <Empty title="No records yet" waits>
            Sources, findings and guides show here once Canon syncs them.
          </Empty>
        )
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.map((r) => (
            <li key={r.id} className="border-b border-(--ui-hair) py-2.5 first:pt-0">
              <article className="flex min-w-0 flex-col gap-1">
                <a
                  href={recordHref(HERE, r.id, params)}
                  className="text-[14.5px] leading-snug font-medium text-(--ui-ink) no-underline wrap-anywhere hover:underline"
                >
                  {r.title}
                </a>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-(--ui-ink-3)">
                  <span>{typeName(r.type)}</span>
                  {r.topic && <span>{r.topic}</span>}
                  {r.status !== "live" && <Tag tone="warn">{r.status}</Tag>}
                  <span>Changed {dayLabel(r.updated)}</span>
                </span>
                {r.summary && (
                  <p className="m-0 max-w-[90ch] text-[13.5px] leading-normal text-pretty text-(--ui-ink) wrap-anywhere">
                    {r.summary}
                  </p>
                )}
              </article>
            </li>
          ))}
        </ul>
      )}
      {next != null && (
        <span>
          <Button
            size="dense"
            tone="quiet"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              try {
                const page = await call<RecordsPage>("canon/records", { ...q, after: next });
                setExtra((x) => ({ key, pages: x.key === key ? [...x.pages, page] : [page] }));
              } finally {
                setLoading(false);
              }
            }}
          >
            {loading ? "Loading…" : "Show more"}
          </Button>
        </span>
      )}
    </div>
  );
}

type Picked = Record<(typeof FILTERS)[number], string | null>;

/** Type, topic and status as Filter fields, one pick each (the server takes one); a tag only once set. */
function fieldsOf(
  q: Picked,
  data: RecordsPage | null,
  go: (next: Record<string, string | null>) => void,
): BarField[] {
  const one = (
    key: (typeof PICKS)[number],
    label: string,
    icon: IconName,
    facets: readonly Counted[],
    name: (v: string) => string,
  ): BarField => {
    const at = q[key];
    // a pick the answer no longer counts still shows, so it can be unpicked
    const all = [
      ...facets,
      ...(at && !facets.some((f) => f.value === at) ? [{ value: at, n: 0 }] : []),
    ];
    return {
      key,
      label,
      icon,
      set: at ? { op: "is", value: name(at), say: `${label} is ${name(at)}` } : null,
      editor: (
        <PickList
          label={label}
          options={all.map((f) => ({ id: f.value, face: name(f.value), text: name(f.value) }))}
          on={new Set(at ? [at] : [])}
          counts={Object.fromEntries(all.map((f) => [f.value, f.n]))}
          // one at a time: the row just ticked, or none
          onChange={(next) => go({ [key]: next.find((v) => v !== at) ?? null })}
        />
      ),
      clear: () => go({ [key]: null }),
    };
  };
  const f = data?.facets;
  return [
    one("type", "Type", "boxes", f?.type ?? [], (v) => typeName(v)),
    one("topic", "Topic", "book", f?.topic ?? [], (v) => v),
    one("status", "Status", "flag", f?.status ?? [], (v) => v),
    ...(q.tag ? [one("tag", "Tag", "tag", [], (v) => v)] : []),
  ];
}
