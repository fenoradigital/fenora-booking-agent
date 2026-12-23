/**
 * Zero-dependency server: demo page, embeddable widget, chat API and the
 * booking tools as HTTP endpoints.
 *
 *   npm start → http://localhost:3000
 *
 * Endpoints:
 *   GET    /                              demo page
 *   GET    /widget.js                     embeddable widget
 *   POST   /api/chat                      { sessionId?, message, currentPageUrl? }
 *   GET    /api/availability?service_id=&from=&to=&staff_id=
 *   POST   /api/bookings                  create_booking body (confirmed:true required)
 *   GET    /api/bookings/find?identifier=&verify=
 *   PATCH  /api/bookings/:reference       { new_datetime, acknowledge_late_policy? }
 *   POST   /api/bookings/:reference/cancel { reason?, acknowledge_late_policy? }
 *   GET    /api/bookings/:reference/ics?verify=email-or-phone
 *   POST   /api/escalate                  { summary, visitor_email_or_phone }
 *
 * Env (see .env.example): LLM_*, BOOKING_STORE=file|memory|sheets,
 * GOOGLE_SHEETS_WEBHOOK_URL, LEAD/ESCALATION/REMINDER_WEBHOOK_URL.
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createAgent } from './agent.js';
import { envSettings, loadBusinessConfig } from './config.js';
import { createStore } from './store.js';
import { createTools, ToolError } from './tools.js';
import { renderSystemPrompt } from './prompt.js';
import { createGroqBrain } from './groq.js';
import { icsForBooking } from './calendar.js';
import { runDueNotifications } from './notify.js';
import { verifyManageToken } from './manage.js';
import { groupSlots } from './availability.js';

const settings = envSettings();
const here = dirname(fileURLToPath(import.meta.url));
const { config, problems, source } = await loadBusinessConfig();
if (problems.length) {
  console.log('⚠️  A few config things to fix (the agent still starts):');
  for (const problem of problems) console.log(`   • ${problem}`);
}
const store = await createStore(settings);

async function postWebhook(url, payload, label) {
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error(`[${label} webhook failed]`, err.message);
  }
}

/** Fan lifecycle events out to the configured webhooks (never fakes sends). */
async function notify(event) {
  console.log('[event]', event.type, event.booking?.reference || '');
  await postWebhook(settings.leadWebhookUrl, event, 'lead');
  if (event.type === 'escalation') await postWebhook(settings.escalationWebhookUrl, event, 'escalation');
  if (event.reminder) await postWebhook(settings.reminderWebhookUrl, event.reminder, 'reminder');
}

const tools = createTools({ config, store, notify });

