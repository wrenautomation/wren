---
title: "Maigret in a box container: username probe, box IP then residential"
status: current
date: 2026-11-30
area: Outside
replaces: []
replaced_by: []
covers: [packages/research/src/username-sites.ts, deploy/scripts/box-username-probe.sh]
verified: 7afacfa8b
sources: [designs/2026-11-30-username-probe.md]
---
## Problem

Find a person's accounts on 45 long-tail sites from one username.

## Options

- Where: A, the EC2 box (picked); B, the VPS (its IP is the mailifier's); C, a Python Lambda; D, the desk; E, our own TypeScript checks.
- Exit: a, box IP only; b, residential always; c, box IP first, residential per site (picked).

## Choice

A loopback Python server runs Maigret as a library in a child process per probe, with our 45-site list (generated from Maigret's db; a change is a reviewed diff). ~4 s and 106 MB peak. A site the box IP loses goes once through the DataImpulse proxy if its canary passed there; capped at 1,000 site checks a day. A hit is a candidate; only a self-link from a known account proves it.

## When to switch

Not recorded.
