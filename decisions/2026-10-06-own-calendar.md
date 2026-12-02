---
title: "Booking: own calendar on Postgres slots plus Google Calendar events"
status: current
date: 2026-10-06
area: Outside
replaces: []
replaced_by: []
covers: [packages/calendar/src/book.ts, packages/calendar/src/slots.ts, packages/calendar/src/google.ts]
verified: 7afacfa8b
sources: [designs/2026-10-06-calendar.md]
---
## Problem

Cal.com sat between a lead and a call: a webhook, dropped UTM fields, its branding.

## Options

- Cal.com (was).
- Own booking (picked): rows in our tables, sold to clients too.

## Choice

Schema `calendar`. A claim takes a slot under a partial unique index `(calendar, start)`, so two people cannot book one slot. The Google event (with Meet) is made after the row; a Google failure never undoes a booking. Mirrored into `call_bookings`. Manage links are signed from the existing export key. Free/busy from Google Calendar.

## When to switch

Round robin or team calendars: when a client has more than one closer.
