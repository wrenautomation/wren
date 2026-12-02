---
title: "Routed transport: Gmail API or SMTP/IMAP per sender, from the roster"
status: current
date: 2026-10-04
area: Outside
replaces: []
replaced_by: []
covers: [packages/starling/channels/email/src/send/transport.ts, packages/starling/channels/email/src/send/smtp.ts]
verified: 7afacfa8b
sources: [designs/2026-10-04-mailbox-fleet.md]
---
## Problem

Nine fleet inboxes sit on a vendor's Workspace tenants, where Gmail domain-wide delegation cannot reach.

## Options

Not recorded.

## Choice

`RoutedTransport` picks per sender: Gmail API or nodemailer SMTP plus imapflow IMAP. SMTP sends append the exact MIME to Sent, so reconcile finds it by Message-ID. A socket lost after `DATA` is `TransportAmbiguous`: reconcile looks in Sent, never resends blind. Reads use `BODY.PEEK` and never set `\Seen`. Openers are one `text/plain` part. Each inbox has its own ramp. The digest checks block lists and DNS, and seed sends report placement.

## When to switch

Not recorded.
