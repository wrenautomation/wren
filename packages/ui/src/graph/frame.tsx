/**
 * The kit's React Flow shell, the same for every graph: pan, zoom, fit, a minimap and controls.
 * Drag pans once the drawing is bigger than its box or zoomed; the wheel zooms once the graph is
 * clicked, so the page still scrolls past it. At rest it never zooms below readable; a bigger
 * drawing shows its start, and "Fit all" (F) shows the whole. Keys while it has focus: arrows pan,
 * + and - zoom, F fits all, 0 goes back to where it started. Phone: one finger pans, two pinch.
 */

import {
  Background,
  BackgroundVariant,
  type Edge,
  type EdgeTypes,
  MiniMap,
  type Node,
  type NodeTypes,
  Panel,
  ReactFlow,
  type ReactFlowInstance,
  type ReactFlowProps,
  useReactFlow,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { cn } from "cn";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { FULL_LAYER, type FullScreen, useFullScreen } from "../full-screen.js";
import { MOTION } from "../motion.js";
import { ZoomTools } from "../zoom/tools.js";

const PAN_STEP = 80;
const ZOOM = { min: 0.15, max: 2 };
// read at each call: a Granule tune lands without a reload
const ease = () => ({ duration: MOTION.camera.ms });

/** N: the graph's own node type, so its handlers keep their data type */
interface FrameProps<N extends Node = Node> {
  label: string;
  nodes: N[];
  edges: Edge[];
  nodeTypes: NodeTypes;
  edgeTypes: EdgeTypes;
  height: number;
  /** Where it sits at rest, and whether all of it shows there. */
  rest: Viewport;
  fits: boolean;
  /** No border or dotted ground: a run's steps sit on the page. */
  bare?: boolean | undefined;
  /** The dotted ground, no border: it sits in a frame that has one. */
  flush?: boolean | undefined;
  minimap?: boolean | undefined;
  /** React Flow's events and switches this graph needs (clicks, connecting, sizes). */
  flow?: Partial<ReactFlowProps<N>> | undefined;
  /** Drawn over the graph in its box: a hover card. */
  children?: ReactNode;
  className?: string | undefined;
}

function Controls({
  rest,
  moved,
  quiet,
  fits,
  full,
}: {
  rest: Viewport;
  moved: () => void;
  quiet: boolean;
  full: FullScreen;
  /** All of it shows at rest; when not, the fit button says so in words. */
  fits: boolean;
}) {
  const rf = useReactFlow();
  return (
    <Panel
      position="bottom-left"
      className={cn(
        "m-2!",
        // On a bare graph they show on hover or focus, so they never sit on a step.
        quiet &&
          !full.full &&
          "opacity-0 transition-opacity duration-(--ui-motion-state) group-focus-within/frame:opacity-100 group-hover/frame:opacity-100",
      )}
    >
      <ZoomTools
        fits={fits}
        full={full}
        onIn={() => {
          moved();
          void rf.zoomIn(ease());
        }}
        onOut={() => {
          moved();
          void rf.zoomOut(ease());
        }}
        onFit={() => {
          moved();
          void rf.fitView({ padding: 0.08, ...ease() });
        }}
        onRest={() => void rf.setViewport(rest, ease())}
      />
    </Panel>
  );
}

export function GraphFrame<N extends Node = Node>({
  label,
  nodes,
  edges,
  nodeTypes,
  edgeTypes,
  height,
  rest,
  fits,
  bare,
  flush,
  minimap,
  flow,
  children,
  className,
}: FrameProps<N>) {
  const box = useRef<HTMLElement>(null);
  const rf = useRef<ReactFlowInstance<N> | null>(null);
  // Clicked into: the wheel zooms. Clicking anywhere else gives the wheel back to the page.
  const [active, setActive] = useState(false);
  // Moved by hand: drag pans from here on, even when it all fit.
  const [moved, setMoved] = useState(false);
  const touched = useCallback(() => setMoved(true), []);
  const full = useFullScreen();
  // full screen shows all of it; back in the page, it goes back to where it rests
  // biome-ignore lint/correctness/useExhaustiveDependencies: the settled size is the cue
  useEffect(() => {
    const r = rf.current;
    if (!r || !full.settled) return;
    const t = requestAnimationFrame(() => {
      if (full.full) {
        setMoved(true);
        void r.fitView({ padding: 0.08, ...ease() });
        box.current?.focus({ preventScroll: true });
      } else void r.setViewport(rest, ease());
    });
    return () => cancelAnimationFrame(t);
  }, [full.settled]);
  useEffect(() => {
    if (!active) return;
    const off = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as globalThis.Node)) setActive(false);
    };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [active]);
  // A new resting place (another width, another graph) starts it over.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the rest is the cue.
  useEffect(() => {
    setMoved(false);
    void rf.current?.setViewport(rest);
  }, [rest.x, rest.y, rest.zoom]);

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const r = rf.current;
    if (!r || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
    const v = r.getViewport();
    const pan = (dx: number, dy: number) =>
      void r.setViewport({ ...v, x: v.x + dx, y: v.y + dy }, ease());
    const keys: Record<string, () => void> = {
      ArrowLeft: () => pan(PAN_STEP, 0),
      ArrowRight: () => pan(-PAN_STEP, 0),
      ArrowUp: () => pan(0, PAN_STEP),
      ArrowDown: () => pan(0, -PAN_STEP),
      "+": () => void r.zoomIn(ease()),
      "=": () => void r.zoomIn(ease()),
      "-": () => void r.zoomOut(ease()),
      f: () => void r.fitView({ padding: 0.08, ...ease() }),
      F: () => void r.fitView({ padding: 0.08, ...ease() }),
      "0": () => void r.setViewport(rest, ease()),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    setMoved(true);
    run();
  };

  return (
    <section
      ref={box}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the graph takes keys to pan and zoom.
      tabIndex={0}
      aria-label={`${label}. Arrows pan, plus and minus zoom, F fits all.`}
      className={cn(
        "group/frame relative w-full max-w-full overflow-hidden outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-focus)",
        !bare && "bg-(--ui-graph)",
        !bare && !flush && "border border-(--ui-hair)",
        className,
        full.full && [
          FULL_LAYER,
          "animate-[ui-fade_var(--ui-motion-enter)_var(--ui-ease)] bg-(--ui-graph)",
        ],
      )}
      data-full={full.full || undefined}
      style={full.full ? undefined : { height }}
      onPointerDown={() => setActive(true)}
      onKeyDown={onKey}
    >
      <ReactFlow<N>
        aria-label={label}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultViewport={rest}
        minZoom={ZOOM.min}
        maxZoom={ZOOM.max}
        onInit={(r) => {
          rf.current = r;
        }}
        onMoveEnd={(e) => {
          if (e) setMoved(true);
        }}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        panOnDrag={!fits || moved}
        panOnScroll={false}
        zoomOnScroll={active || full.full}
        zoomOnPinch
        zoomOnDoubleClick={false}
        preventScrolling={active || full.full}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        zoomActivationKeyCode={null}
        panActivationKeyCode={null}
        disableKeyboardA11y
        proOptions={{ hideAttribution: true }}
        {...flow}
      >
        {bare ? null : (
          <Background
            variant={BackgroundVariant.Dots}
            gap={18}
            size={1.6}
            color="color-mix(in oklch, var(--ui-ink-3) 45%, transparent)"
          />
        )}
        <Controls rest={rest} moved={touched} quiet={!!bare} fits={fits} full={full} />
        {minimap ? (
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            className="m-2! border border-(--ui-hair) max-sm:hidden"
            style={{ width: 168, height: 104, background: "var(--ui-paper)" }}
            nodeColor="var(--ui-fill)"
            nodeStrokeColor="var(--ui-ink-3)"
            nodeBorderRadius={0}
            maskColor="color-mix(in srgb, var(--ui-tile) 70%, transparent)"
            maskStrokeColor="var(--ui-ink-3)"
            ariaLabel="Where you are in the graph"
          />
        ) : null}
      </ReactFlow>
      {children}
    </section>
  );
}
