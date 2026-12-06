/** Settings for the person signed in: preferences (Wren's colors among them), experiments. */
import type { Module } from "../../module.js";
import { Preferences } from "./Display.js";
import { Experiments } from "./Experiments.js";

export const settings: Module = {
  id: "settings",
  name: "Settings",
  icon: "sliders",
  blurb: "Theme, colors, text and sidebar.",
  requires: { audience: "team" },
  pages: [
    {
      id: "preferences",
      label: "Preferences",
      about: "Theme, colors, layout and keys. Only you see these.",
      Page: Preferences,
    },
    {
      id: "experiments",
      label: "Experiments",
      about: "Layout directions to look at, not live.",
      Page: Experiments,
      wide: true,
    },
  ],
};
