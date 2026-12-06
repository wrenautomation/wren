/** Settings for the person signed in: preferences, Wren's look, experiments. */
import type { Module } from "../../module.js";
import { Preferences } from "./Display.js";
import { Experiments } from "./Experiments.js";
import { MyLook } from "./Look.js";

export const settings: Module = {
  id: "settings",
  name: "Settings",
  icon: "sliders",
  blurb: "Theme, text, sidebar, and Wren's colors and type.",
  requires: { audience: "team" },
  pages: [
    {
      id: "preferences",
      label: "Preferences",
      about: "Theme, text, sidebar and keys. Only you see these.",
      Page: Preferences,
    },
    {
      id: "look",
      label: "Colors and type",
      about: "Colors and type in Wren's workspace.",
      Page: MyLook,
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
