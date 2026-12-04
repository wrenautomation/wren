/**
 * Canon: William's second brain, read from prod's index of the Canon repo
 * (designs/2026-11-12-canon-references.md). Wren's team only. Read only: edits stay in Canon.
 */
import type { Module } from "../../module.js";
import { CANON_ROOT, rootPage } from "../explorer/page.js";
import { OutliersPage } from "./outliers.js";
import { TopicPage } from "./topic.js";

export const canon: Module = {
  id: "canon",
  name: "Canon",
  icon: "canon",
  blurb:
    "The second brain: every topic's guide, rules, skill and notes, every record, every reference.",
  requires: { audience: "team" },
  pages: [
    {
      id: "library",
      label: "Library",
      about:
        "Canon as one tree to walk, list or find in: topics, their rule sets and lines, references, records and files.",
      Page: rootPage(CANON_ROOT),
      wide: true,
      // the Explorer's frame runs to the window's foot
      fill: true,
    },
    {
      id: "outliers",
      label: "Outliers",
      about:
        "Posts of tracked creators that beat their own usual draw; select posts to save them to Canon.",
      Page: OutliersPage,
      wide: true,
    },
    {
      id: "topic",
      label: "Topic",
      // the old address: on to the topic whole in Library
      about: "One topic whole: guide, rule sets, his notes, skill, sources and files.",
      Page: TopicPage,
      hidden: true,
      lights: "library",
    },
  ],
};
