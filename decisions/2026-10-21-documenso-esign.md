---
title: "E-sign: self-hosted Documenso seals PDFs; the typed-name flow stays"
status: current
date: 2026-10-21
area: Outside
replaces: []
replaced_by: []
covers: [packages/documents/src/service.ts]
verified: 7afacfa8b
sources: [designs/2026-10-21-esign-and-newsletter.md]
---
## Problem

Contracts need tamper evidence and an audit certificate that hold under ESIGN and UETA.

## Options

- Seal PDFs ourselves: William said not to build it.
- Documenso, self-hosted, unmodified, over HTTP (picked; AGPL).

## Choice

A document's `signing` is `own` (typed name) or `sealed`. Sealed sends make a Documenso envelope; Wren mails the link. Webhooks reach the phone Worker (constant-time secret check), keyed per event. On completed, the sealed PDF, certificate and audit log go to S3 with the PDF's SHA-256. Off unless `WREN_DOCUMENSO_URL` is set; it does not fit on the box.

## When to switch

A PDF reader must show a trusted signer: buy a certificate (his money).
