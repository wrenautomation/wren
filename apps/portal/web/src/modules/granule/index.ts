/**
 * Granule (vireo/designs/2026-12-06-studio.md): tune what an agent made, by hand, value by value.
 * Slice 1: a part's knobs beside its story; you change values, the agent changes structure.
 * Wren's team only; the knobs live in a repo on the viewer's own Mac (the relay).
 */
import type { Module } from "../../module.js";
import { TunePage } from "./tune.js";

export const granule: Module = {
  id: "granule",
  name: "Granule",
  icon: "sliders",
  blurb:
    "Tune a part by hand: drag its knobs and watch it change; the agent's changes show with a why.",
  requires: { audience: "team" },
  pages: [
    {
      id: "tune",
      label: "Tune",
      about:
        "A part's story in the middle, its knobs on the right. A drag shows live; letting go saves.",
      Page: TunePage,
      wide: true,
      fill: true,
    },
  ],
};
