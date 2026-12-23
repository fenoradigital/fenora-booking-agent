# fenora-booking-agent

A complete, embeddable **booking AI agent** for small business websites —
dental clinics, law firms, salons, trades, agencies. It answers questions,
shows **real open times from your calendar rules**, books / reschedules /
cancels appointments inside the chat, writes every booking to a **sheet**
(CSV or Google Sheets), sends calendar invites, and hands off to WhatsApp
or your team when a human is needed.

This repo is more than a prompt: it is the **prompt + tool schemas +
working agent + calendar/sheet engine**, generalized from the assistant
running on [fenoradigital.com](https://fenoradigital.com)
by **FENORA Digital** — *Be found first.*

**No API key needed.** The built-in rule-based brain runs the full booking
flow offline. Optionally plug in any OpenAI-compatible LLM for free-form
questions. Zero dependencies, Node 18+.

---

## White-label: your name, your colours, your business

This agent is a product you install on **any** business website — dental
clinic, law firm, salon, repair shop. Each customer gets their own
identity from config, nothing is locked to FENORA:

```json
{
  "agentName": "Mia",
  "businessName": "Bright Smile Dental",
  "brand": { "primaryColor": "#0e6b5e", "accentColor": "#d4af37", "logoUrl": "" },
  "defaultLanguage": "en",
  "supportedLanguages": ["en", "ur", "es", "ru", "ar"]
}
```

The character introduces itself as *"Hi! I'm Mia, your Bright Smile
Dental helping agent (AI assistant)"* — in the visitor's language.
Services, prices, hours, staff, knowledge base and policies all come
from that customer's config, so the brain only ever answers with their
facts. The widget also accepts `data-agent-name`, `data-business-name`
and `data-primary-color` attributes for instant per-site branding.
(FENORA's own website demo calls its agent "Feno" — just an example.)

## ⚡ 5-minute setup

**For non-developers:** if you can open a terminal and copy-paste three
commands, you can run this. No coding, no accounts, no API keys.

```bash
git clone https://github.com/fenoradigital/fenora-booking-agent.git
cd fenora-booking-agent
npm start
```

Open the link it prints (http://localhost:3000), tap **💬 Book / Ask**,
and try *"Book an appointment"* — or *"Assalam-o-Alaikum"*, *"Hola"*,
*"Здравствуйте"* and watch it answer in that language. That is the demo business — a fictional
dental clinic.

**Make it yours** (2 minutes, plain questions, no code):

```bash
npm run setup   # asks your business name, hours, services, WhatsApp…
npm start       # now it runs YOUR business
```

Bookings land in `data/bookings.csv` — open it in Excel or Google Sheets.

### Add it to your website (one script tag)

```html
<script src="https://your-server/widget.js"
        data-endpoint="https://your-server/api/chat"></script>
```

That is the whole integration. The widget shows clickable time-slot
buttons, quick replies, a typing indicator, and tells the agent which page
the visitor is on (so `/services/cleaning` visitors get cleaning times).

### Deploy with Docker (one command)

```bash
docker compose up -d        # → http://localhost:3000
```

Bookings persist in a Docker volume. Set env vars in `docker-compose.yml`.

---

## Features

- **Real calendar availability** — business hours per weekday, staff
  members with their own hours and services, service duration + buffer,
  holidays/blocked dates, existing bookings block slots, lead time and
  lookahead window, all timezone-correct (DST included).
- **Booking sheet** — every create / reschedule / cancel / waitlist /
  escalation / lead writes one row. Default: `data/bookings.csv`.
  Or Google Sheets (below), or in-memory for tests.
- **Speaks the visitor's language** — greets each country in its own
  way: Pakistan → *Assalam-o-Alaikum* (Roman Urdu), UK/US → *Hello*,
  India → *Namaste* (Hindi/Hinglish), Spain → *Hola*, Russia → Russian, plus Arabic. The whole booking flow
  (slots, contact, confirmation, reschedule/cancel, handoff) localizes,
  and if the visitor switches language mid-chat, the agent switches too.
  Configure with `defaultLanguage` + `supportedLanguages` in config.
- **Full conversation flows** — AI-disclosed greeting, discovery,
  service → time preference → **2–3 real slots** → name/email/phone →
  **confirmation-summary gate** (nothing books without an explicit "yes")
  → booking reference + prep notes.
- **Reschedule & cancel** — find by email/phone/reference, privacy
  verification before details are shown, notice-window policy explained
  before late changes.
- **Calendar invites** — `.ics` download and one-click Google Calendar
  link per booking; reminder webhook payloads (24h + 2h) for your email /
  WhatsApp sender.
- **Guardrails** — answers only from your knowledge base (never invents
  prices/availability), exact handoff line for unknown questions, no
  medical/legal/financial advice, prompt-injection resistance, drop-off
  capture, waitlist when fully booked, human escalation with summary.
- **LLM-ready** — system prompt with template variables
  (`prompts/system-prompt.md`), tool schemas for OpenAI
  (`schemas/tools.json`) and Anthropic (`schemas/tools.anthropic.json`),
  knowledge-base template (`examples/knowledge-base.md`).
- **Smarter brain** — intent detection (price, hours, location, services,
  policies, parking, payment, insurance), typo tolerance ("apointment",
  "tomorow", "cleening"), and multi-detail extraction: name + email +
  phone + service + date in ONE message are all remembered, one question
  at a time, never re-asking what was already answered.
- **WhatsApp opt-in in chat** — after the phone number, the agent asks
  permission for WhatsApp confirmation + reminders (24h + 2h). Stored on
  the booking and in the sheet (`whatsappOptIn` column).
- **Human receptionist brain** — reacts to the customer's actual words,
  one question at a time, capacity question, service list first,
  step-by-step capture (name → email → service), remembers every detail
  given, never re-asks, and never-confirm/handoff rules: real slots
  first, otherwise 2–3 preferred times read back for the front desk to
  confirm; changes/cancellations hand off at once.
- **Morning / afternoon / evening grouping** — after a day is chosen the
  chat asks which part of the day suits, then shows that part's real
  open times. `groupSlots()` exposes the same grouping via the API.
- **Dual-timezone labels** — set `displayTimezones` (e.g. Europe/London
  + America/New_York) and slots read "Wed 23 Dec, 9:00 AM London /
  4:00 AM New York", DST handled by Intl.
- **Email notifications** — confirmation, owner alert, 24h + 2h
  reminders, post-visit review request and no-show recovery drafts are
  stored as records on every booking and emailed when a provider is
  configured (`RESEND_API_KEY` + `NOTIFY_FROM` env). Branded HTML
  template with config-driven signature. `POST /api/reminders/run`
  (cron-secret auth) sends due records; without provider env it is a
  safe no-op — nothing is ever claimed sent.
- **Signed manage link** — confirmation email can carry a
  reschedule/cancel link (`manageBaseUrl` config + `BOOKING_SECRET`
  env, HMAC token). `GET/POST /api/booking/manage?token=…`.
- **Waitlist slot-fill** — cancelling offers the freed slot to the
  earliest matching waitlist entry (record + owner alert) automatically.
- **Owner weekly counts** — `GET /api/owner/stats`: bookings, leads,
  waitlist, after-hours captures, queued/sent notifications.
- **Voice** — mic input via browser speech recognition where supported
  (typing fallback), natural voice replies via Groq Orpheus
  (`POST /api/voice`, `GROQ_API_KEY` + optional `GROQ_VOICE`, free tier
  ~100 replies/day, terms must be accepted in your Groq console) with
  automatic browser-TTS fallback (natural-voice preference, calm rate).
- **Black-white premium widget** by default (`#111111` + white, gold
  accent), white-label per customer via `brand` / data attributes.
- **Licence / hosted plans** — `licence: { key, plan, active, expiresAt }`
  in the hosted config; inactive/expired politely pauses booking.
  See `examples/hosted-widget.html`.
- **Easy setup** — zero-config demo, interactive wizard, friendly config
  validation ("what's wrong + how to fix"), Docker.

```
Visitor ── widget.js ──▶ POST /api/chat ──▶ agent (rules / optional LLM)
                                              │  tools
              ┌───────────────────────────────┼────────────────────────┐
              ▼                               ▼                        ▼
     availability engine              booking store ("sheet")    webhooks
     hours × staff × buffers          CSV / JSON / Google Sheets  leads,
     holidays × existing bookings     every event = one row       escalations,
                                                                  reminders
```

## How it works

| Piece | File |
| --- | --- |
| Conversation engine (flows + guardrails) | `src/agent.js` |
| Language detection + localized strings (en/ur/es/ru/ar) | `src/i18n.js` |
| Tools: availability / create / find / update / cancel / escalate | `src/tools.js` |
| Calendar availability engine | `src/availability.js` |
| Booking sheet stores (file / memory / Google Sheets) | `src/store.js` |
| `.ics` invites, Google Calendar link, reminder payloads | `src/calendar.js` |
| System prompt + renderer | `src/prompt.js`, `prompts/system-prompt.md` |
| Business config + validation + wizard output | `src/config.js`, `config/business.json` |
| Server + HTTP tool endpoints | `src/server.js` |
| Embeddable widget | `public/widget.js` |

HTTP endpoints: `POST /api/chat`, `GET /api/availability`,
`POST /api/bookings`, `GET /api/bookings/find`,
`PATCH /api/bookings/:reference`, `POST /api/bookings/:reference/cancel`,
`GET /api/bookings/:reference/ics?verify=…`, `POST /api/escalate`,
`POST /api/waitlist`, `POST /api/reminders/run` (cron),
`GET /api/owner/stats`, `GET/POST /api/booking/manage?token=…`,
`POST /api/voice`.

## Configuration

`npm run setup` writes `config/business.json`. Edit it any time — services
(id, name, price, `durationMinutes`, `bufferMinutes`, keywords, prep
notes), staff, hours, holidays, notice window, knowledge base. On start,
the server validates the config and prints friendly fix-it messages
instead of crashing. See `examples/knowledge-base.md` for the same details
in human-readable form.

### Required template variables (system prompt)

`prompts/system-prompt.md` uses these placeholders; `renderSystemPrompt()`
fills them from your config automatically.

| Variable | Meaning | Example |
| --- | --- | --- |
| `{{BUSINESS_NAME}}` | Your business name | Bright Smile Dental |
| `{{BUSINESS_TYPE}}` | What kind of business | dental clinic |
| `{{CITY_OR_TIMEZONE}}` | City + timezone | Example City (Asia/Karachi) |
| `{{CURRENT_DATE}}` | Today's date (relative-date maths) | 2026-12-21 |
| `{{CURRENT_PAGE_URL}}` | Page the visitor is on | /services/cleaning |
| `{{NOTICE_WINDOW}}` | Reschedule/cancel policy window | 24 hours |
| `{{LOOKAHEAD_DAYS}}` | How far ahead slots are offered | 14 |
| `{{BOOKING_URL}}` | Self-booking fallback link | https://example.com/book |
| `{{RESPONSE_SLA}}` | Human follow-up promise | 2 business hours |
| `{{KNOWLEDGE_BASE}}` | Services, hours, policies (rendered) | — |

## Google Sheets setup (optional)

Want bookings in a Google Sheet instead of a CSV? Two minutes, no API keys:

1. Create a Google Sheet. Open **Extensions → Apps Script** and paste:

```js
function doPost(e) {
  const { columns, row } = JSON.parse(e.postData.contents);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0) sheet.appendRow(columns);
  sheet.appendRow(columns.map((c) => row[c] ?? ''));
  return ContentService.createTextOutput('ok');
}
```

2. **Deploy → New deployment → Web app**, execute as *you*, access *anyone*.
   Copy the web-app URL.
3. Set env: `BOOKING_STORE=sheets` and
   `GOOGLE_SHEETS_WEBHOOK_URL=<that URL>`, then `npm start`.

Every booking event now appends a row to your sheet. (Availability is kept
in memory in this mode — for multi-instance production, see below.)

## Google Calendar (optional)

Out of the box, customers get an `.ics` file and a Google Calendar
add-event link — no setup. To also write events into a shared business
calendar, use a Google service account: create one in Google Cloud, share
your calendar with its email, and in your own deployment call the Calendar
API `events.insert` from the `booking_created` webhook
(`LEAD_WEBHOOK_URL`) — the payload already contains start/end/reference.
Credentials belong in env vars, never in this repo.

## Reminders (optional)

Set `REMINDER_WEBHOOK_URL` and every booking POSTs a schedule payload to
your WhatsApp sender, Zapier, Make, or n8n. The payload includes a ready
WhatsApp confirmation message, a `wa.me` link, and reminder messages
(default **24h + 2h before**, configurable via
`reminders.whatsapp.timingsHours` in your config).

Honest limits: automated WhatsApp sending needs your own **WhatsApp
Business API / provider account** connected to that webhook — this project
prepares the messages and schedule, it never fakes sending. Messages go
only to customers who **opted in** at booking time
(`whatsappOptIn: true`). No spam, ever.

## Optional Groq brain (recommended, free tier)

The agent works with no key at all. For smarter free-form answers, add
Groq (fast, OpenAI-compatible, generous free tier):

1. Create a free account at <https://console.groq.com> and make an API
   key at <https://console.groq.com/keys>.
2. Put the key in your server environment ONLY — a local `.env` file or
   your hosting dashboard (Vercel/Railway/Render env vars):
   `GROQ_API_KEY=...` and optionally `GROQ_MODEL=openai/gpt-oss-20b`
   (the default, verified on the FENORA Groq account; model availability
   can vary by account, so check your Groq console if you change it).
3. Restart the server. Startup logs `Brain: Groq (...) + rules fallback`.

**Never** put the key in browser/widget code, chat, or git. Groq only
answers questions from your business knowledge — booking actions still go
through the deterministic tools and the confirmation gate, so it cannot
invent availability, prices, or a confirmed booking. On rate limit,
timeout or error the agent silently falls back to the rule brain. Free
tier limits change over time; check your Groq console for current
requests/tokens-per-minute caps — the built-in cap is 20 calls/minute.

## Optional LLM brain (any provider)

Set `LLM_API_KEY` (any OpenAI-compatible endpoint; `LLM_BASE_URL`,
`LLM_MODEL` optional). The LLM receives the rendered system prompt and
answers free-form questions; booking actions still go through the guarded
tools, so it cannot invent slots or confirmations. The tool schemas in
`schemas/` let you wire the same tools into your own OpenAI/Anthropic
agent instead.

## FAQ — common setup mistakes

- **"Port already in use"** — something else is on port 3000. Run
  `PORT=3001 npm start`.
- **Slots show the wrong time** — your timezone is wrong. Use an IANA name
  (`Asia/Karachi`, `Europe/London`), not `PKT`/`GMT+5`. Re-run
  `npm run setup`.
- **No slots at all** — check opening hours (Sunday closed by default),
  holidays, and that the service duration fits inside a working day.
- **WhatsApp button opens the wrong chat** — `whatsappNumber` must be
  digits with country code, no `+` or spaces.
- **Config edited but nothing changed** — restart `npm start`; config is
  read on boot. Validation messages on startup tell you what to fix.
- **Bookings disappeared after restart (Docker)** — use the provided
  `docker-compose.yml` volume, or set `BOOKING_STORE=sheets`.

## Honest limits

- **Phone answering is a paid add-on.** This agent is chat-first. An AI
  that picks up the business phone number needs a telephony provider
  (per-minute usage on the business's own account) — not included.
- **WhatsApp automation is a paid add-on.** Messages are prepared and
  scheduled here; automated sending needs the business's own WhatsApp
  Business API / provider account and customer opt-in.
- **Email needs a provider.** Without `RESEND_API_KEY` + `NOTIFY_FROM`
  env, confirmations/reminders are stored records only, never sent.
- **Reminders need a scheduler.** Call `POST /api/reminders/run` hourly
  from cron/your host; the agent does not run background timers itself.
- **Google Calendar two-way sync** is not built in (needs the client's
  OAuth); customers get `.ics` + Google Calendar link, and the webhook
  payload can drive your own calendar writer.

## Production notes

- Put the server behind HTTPS (any reverse proxy / PaaS). The built-in
  rate limit is demo-grade.
- File store is single-instance. For multiple instances, implement the
  store interface (`src/store.js`) over Postgres/Supabase — the tools and
  agent do not change.
- Keep secrets in env vars. `config/business.json` and `data/` are
  git-ignored by default.

## Tests

```bash
npm test   # 69 tests: availability, lifecycle, policy, privacy, sheet,
           # .ics, prompt rendering, validation, full chat flows
```

## Contributing

Issues and pull requests welcome. Keep the core zero-dependency, add a
test for every behaviour change, and never commit real business data,
keys, or customer details — demo data stays fictional.

## License

MIT — see [LICENSE](LICENSE). Built by
[FENORA Digital](https://fenoradigital.com) — *Be found first.*
