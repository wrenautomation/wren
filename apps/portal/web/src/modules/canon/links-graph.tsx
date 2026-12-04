/**
 * Canon's Links graph (tasks/docs/12-03/loops/explorer.md): one item's chain, left feeds right.
 * A set: sources → lines → the set → the guides that load it. dbt's lineage lens as precedent.
 */
import { type Item, join, segments } from "@wren/core/paths";
import type { RuleSet } from "@wren/research/canon-library";
import { type ExplorerView, Graph, type GraphEdge, type GraphNode } from "@wren/ui";
import { explorerHref } from "../explorer/href.js";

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

/** The set's chain as nodes and wires; pure, so a test needs no browser. */
export function setGraph(home: string, s: SetWhole, view: ExplorerView) {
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

/** The graph above a set's body. */
export function SetLinks({ home, s, view }: { home: string; s: SetWhole; view: ExplorerView }) {
  const g = setGraph(home, s, view);
  return (
    <section aria-label="Links" className="flex flex-col gap-2">
      <h3 className="m-0 text-[13px] font-semibold text-(--ui-ink-2)">Links</h3>
      <Graph
        {...g}
        label={`${s.title}: sources, lines and guides`}
        direction="auto"
        selected="set"
        // reading size, pans past the frame: fit drew 6 px text at four sources
        // search and export only where there is something to find
        tools={g.nodes.length > CAP}
        name={s.id}
      />
    </section>
  );
}
