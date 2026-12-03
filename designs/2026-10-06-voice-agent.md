# Voice agent: one interface, our own pipeline

2026-10-06. William: "voice agent scaffolding should be built but defer setup. universal
interface for the input output. considering creating our own hosted infra for that to remove
latency issues that current market solutions have."

Replaces the end-goal call "buy the voice (Retell, Vapi)": we build the interface and the
loop, and any vendor becomes one adapter behind it.

## Answer first

- **Build now:** the interface, the call loop, the agent's tools, fakes for every piece, a typed
  and a browser test call in the portal, and per-stage latency on every turn. $0.
- **Deferred to his yes:** vendor accounts and keys, a voice-enabled number, live calls, any GPU.
- **Self-hosting:** most of the delay in hosted platforms comes from hops between vendors in
  different places and from waiting on each stage to finish before the next starts. Running our
  own loop in one process, near the phone network's media, with every stage streaming, fixes
  that with no GPU. Running our own speech and language models on GPUs is a later step, only
  if the measured numbers say the vendors' models are the slow part. A GPU running all day is
  money, so it's his call.

## The interface

A call is a session: a transport carries the caller in and our voice out; three stages sit in
between. Each is an interface with a fake and, later, real adapters.

| Piece | In | Out | Adapters |
|---|---|---|---|
| `Transport` | the caller's audio frames, or text turns; start, keypad, hang-up | our audio or text; clear (barge-in), transfer, hang-up | fake, text (portal), browser (mic and speaker), Telnyx media stream (written, unconfigured) |
| `Ears` | audio frames | partial and final words, with end of turn | fake; vendors at setup |
| `Brain` | the transcript so far, the lead's context, tools | streamed reply and tool calls | `@wren/llm` (already swappable, Claude Code for tests at $0) |
| `Mouth` | text, a sentence at a time | audio frames | fake; vendors at setup |
| `Hosted` | the agent definition | a whole call through a vendor (Retell, Vapi) | optional, for comparison only |

A transport that carries text (the portal's typed call, or the browser's own speech in and out)
skips Ears and Mouth. The same agent runs on every pipeline.

**The agent** is a Shop part's settings: first line, prompt, voice, tools, turn rules (how long
a pause ends a turn, whether the caller can interrupt), hours, and transfer number. Tools: look
up the lead, offer times and book on our calendar (`2026-10-06-calendar.md`), transfer to
William, take a message, end the call.

**Output:** the transcript and outcome go into the lead's thread; a booking goes through
`CallBookings`; the recording goes to S3 like screenshots; latency per stage per turn goes to a
`voice_turns` table.

## Latency

Each turn is timed by stage: end of speech, words final, first reply token, first audio out,
and audio reaching the caller. The Voice app shows p50 and p95 per stage, per pipeline, so
pipelines are compared on numbers.

How the loop stays fast:

- Everything streams.
- The brain starts on a likely final transcript and drops the answer if the caller keeps going.
- The first sentence goes to the mouth before the reply ends.
- Barge-in clears our audio at once.
- Filler lines are cached as audio.

The loop is a long-lived process holding the call's socket, so it can't run on Lambda. It runs
on the box (us-east-1) beside Restate, as a box service. A bigger or second box, nearer the
media, if the numbers ask for it.

## Rules the code enforces

- An AI voice counts as an artificial voice under the TCPA (FCC, 2024). Outbound AI calls go
  only to a number with prior express written consent saved in `phone_consents` (a form that
  says so); otherwise the call is refused in code. Inbound calls and test calls are fine.
- The agent says it's an AI assistant in its first line, and asks before recording where the
  state needs both sides' consent.
- Quiet hours and suppressions from the phone channel apply to every outbound call.
- Nothing dials out without his yes per agent.

Checks before live calls (Canon source web-reddit-com-r-ai-agents-s-rulztkdcpb, 12-03; not built yet):

- Reg F, for a debt-type call: at most 7 calls to one person in 7 days, and none for 7 days
  after a live talk.
- `mayDial` runs the check before the dial, never after.
- "Stop calling me" (or any opt-out) sets the do-not-call flag and ends the workflow.
- Track per agent: connects, transfers, opt-outs, cost per outcome.
- End the turn with a turn-taking model, not plain VAD silence.

## Portal

A Voice app with these pages:

- **Agents:** settings and tools.
- **Test call:** typed, or spoken through the browser at $0.
- **Calls:** empty until setup, each one with its transcript, recording and outcome.
- **Latency:** per stage.

Its Shop part reads "In development" until setup.

## Build order

1. Interfaces, fakes, the session loop with barge-in and turn timing, `voice_turns`. Tests on
   fakes.
2. The agent as a Shop part, its tools against our calendar and the lead's thread, the portal's
   typed test call.
3. Browser test call (the browser's speech in and out), and the Telnyx media-stream transport
   written against its docs and left unconfigured.
4. Setup, on his yes: pick ears and mouth vendors by measured latency, a voice number, consent
   wording on forms, live calls, then speed to lead dials with it.

## Decision log

- 2026-10-06: William asked for the scaffold now, setup deferred, and our own infra over market
  platforms. Building steps 1 to 3.
- 2026-10-06: Steps 1 to 3 built in `packages/voice`, the box service `deploy/voice` (not
  installed) and the portal's Voice app (Wren's team only).
  - The core is isomorphic: the portal's test call runs the real loop in the browser on fakes
    and a rule-based brain, then saves it through `VoiceConsole.saveTest`. Calls and Latency
    read tests and real calls alike.
  - The brain starts on each final transcript and holds the answer until the pause ends the
    turn; more words drop it. `voice_turns` keeps five stage times per turn: words final, turn
    over, first token, first audio, heard. All are ms after the caller stopped.
  - `placeCall` is the only way to dial, and runs `mayDial` first: the agent's `outbound` yes,
    written consent that names an AI voice, no phone suppression, the SMS channel's quiet hours.
  - The agent lives in `wren_settings` and is edited in Loops > Settings. A planned part may now
    provide services, records and apps, but no loops (`components.test.ts`).
  - Left for setup: booking through `calendarIn` claims the slot and mirrors it to
    `call_bookings`, but doesn't create the Google event or send the booker's email.
    Messages stay on `voice_calls.message`, not the lead's SMS thread. `LlmBrain` waits for the
    whole reply, since `@wren/llm` doesn't stream. No recording to S3. Area codes don't map to
    states yet, so a recording agent asks every caller. The box's busy times fail closed.
    Telnyx play time is estimated (8 kB/s); `mark` events aren't used.