/** Optional LLM brain; receives the full rendered system prompt. */
async function llm(message, history, cfg, context) {
  if (!settings.llmApiKey) return null;
  const res = await fetch(`${settings.llmBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.llmApiKey}`,
    },
    body: JSON.stringify({
      model: settings.llmModel,
      messages: [
        { role: 'system', content: renderSystemPrompt(cfg, context) },
        ...history.map((m) => ({ role: m.role, content: m.text })),
      ],
      max_tokens: 300,
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || null;
}

const groqBrain = createGroqBrain({ apiKey: settings.groqApiKey, model: settings.groqModel });
const agent = createAgent(config, { store, tools, notify, llm: groqBrain || (settings.llmApiKey ? llm : null) });
const sessions = new Map();

// Tiny in-memory rate limit: 60 requests/minute/IP (demo-grade; use a
// proper limiter / reverse proxy in production).
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 60;
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 16_384) throw Object.assign(new Error('Body too large'), { status: 413 });
  }
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;

    if (req.method === 'GET' && (path === '/' || path === '/widget.js')) {
      const file = path === '/' ? 'index.html' : 'widget.js';
      const type = path === '/' ? 'text/html' : 'text/javascript';
      const body = await readFile(join(here, '..', 'public', file), 'utf8');
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
      return res.end(body);
    }

    if (rateLimited(req.socket.remoteAddress || 'unknown')) {
      return sendJson(res, 429, { error: 'Too many requests — please wait a moment.' });
    }

    if (req.method === 'POST' && path === '/api/chat') {
      const { sessionId, message, currentPageUrl } = await readJson(req);
      const id = typeof sessionId === 'string' && sessions.has(sessionId) ? sessionId : randomUUID();
      if (!sessions.has(id)) sessions.set(id, agent.newSession());
      const result = await agent.handle(sessions.get(id), message, { currentPageUrl });
      return sendJson(res, 200, {
        sessionId: id,
        reply: result.reply,
        done: result.done,
        slots: result.slots || null,
        quickReplies: result.quickReplies || null,
        whatsapp: result.whatsapp,
        bookingUrl: result.bookingUrl,
        booking: result.booking || null,
        greeting: agent.greeting(result.language),
        language: result.language,
        businessName: config.businessName,
        agentName: config.agentName || null,
        brand: config.brand || null,
      });
    }

    if (req.method === 'GET' && path === '/api/availability') {
      const result = await tools.check_availability({
        service_id: url.searchParams.get('service_id'),
        date_range: {
          from: url.searchParams.get('from') || undefined,
          to: url.searchParams.get('to') || undefined,
        },
        staff_id: url.searchParams.get('staff_id') || undefined,
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && path === '/api/bookings') {
      const result = await tools.create_booking(await readJson(req));
      return sendJson(res, 201, result);
    }

    if (req.method === 'GET' && path === '/api/bookings/find') {
      const result = await tools.find_booking({
        email_or_phone_or_booking_id: url.searchParams.get('identifier'),
        verify: url.searchParams.get('verify') || undefined,
      });
      return sendJson(res, 200, result);
    }

    const bookingMatch = path.match(/^\/api\/bookings\/(FBA-[A-Z0-9]+)(\/cancel|\/ics)?$/i);
    if (bookingMatch) {
      const reference = bookingMatch[1].toUpperCase();
      const action = bookingMatch[2];
      if (req.method === 'PATCH' && !action) {
        const body = await readJson(req);
        return sendJson(res, 200, await tools.update_booking({ booking_id: reference, ...body }));
      }
      if (req.method === 'POST' && action === '/cancel') {
        const body = await readJson(req);
        return sendJson(res, 200, await tools.cancel_booking({ booking_id: reference, ...body }));
      }
      if (req.method === 'GET' && action === '/ics') {
        const { bookings } = await tools.find_booking({
          email_or_phone_or_booking_id: reference,
          verify: url.searchParams.get('verify') || undefined,
        });
        if (!bookings.length) return sendJson(res, 404, { error: 'Booking not found' });
        res.writeHead(200, {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': `attachment; filename="${reference}.ics"`,
        });
        return res.end(icsForBooking(bookings[0], config));
      }
    }

    if (req.method === 'POST' && path === '/api/waitlist') {
      return sendJson(res, 201, await tools.join_waitlist(await readJson(req)));
    }

    // Scheduled notifications runner (reminders/review/no-show/waitlist
    // offers). Auth: CRON_SECRET via x-cron-secret or Bearer, when set.
    // Safe no-op without email provider env.
    if ((req.method === 'POST' || req.method === 'GET') && path === '/api/reminders/run') {
      if (settings.cronSecret) {
        const given = req.headers['x-cron-secret']
          || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
        if (given !== settings.cronSecret) return sendJson(res, 401, { error: 'Unauthorized' });
      }
      return sendJson(res, 200, await runDueNotifications(store, config));
    }

    // Owner weekly counts (same cron-secret auth when set).
    if (req.method === 'GET' && path === '/api/owner/stats') {
      if (settings.cronSecret) {
        const given = req.headers['x-cron-secret']
          || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
        if (given !== settings.cronSecret) return sendJson(res, 401, { error: 'Unauthorized' });
      }
      return sendJson(res, 200, await tools.owner_stats());
    }

    // Signed manage link: view / cancel / reschedule without an account.
    if (path === '/api/booking/manage' || path === '/booking/manage') {
      const token = url.searchParams.get('token') || '';
      const reference = verifyManageToken(token, settings.bookingSecret || undefined);
      if (!reference) return sendJson(res, 403, { error: 'Invalid or expired manage link.' });
      const booking = await store.get(reference);
      if (!booking) return sendJson(res, 404, { error: 'Booking not found.' });
      if (req.method === 'GET') {
        const { slots } = await tools.check_availability({ service_id: booking.serviceId });
        return sendJson(res, 200, {
          booking: { reference: booking.reference, service: booking.serviceName,
            start: booking.start, status: booking.status },
          slotGroups: groupSlots(slots.slice(0, 60)),
        });
      }
      if (req.method === 'POST') {
        const body = await readJson(req);
        if (body.action === 'cancel') {
          return sendJson(res, 200, await tools.cancel_booking({
            booking_id: reference, acknowledge_late_policy: body.acknowledge_late_policy === true,
          }));
        }
        if (body.action === 'reschedule' && body.new_datetime) {
          return sendJson(res, 200, await tools.update_booking({
            booking_id: reference, new_datetime: body.new_datetime,
            acknowledge_late_policy: body.acknowledge_late_policy === true,
          }));
        }
        return sendJson(res, 400, { error: 'action must be cancel or reschedule with new_datetime.' });
      }
    }

    // Natural voice replies via Groq Orpheus (env key, server-side only).
    // Widget falls back to browser TTS on any failure.
    if (req.method === 'POST' && path === '/api/voice') {
      if (!settings.groqApiKey) return sendJson(res, 503, { error: 'no voice' });
      const { text: raw } = await readJson(req);
      const text = String(raw || '').replace(/https?:\/\/\S+/g, '')
        .replace(/[*_#`>•]/g, '').trim().slice(0, 350);
      if (!text) return sendJson(res, 400, { error: 'empty' });
      try {
        const voiceRes = await fetch('https://api.groq.com/openai/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.groqApiKey}` },
          body: JSON.stringify({
            model: 'canopylabs/orpheus-v1-english',
            voice: settings.groqVoice || 'autumn',
            input: text, response_format: 'wav',
          }),
        });
        if (!voiceRes.ok) return sendJson(res, 502, { error: 'voice failed' });
        const buf = Buffer.from(await voiceRes.arrayBuffer());
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' });
        return res.end(buf);
      } catch {
        return sendJson(res, 502, { error: 'voice failed' });
      }
    }

    if (req.method === 'POST' && path === '/api/escalate') {
      return sendJson(res, 200, await tools.escalate_to_human(await readJson(req)));
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    if (err instanceof ToolError) {
      const status = err.code === 'not_found' ? 404
        : err.code === 'verification_required' ? 403
          : err.code === 'slot_taken' ? 409 : 400;
      return sendJson(res, status, { error: err.message, code: err.code });
    }
    console.error(err);
    return sendJson(res, err.status || 500, { error: 'Something went wrong.' });
  }
});

server.listen(settings.port, () => {
  console.log(`\n✅ ${config.businessName} booking assistant is running!`);
  console.log(`   Open this link:  http://localhost:${settings.port}`);
  console.log('   Then tap "💬 Book / Ask" (bottom right) and try: "Book an appointment"');
  console.log(`   Config: ${source}`);
  console.log(`   Bookings sheet: ${settings.store === 'file' ? settings.sheetPath : settings.store}`);
  console.log(groqBrain
    ? `   Brain: Groq (${settings.groqModel}) + rules fallback`
    : settings.llmApiKey
      ? `   Brain: LLM (${settings.llmModel}) + rules`
      : '   Brain: built-in rules (no API key needed)');
  console.log('   Make it yours:   npm run setup');
  console.log('   Put it on your website: one script tag — see README "Add it to your website".\n');
});
