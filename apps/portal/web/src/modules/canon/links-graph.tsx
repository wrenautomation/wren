/**
 * Canon's Links graph (tasks/docs/12-03/loops/explorer.md): one item's chain, left feeds right.
 * A set: sources → lines → the set → the guides that load it. dbt's lineage lens as precedent.
 */
import { type Item, join, type Shown, segments } from "@wren/core/paths";
import type { RuleSet } from "@wren/research/canon-library";
import {
  ButtonLink,
  Empty,
  type ExplorerView,
  Graph,
  type GraphEdge,
  type GraphNode,
  LoadFailed,
  Loading,
  num,
} from "@wren/ui";
import type { ReactNode } from "react";
import { call } from "../../api.js";
import { useCall } from "../../load.js";
import { explorerHref, wholeHref } from "../explorer/href.js";

/** Most nodes one column shows; past it, one "N more" node. */
const CAP = 12;

/** A set's whole as the tree sends it: its sources as rows (`canon-tree.ts`, `backersOf`). */
export type SetWhole = RuleSet & { backers?: Item[]; ownerTitle?: string };

const more = (id: string, n: number, what: string): GraphNode => ({
  id,
  kind: "record",
  label: `${n} more ${what}`,
  dim: true,
});

/** The set's chain as nodes and wires. */
function setGraph(home: string, s: SetWhole, view: ExplorerView) {
  const to = (path: string) => explorerHref(path, view);
  const [root = "canon"] = segments(home);
  // lines with the most sources first: they carry the chain
  const ranked = [...s.rules].sort((a, b) => b.sources.length - a.sources.length);
  const lines = ranked.slice(0, CAP);
  const shownLines = new Set(lines.map((l) => l.id));
  const feeds = new Set(lines.flatMap((l) => l.sources));
  const backers = (s.backers ?? []).filter((b) => feeds.has(segments(b.path).at(-1) ?? ""));
  const sources = backers.slice(0, CAP);
  const idOf = (b: Item) => `src:${segments(b.path).at(-1)}`;
  const guides = [
    ...(s.topic ? [{ topic: s.topic, title: s.ownerTitle ?? s.topic, owner: true }] : []),
    ...s.usedBy.map((u) => ({ ...u, owner: false })),
  ];

  const nodes: GraphNode[] = [
    ...sources.map(
      (b): GraphNode => ({
        id: idOf(b),
        kind: "record",
        role: "data",
        label: b.name,
        note: b.mark === "missing" ? "Not in Canon" : b.sub,
        dashed: b.mark === "missing",
        href: to(b.path),
      }),
    ),
    ...(backers.length > CAP ? [more("src:more", backers.length - CAP, "sources")] : []),
    ...lines.map(
      (l): GraphNode => ({
        id: `line:${l.id}`,
        kind: "step",
        role: "channel",
        label: l.id,
        note: l.text,
        href: to(join(home, l.id)),
      }),
    ),
    ...(s.rules.length > CAP ? [more("line:more", s.rules.length - CAP, "lines")] : []),
    { id: "set", kind: "record", role: "logic", label: s.title, note: s.id },
    ...guides.map(
      (g): GraphNode => ({
        id: `guide:${g.topic}`,
        kind: "workflow",
        role: "deliver",
        label: g.title,
        note: g.owner ? "Its guide" : "Loads it",
        href: to(join(root, "topics", g.topic, "guide")),
      }),
    ),
  ];
  const ids = new Set(nodes.map((n) => n.id));
  const edges: GraphEdge[] = [
    ...lines.flatMap((l) =>
      l.sources
        .map((sid) => ({ from: `src:${sid}`, to: `line:${l.id}` }))
        .filter((e) => ids.has(e.from)),
    ),
    ...(backers.length > CAP ? [{ from: "src:more", to: "set" }] : []),
    ...s.rules
      .filter((l) => shownLines.has(l.id))
      .map((l) => ({ from: `line:${l.id}`, to: "set" })),
    ...(s.rules.length > CAP ? [{ from: "line:more", to: "set" }] : []),
    ...guides.map((g) => ({ from: "set", to: `guide:${g.topic}` })),
  ];
  return { nodes, edges };
}

/** The chain in one line, and the way to the graph whole: the preview is too narrow to read it. */
export function SetLinks({ home, s }: { home: string; s: SetWhole }) {
  const sources = s.backers?.length ?? 0;
  const guides = (s.topic ? 1 : 0) + s.usedBy.length;
  const parts = [
    `${num(sources)} ${sources === 1 ? "source" : "sources"}`,
    `${num(s.rules.length)} ${s.rules.length === 1 ? "line" : "lines"}`,
    "this set",
    `${num(guides)} ${guides === 1 ? "guide" : "guides"}`,
  ];
  return (
    <section aria-label="Links" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-[13px] text-(--ui-ink-3)">{parts.join(" → ")}</span>
      <ButtonLink tone="secondary" size="dense" icon="workflow" href={wholeHref(home)}>
        Open the links graph
      </ButtonLink>
    </section>
  );
}

/** A set's Links graph whole (`?whole=1`): the page's width, at reading size, left feeds right. */
export function SetLinksWhole({
  route,
  view,
  back,
}: {
  route: string;
  view: ExplorerView;
  back: ReactNode;
}) {
  const got = useCall(`paths-columns:${route}`, () => call<Shown>("paths/columns", { route }));
  if (got.error && !got.data) return <LoadFailed error={got.error} onRetry={got.retry} />;
  if (!got.data) return <Loading shape="rows" lines={6} />;
  const w = got.data.whole;
  const s = w?.data as SetWhole | undefined;
  if (!w || !s?.rules)
    return (
      <Empty title="No graph here">
        {route} is not a rule set. <a href={explorerHref(route, view)}>Open it in Explorer</a>.
      </Empty>
    );
  const g = setGraph(w.path, s, view);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-start gap-2">
        {back}
        <h1 className="m-0 text-[20px] font-semibold text-balance wrap-anywhere">{s.title}</h1>
        <p className="m-0 text-[13.5px] text-(--ui-ink-3)">
          Sources feed its lines; the guides on the right load it. Click a node to open it.
        </p>
      </div>
      <Graph
        {...g}
        label={`${s.title}: sources, lines and guides`}
        direction="auto"
        selected="set"
        // too wide: the set in view, not the first source
        show={["set"]}
        tools={g.nodes.length > CAP}
        name={s.id}
      />
    </div>
  );
}
