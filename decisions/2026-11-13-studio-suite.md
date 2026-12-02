---
title: "Studio: `video_projects` is the spine; script variants live in Vireo"
status: current
date: 2026-11-13
area: Data
replaces: []
replaced_by: []
covers: [packages/db/drizzle/0399_video_projects.sql]
verified: 7afacfa8b
sources: [designs/2026-11-13-studio-suite.md]
---
## Problem

A video needs one row from idea to upload, before any footage exists.

## Options

- A: new `video_projects` (picked).
- B: grow `video_edits`: starts only after filming.
- C: a Vireo subject as spine: Vireo judges, holds no pipeline.
- D: grow `content_ideas`: mixed with text posts.

## Choice

Ranked: one row per video, Vireo stays the judge, nothing waits for filming. The script is parts; a title, hook or CTA under test is a Vireo sample and `chosen` names the winner. Shorts and ads are combos cut from one recording.

## When to switch

Not recorded.
