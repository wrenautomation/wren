/**
 * Canon's Links graph (tasks/docs/12-03/loops/explorer.md): one item's chain, left feeds right.
 * A set: sources → lines → the set → its guides. A source: it → its lines → their sets → their
 * guides. dbt's lineage lens as precedent.
 */
import { homeOf, type Item, join, type Shown, segments, type Whole } from "@wren/core/paths";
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
  useNarrow,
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

/** A source's lines, as its `backs` links give them: line paths `canon/topics/<t>/sets/<s>/<line>`. */
const backsOf = (w: Whole) =>
  w.links
    .filter((l) => l.rel === "backs")
    .flatMap((l) => l.items)
    // a relation row is an alias: its home is the line's own path
    .map((i) => ({ ...i, path: homeOf(i) }));

/** A source's chain: the source → the lines it backs → their sets → their guides. */
function sourceGraph(w: Whole, view: ExplorerView) {
  const to = (path: string) => explorerHref(path, view);
  const backs = backsOf(w);
  const lines = backs.slice(0, CAP);
  const sets = new Map<string, { topic: string; set: string }>();
  for (const l of lines) {
    const [root = "canon", , topic = "", , set = ""] = segments(l.path);
    sets.set(join(root, "topics", topic, "sets", set), { topic, set });
  }
  const topics = new Set([...sets.values()].map((x) => x.topic));
  const [root = "canon"] = segments(w.path);
  const nodes: GraphNode[] = [
    { id: "src", kind: "record", role: "data", label: w.name, note: w.sub },
    ...lines.map(
      (l): GraphNode => ({
        id: `line:${l.path}`,
        kind: "step",
        role: "channel",
        label: l.name,
        note: l.sub,
        href: to(l.path),
      }),
    ),
    ...(backs.length > CAP ? [more("line:more", backs.length - CAP, "lines")] : []),
    ...[...sets].map(
      ([path, x]): GraphNode => ({
        id: `set:${path}`,
        kind: "record",
        role: "logic",
        label: x.set,
        href: to(path),
      }),
    ),
    ...[...topics].map(
      (t): GraphNode => ({
        id: `guide:${t}`,
        kind: "workflow",
        role: "deliver",
        label: t,
        note: "Its guide",
        href: to(join(root, "topics", t, "guide")),
      }),
    ),
  ];
  const setOfLine = (p: string) => segments(p).slice(0, 5).join("/");
  const edges: GraphEdge[] = [
    ...lines.map((l) => ({ from: "src", to: `line:${l.path}` })),
    ...(backs.length > CAP ? [{ from: "src", to: "line:more" }] : []),
    ...lines.map((l) => ({ from: `line:${l.path}`, to: `set:${setOfLine(l.path)}` })),
    ...[...sets].map(([path, x]) => ({ from: `set:${path}`, to: `guide:${x.topic}` })),
  ];
  // one edge per pair: two lines of one set share its wire to the guide
  const seen = new Set<string>();
  return {
    nodes,
    edges: edges.filter((e) => {
      const k = `${e.from}>${e.to}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }),
  };
}

/** A source's chain in one line, and its graph whole. */
export function SourceLinks({ w }: { w: Whole }) {
  const backs = backsOf(w);
  if (!backs.length)
    return <p className="m-0 text-[13px] text-(--ui-ink-3)">Backs no rule line yet.</p>;
  const sets = new Set(backs.map((b) => segments(b.path).slice(0, 5).join("/")));
  const guides = new Set(backs.map((b) => segments(b.path)[2]));
  const n = (k: number, one: string, many: string) => `${num(k)} ${k === 1 ? one : many}`;
  const parts = [
    "this source",
    n(backs.length, "line", "lines"),
    n(sets.size, "set", "sets"),
    n(guides.size, "guide", "guides"),
  ];
  return (
    <section aria-label="Links" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-[13px] text-(--ui-ink-3)">{parts.join(" → ")}</span>
      <ButtonLink tone="secondary" size="dense" icon="workflow" href={wholeHref(w.path)}>
        Open the links graph
      </ButtonLink>
    </section>
  );
}

/** The kind of Links graph a route has, or null: a set or a source (reference). */
export function linksKind(route: string): "set" | "source" | null {
  const [root, a, b, c, d, e] = segments(route);
  if (root !== "canon") return null;
  if (a === "topics" && b && c === "sets" && d && !e) return "set";
  if (a === "references" && b && !c) return "source";
  return null;
}

/** An item's Links graph whole (`?whole=1`): the page's width, at reading size, left feeds right. */
export function LinksWhole({
  route,
  view,
  back,
}: {
  route: string;
  view: ExplorerView;
  back: ReactNode;
}) {
  const got = useCall(`paths-columns:${route}`, () => call<Shown>("paths/columns", { route }));
  const narrow = useNarrow();
  if (got.error && !got.data) return <LoadFailed error={got.error} onRetry={got.retry} />;
  if (!got.data) return <Loading shape="rows" lines={6} />;
  const w = got.data.whole;
  const s = w?.data as SetWhole | undefined;
  const kind = w ? (s?.rules ? "set" : linksKind(w.path)) : null;
  if (!w || !kind)
    return (
      <Empty title="No graph here">
        {route} is not a rule set or a source.{" "}
        <a href={explorerHref(route, view)}>Open it in Explorer</a>.
      </Empty>
    );
  const set = kind === "set" && s;
  const g = set ? setGraph(w.path, s, view) : sourceGraph(w, view);
  const title = set ? s.title : w.name;
  const center = set ? "set" : "src";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-start gap-2">
        {back}
        <h1 className="m-0 text-[20px] font-semibold text-balance wrap-anywhere">{title}</h1>
        <p className="m-0 text-[13.5px] text-(--ui-ink-3)">
          {set
            ? "Sources feed its lines; the guides on the right load it. Click a node to open it."
            : "The lines it backs, their sets and the guides that load them. Click a node to open it."}
        </p>
      </div>
      {g.nodes.length > 1 ? (
        <Graph
          {...g}
          label={`${title}: links`}
          direction="auto"
          selected={center}
          // too wide: the item in view, not the first column
          show={[center]}
          tools={g.nodes.length > CAP}
          // a small chain fits whole on a wide screen (its guides sat past the edge); a phone pans
          fit={!narrow && g.nodes.length <= CAP}
          name={set ? s.id : "links"}
        />
      ) : (
        <p className="m-0 text-[14px]">No links yet.</p>
      )}
    </div>
  );
}
