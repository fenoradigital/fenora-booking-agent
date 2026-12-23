# Customer Onboarding Playbook — Booking Agent

Step-by-step method to install the booking agent on a customer's website.
Rule number one: **accounts belong to the customer wherever possible.**
FENORA sets everything up, the customer owns the accounts and the data.

Two plans:

| | Monthly (hosted) | Lifetime (installed) |
|---|---|---|
| Price | $249 setup + $69/month | $999 one-time |
| Where agent runs | FENORA hosting | Customer's own hosting/server |
| Customer website | One small script line only | One small script line only |
| Updates/support | Included | Quoted separately |
| Payment stops | Agent politely pauses (licence inactive) | Nothing stops, it is theirs |
| Booking data | Customer's, exportable anytime | Customer's, on their server |

---

## Timeline

- **Day 1 — Demo:** free demo with their business name/agent name, send
  tutorial video, agree plan and price, take intake form (below).
- **Day 2 — Setup:** accounts, config, calendar/sheet, WhatsApp, install
  script on a test page, full test booking together.
- **Day 3 — Live:** script on the real website, final checks, training
  video sent, support channel confirmed.

---

## Step 1 — Intake (take this first, in one message/form)

Send the customer this copy-paste form. Nothing starts without it.

```text
1. Business name:
2. Owner name + owner email (accounts will be made on this email):
3. Website address:
4. Services (name, price, how long each takes):
5. Working hours each day + holidays/days off:
6. Timezone:
7. Business address + phone:
8. Policies: cancellation notice, deposit, late arrival:
9. Languages your customers speak:
10. Agent name you want (e.g. Mia) + brand colours + logo file:
11. Calendar you use (Google Calendar / other / none):
12. WhatsApp number for confirmations/reminders + human handoff:
13. Anything the agent must never say or promise:
```

Also confirm: who approves go-live, and who receives booking alerts.

## Step 2 — Accounts (customer-owned)

Make every account on the **customer's owner email** from intake.
FENORA guides on a call/screen-share; the customer types passwords and
approves phone prompts themselves. **Passwords and API keys are never
sent in chat or email.**

1. **Groq (AI brain, free tier)** — console.groq.com, sign up with
   customer email, create API key at console.groq.com/keys, name it
   `booking-agent`. Key goes straight into hosting env (Step 4), nowhere
   else. Agent works without a key too (rule brain); Groq makes answers
   smarter. Free-tier limits apply; on limit the agent falls back safely.
2. **Google account** (if they don't have one for the business) — for
   Google Calendar + Google Sheet of bookings. Sheet is theirs; FENORA
   gets editor access only while supporting them.
3. **WhatsApp Business** — their business number. Automated confirmation
   + reminders (24h and 2h before) need WhatsApp Business API/provider
   setup; until then the agent prepares ready messages + `wa.me` links.
   Never promise auto-send before the API is actually connected.
4. **Hosting** — Monthly plan: FENORA hosting, nothing for customer to
   manage. Lifetime plan: customer's hosting (Vercel/Railway/Render/VPS
   or Docker), account in customer's name.

## Step 3 — Configure the agent

From intake, fill the business config (`npm run setup` wizard or
`config/business.json`): business name, agent name, services/prices/
duration, hours/holidays/timezone, address/phone, policies, languages,
brand colours/logo, WhatsApp number, human handoff contact, knowledge
base (real answers only — never invent prices, offers or policies).

Monthly plan also set the licence in hosted config:
`licence: { key, plan: "monthly", active: true, expiresAt }`.
Payment missed → `active: false` → agent politely pauses, takes no
bookings, shows human contact. Data is never held hostage.

## Step 4 — Secrets (env vars, secure only)

Set in hosting dashboard / server `.env` only — never in browser code,
git, chat or email:

```text
GROQ_API_KEY=...            (optional brain; model default openai/gpt-oss-20b)
BOOKING_STORE=sheets        (if Google Sheet)
GOOGLE_SHEETS_WEBHOOK_URL=... (their sheet Apps Script URL)
```

Customer pastes their own Groq key into the hosting env screen, or
FENORA does it live on a shared screen and the customer rotates it after.
If a key ever leaks, delete it in Groq console and make a new one.

## Step 5 — Install on the website (one line)

Add before `</body>` on every page (or site-wide footer/template):

```html
<script src="https://your-server/widget.js"
        data-endpoint="https://your-server/api/chat"></script>
```

WordPress/Shopify/Wix: use their "custom code / footer" box, same line.
No redesign, no plugin. Character floats bottom corner, English default,
switches to visitor's language.

## Step 6 — Test together (before go-live)

Run the full flow with the customer watching:

- [ ] Greeting shows business name + agent name + AI disclosure
- [ ] Price/hours/location questions answer correctly
- [ ] Book: service → date → real open times → name → phone →
      summary → confirm → booking reference
- [ ] Booking appears in sheet + calendar invite works
- [ ] Reschedule and cancel work, policy mentioned
- [ ] Full day → next available date offered politely
- [ ] "Talk to a person" → human handoff with summary
- [ ] WhatsApp opt-in asked; confirmation/reminder message correct
- [ ] Mobile + desktop: no overlap, buttons tappable, fast load
- [ ] Wrong/unknown question → honest "I don't know" + human contact,
      never invented price/availability

## Step 7 — Go-live + training

- [ ] Script live on real website, hard-refresh check
- [ ] Send training video: how bookings arrive (sheet/calendar/WhatsApp),
      how to block holidays, how to ask FENORA for changes
- [ ] Confirm support channel (WhatsApp/email) + response expectation
- [ ] First-week check: FENORA reviews bookings daily, fixes wording

## Security & privacy (tell the customer plainly)

- Customer owns all accounts and booking data; export anytime (CSV/Sheet).
- Agent discloses it is an AI assistant; never claims to be human.
- Only booking-necessary details collected; other customers' data never
  shared; reminders only with opt-in, no spam.
- Keys live in server env only; FENORA access removed on request or at
  end of support. Lifetime customers can rotate every key after handover.
- Booking confirmation only after the system confirms — never fake.

## Support after live

- Monthly: hosting, updates, language/knowledge changes, monitoring
  included. Invoice monthly; pause after missed payment with notice.
- Lifetime: agent is theirs; changes/updates quoted per job.
- Any price/hours/service change: customer messages FENORA, updated
  same day where possible, re-test one booking after each change.
