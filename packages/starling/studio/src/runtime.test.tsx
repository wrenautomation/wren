import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type Clock,
  ClockContext,
  Freeze,
  random,
  Sequence,
  useCurrentFrame,
} from "../frames/runtime.tsx";

const clock = (frame: number, mode: Clock["mode"] = "render"): Clock => ({
  frame,
  start: 0,
  config: { fps: 30, width: 1280, height: 720, durationInFrames: 90 },
  mode,
  playing: true,
  url: (f) => f,
});
const Frame = () => <i>{useCurrentFrame()}</i>;
const draw = (c: Clock, node: ReactNode) =>
  renderToStaticMarkup(<ClockContext.Provider value={c}>{node}</ClockContext.Provider>);

describe("Freeze", () => {
  it("holds its children on one frame of the clock it sits in", () => {
    const node = (
      <Sequence from={10} layout="none">
        <Freeze frame={4}>
          <Frame />
        </Freeze>
      </Sequence>
    );
    expect(draw(clock(20), node)).toBe("<i>4</i>");
    expect(draw(clock(60), node)).toBe("<i>4</i>");
  });

  it("draws nothing in a scan, so no sound under it reaches the mix", () => {
    expect(
      draw(
        clock(20, "scan"),
        <Freeze frame={4}>
          <Frame />
        </Freeze>,
      ),
    ).toBe("");
  });
});

describe("random", () => {
  it("repeats for a seed and spreads over 0..1", () => {
    expect(random("a1")).toBe(random("a1"));
    const xs = Array.from({ length: 2000 }, (_, i) => random(`line${i}`));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});
