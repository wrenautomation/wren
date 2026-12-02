---
title: "Self-hosted GitHub runners: persistent services on a free Oracle arm64 box"
status: current
date: 2026-11-10
area: Run
replaces: []
replaced_by: []
covers: [deploy/work-box/box-setup.sh, deploy/work-box/register-runners.sh]
verified: 7afacfa8b
sources: [designs/2026-11-10-work-box.md]
---
## Problem

A private repo pays for hosted CI minutes past 2,000 a month; CI ran ~31 times a day.

## Options

- A: official runner, N persistent systemd services (picked).
- B: ephemeral JIT runners: a GitHub admin token on the box.
- C: runners in containers: docker-in-docker breaks testcontainers.
- D: actions-runner-controller on k3s: a cluster on one box.

## Choice

Oracle Always Free A1 (4 OCPU, 24 GB). `runs-on: vars.WORK_RUNNER || hosted`; pull requests always hosted. An hourly clean removes stale testcontainers; a hook fixes root-owned files. No token that can mint runners on the box.

## When to switch

Oracle reclaims the box, or jobs outgrow 4 cores: unset `WORK_RUNNER` (back to hosted) or apply `terraform/work-aws`.
