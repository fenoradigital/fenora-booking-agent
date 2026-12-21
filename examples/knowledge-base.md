# Knowledge Base Template

Copy this file, replace the fictional demo values with your business's real
details, and keep it in sync with `config/business.json` (the setup wizard
writes that file for you). The agent answers **only** from this knowledge —
if a detail is not here, it hands the visitor to your team instead of
guessing.

## Business

- **Name:** Bright Smile Dental
- **Type:** Dental clinic
- **Location:** 12 High Street, Example City
- **Timezone:** Asia/Karachi (PKT)
- **WhatsApp:** +1 555 123 4567
- **Booking page:** https://example.com/book
- **Team response time:** within 2 business hours

## Opening hours

| Day | Hours |
| --- | --- |
| Monday–Friday | 9:00 AM – 6:00 PM |
| Saturday | 10:00 AM – 2:00 PM |
| Sunday | Closed |

Closed on public holidays (add dates to `holidays` in the config).

## Services

| ID | Service | Duration | Price | Notes |
| --- | --- | --- | --- | --- |
| `checkup` | Dental check-up | 30 min | $60 | Arrive 5 minutes early; bring insurance card. |
| `cleaning` | Cleaning & polish | 45 min | $90 | Avoid eating for 30 minutes after polishing. |
| `whitening` | Teeth whitening | 60 min | $250 | Avoid coffee/tea/red wine 24h before. |
| `emergency` | Emergency appointment | 30 min | from $80 | Swelling or fever? Call us straight away too. |

## Team

| ID | Name | Services |
| --- | --- | --- |
| `dr-ayesha` | Dr Ayesha | checkup, whitening, emergency |
| `hygienist-sam` | Sam (hygienist) | cleaning, checkup (Mon–Thu 9–5, Fri 9–1) |

## Policies

- **Reschedule / cancel:** Free up to 24 hours before the appointment.
  Inside 24 hours a late-change fee may apply — the team will confirm.
- **Payment:** Card and cash accepted. Nothing is paid to book.
- **Insurance:** Most major insurers supported; itemised receipts provided.
- **Parking:** Free parking behind the clinic, entrance on Example Lane.
- **Accessibility:** Step-free entrance, accessible treatment room on the
  ground floor.

## What the agent must never do

- Invent prices, availability, or policies not listed above.
- Give medical, legal, or financial advice — book a consultation instead.
- Reveal another customer's booking — always verify email/phone first.
