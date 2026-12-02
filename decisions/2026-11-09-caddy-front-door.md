---
title: "Caddy front door: TLS, bearer check, failover between worker slots"
status: current
date: 2026-11-09
area: Runtime
replaces: []
replaced_by: []
covers: [deploy/scripts/box-front-door.sh]
verified: 7afacfa8b
sources: [designs/2026-11-09-own-runtime.md]
---
## Problem

One public way in once Restate's ingress was gone, with no lost or doubled call during a deploy.

## Options

- A: slim Caddy, one host block (picked).
- B: Cloudflare Tunnel: no slot failover; 100 s response cap.
- C: TLS in the door: certs and renewals in our process.
- D: door on a Lambda Function URL: long-polls bill Lambda time.

## Choice

`api.wrenautomation.com`: TLS, the bearer (names a grant in `X-Wren-Grant`), `lb_policy first` over blue-green slot doors 9090/9091: active-passive failover on health checks. A POST retries only when Caddy could not connect. Reload, not restart, on a Caddyfile change.

## When to switch

More than one box: put a load balancer in front.
