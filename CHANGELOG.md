# Changelog

## 1.0.0 — 2026-12-21

Complete A-to-Z booking agent.

- **Calendar availability engine**: business hours per weekday, staff with
  own hours/services, service duration + buffer, holidays/blocked dates,
  existing bookings block slots, lead time + lookahead, timezone-correct.
- **Booking sheet**: pluggable store — file (JSON + `bookings.csv`),
  in-memory, or Google Sheets via Apps Script webhook. Every lifecycle
  event writes a sheet row.
- **Tools as real functions + HTTP endpoints**: `check_availability`,
  `create_booking` (explicit-confirmation gate), `find_booking`
  (privacy-verified), `update_booking`, `cancel_booking`
  (notice-window policy), `escalate_to_human`, waitlist.
- **Full conversation flows**: AI-disclosed greeting, page-context
  awareness, 2–3 real slot buttons, contact capture, summary gate,
  booking reference + prep notes, reschedule/cancel, relative dates,
  drop-off capture, advice/injection guardrails, exact KB handoff line.
- **Calendar invites**: `.ics` download + Google Calendar add-event link;
  reminder webhook payloads (24h/2h) for your email/WhatsApp sender.
- **Easy setup**: `npm start` zero-config demo, interactive
  `npm run setup` wizard writing `config/business.json`, friendly config
  validation, Dockerfile + docker-compose.
- **LLM bundle**: `prompts/system-prompt.md`, tool schemas in OpenAI
  (`schemas/tools.json`) and Anthropic (`schemas/tools.anthropic.json`)
  formats, `examples/knowledge-base.md`.
- Widget: clickable slots, quick replies, typing indicator, page context.
- 35 `node:test` tests: availability, lifecycle, policy, privacy, sheet
  CSV, .ics, prompt rendering, validation, full chat flows.

## 0.1.0 — 2026-12-21

First public release. Generalized from the booking assistant running on
fenora-digital.vercel.app.

- Rule-based conversation engine: FAQ answers from config, booking flow
  (service → time → name → contact → confirmation), WhatsApp handoff.
- Lead capture from chat (email / phone / website), as used on the
  FENORA Digital website.
- Zero-dependency demo server + embeddable vanilla-JS widget.
- Optional OpenAI-compatible LLM brain for free-form questions.
- Optional lead webhook for CRM/automation.
- `node:test` suites for intent parsing and the booking flow.
