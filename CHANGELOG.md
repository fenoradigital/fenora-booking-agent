# Changelog

## 1.3.0 — 2026-12-23

Ported from the live FENORA website receptionist, adapted to this repo:

- **Human receptionist prompt rules**: react to the customer's words,
  capacity question, service list first, step-by-step capture
  (name → email → service), remember given details, never-confirm /
  handoff rules (real slots first, 2–3 preferred times read back,
  changes hand off at once, stop-messaging honoured).
- **Morning/afternoon/evening slot grouping** in chat + `groupSlots()`.
- **Dual-timezone slot labels** via `displayTimezones` config
  (e.g. London / New York, DST-correct).
- **Email notifications** (`src/notify.js`): confirmation, owner alert,
  24h + 2h reminders, review request, no-show recovery — stored records
  always, emailed only with `RESEND_API_KEY` + `NOTIFY_FROM`; branded
  HTML template with config signature; `POST /api/reminders/run` runner
  (cron-secret auth, safe no-op without provider).
- **Signed reschedule/cancel manage link** (`src/manage.js`, HMAC
  `BOOKING_SECRET`) + `/api/booking/manage` endpoint.
- **Waitlist slot-fill**: cancellation offers the freed slot to the
  earliest matching waitlist entry.
- **Owner weekly counts** (`owner_stats` tool + `GET /api/owner/stats`).
- **Natural voice replies**: `POST /api/voice` (Groq Orpheus, env key)
  with browser-TTS fallback; mic input already shipped in 1.2.0.
- 69 tests pass (9 new). Honest limits documented: phone answering and
  WhatsApp API are paid add-ons; email needs provider env; reminders
  need an external scheduler.

## 1.2.1 — 2026-12-21

- **Groq default model fixed**: `openai/gpt-oss-20b` (verified working
  on the FENORA Groq account). The previous default,
  `llama-3.1-8b-instant`, is not available on that account and returned
  404. `GROQ_MODEL` still overrides it.
- **Generous `max_tokens` (1024)** for Groq replies, so reasoning-model
  tokens do not crowd out the visible answer.

## 1.2.0 — 2026-12-21

Smarter brain, Hindi/Hinglish, WhatsApp opt-in, licence pause, voice,
optional Groq brain. 60 tests pass.

- **Intent + typo tolerance**: price/hours/location/services/policies/
  parking/payment/accessibility answered from config; insurance hands
  off when not in the knowledge base (never guesses). Fuzzy matching
  understands "apointment", "tomorow", "cleening", "prise".
- **Multi-detail extraction**: name + email + phone + service + date in
  one message are all captured; contact flow asks ONE question at a
  time (name → phone → email, skippable) and never repeats a question.
- **Hindi/Hinglish** (`hi`): Namaste greeting, Devanagari detection,
  full booking flow; switch mid-chat like every language.
- **WhatsApp opt-in step** in chat before the summary; stored on the
  booking + sheet column; confirmation/reminder plan uses it.
- **Licence/hosted readiness**: `licence {key, plan, active, expiresAt}`
  config; inactive/expired agents politely pause instead of booking.
  `examples/hosted-widget.html` one-script hosted embed. Honest limit:
  the key is checked in your hosted deployment config — verify it
  server-side in your billing system, never trust the browser.
- **Widget**: black-white premium default theme, logo support, voice
  replies toggle (browser TTS in chat language) + mic input (speech
  recognition where supported, graceful typing fallback). Fixed the
  default primary colour bug.
- **Optional Groq brain** (`src/groq.js`): `GROQ_API_KEY` +
  `GROQ_MODEL` (default `llama-3.1-8b-instant`), server-side only,
  canonical system prompt + hard guardrails, rate limit + input caps,
  silent fallback to the rule/KB brain on missing key/429/timeout/error.
  Booking actions remain deterministic tools + confirmation gate.
  Mocked-fetch tests, no real key anywhere.

## Unreleased
- WhatsApp confirmation + reminder plan: configurable timings (default
  24h + 2h), opt-in required, ready message text + wa.me link in the
  reminder webhook payload. Automated sending still needs the business's
  own WhatsApp Business API/provider — never faked.
- Licence/hosted model documented for monthly plans (hosted widget +
  licence key check is the product architecture to build before the first
  monthly sale; not yet enforced in this repo).

## Unreleased

- **White-label identity**: `agentName` + `brand` (primary/accent
  colours, logo URL, character) in config. The agent introduces itself
  with the customer's chosen name and business — "Hi! I'm Mia, your
  Bright Smile Dental helping agent" — in all five languages. Widget
  accepts `data-agent-name` / `data-business-name` /
  `data-primary-color`; chat API returns `agentName` + `brand`.
  48 tests.

## 1.1.0 — 2026-12-21

Multilingual booking agent — speaks the visitor's language.

- **Language detection** (`src/i18n.js`): script-first (Cyrillic →
  Russian, Arabic script → Urdu/Arabic), then greetings/common words for
  Roman Urdu, Spanish and English. Switching language mid-chat switches
  the agent; short answers ("yes", "1", an email) keep the current one.
- **Localized core flow** in English, Roman Urdu, Spanish, Russian and
  Arabic: AI-disclosed greeting (Assalam-o-Alaikum / Hello / Hola /
  Здравствуйте / مرحباً), service ask, real slots with localized date
  labels, name/email/phone, confirmation gate, booked + reference,
  reschedule/cancel, waitlist, human handoff and errors. Quick-reply
  buttons localize too, and yes/no, booking, cancel and relative dates
  ("kal subah", "mañana por la mañana", "завтра утром", "غداً صباحاً")
  are understood in each language. Arabic renders right-to-left.
- **Config**: `defaultLanguage` + `supportedLanguages`; business data
  (service names, prices, policies) stays in the owner's language.
- System prompt gained a LANGUAGE section; 12 new tests (47 total).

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
