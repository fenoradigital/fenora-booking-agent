import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.js';
import { MemoryStore } from '../src/store.js';
import { createTools } from '../src/tools.js';
import { createAgent } from '../src/agent.js';
import { checkAvailability, groupSlots } from '../src/availability.js';
import { formatSlotDual, partOfDayOf } from '../src/time.js';
import { emailHtml, queueNotification, runDueNotifications, scheduledDrafts } from '../src/notify.js';
import { makeManageToken, verifyManageToken, manageUrl } from '../src/manage.js';
import { SYSTEM_PROMPT_TEMPLATE } from '../src/prompt.js';

const config = resolveConfig({
  timezone: 'Europe/London', timezoneLabel: 'London',
  ownerEmail: 'owner@example.com',
  reviewUrl: 'https://example.com/review',
  manageBaseUrl: 'https://example.com',
  displayTimezones: [
    { timeZone: 'Europe/London', label: 'London' },
    { timeZone: 'America/New_York', label: 'New York' },
  ],
  emailSignature: { name: 'Alex Example', title: 'Team Lead', phone: '+1 555 0100' },
});
const NOW = new Date('2026-12-23T08:00:00Z'); // Wed 8am London

async function firstSlot(tools) {
  const { slots } = await tools.check_availability({ service_id: 'checkup' });
  return slots.find((s) => new Date(s.start) > new Date(NOW.getTime() + 48 * 3600_000)) || slots[0];
}

test('prompt carries human receptionist + never-confirm rules', () => {
  assert.match(SYSTEM_PROMPT_TEMPLATE, /HUMAN RECEPTIONIST RULES/);
  assert.match(SYSTEM_PROMPT_TEMPLATE, /capacity question/i);
  assert.match(SYSTEM_PROMPT_TEMPLATE, /step by step, one question per message: name, then best email, then which service/);
  assert.match(SYSTEM_PROMPT_TEMPLATE, /NEVER-CONFIRM/);
  assert.match(SYSTEM_PROMPT_TEMPLATE, /morning, afternoon or evening/);
});

test('dual timezone labels + part of day + grouping', () => {
  const d = new Date('2026-12-23T09:00:00Z');
  assert.equal(formatSlotDual(d, config.displayTimezones),
    'Wed 23 Dec, 9:00 AM London / 4:00 AM New York');
  assert.equal(partOfDayOf(d, 'Europe/London'), 'morning');
  assert.equal(partOfDayOf(new Date('2026-12-23T13:00:00Z'), 'Europe/London'), 'afternoon');
  assert.equal(partOfDayOf(new Date('2026-12-23T18:00:00Z'), 'Europe/London'), 'evening');
  const { slots } = checkAvailability(config, [], { serviceId: 'checkup', now: NOW });
  assert.ok(slots[0].label.includes('London /'));
  assert.ok(slots[0].partOfDay);
  const groups = groupSlots(slots);
  assert.ok(groups[0].morning.length + groups[0].afternoon.length + groups[0].evening.length > 0);
});

test('chat asks morning/afternoon/evening for a chosen day', async () => {
  const agent = createAgent(config, { now: () => NOW });
  const session = agent.newSession();
  await agent.handle(session, 'Book a checkup tomorrow');
  const r = await agent.handle(session, 'tomorrow');
  // Either grouping question or slots (if only one part has slots).
  assert.ok(/morning, afternoon or evening/.test(r.reply) || r.slots?.length);
  if (/morning, afternoon or evening/.test(r.reply)) {
    const r2 = await agent.handle(session, 'morning');
    assert.ok(r2.slots?.length);
    assert.ok(r2.slots.every((s) => s.partOfDay === 'morning'));
  }
});

test('booking queues confirmation, owner alert and scheduled drafts', async () => {
  const store = new MemoryStore();
  const tools = createTools({ config, store, now: () => NOW, env: { BOOKING_SECRET: 'test-secret' } });
  const slot = await firstSlot(tools);
  const { booking } = await tools.create_booking({
    service_id: 'checkup', datetime: slot.start, customer_name: 'Test Person',
    email: 'test@example.com', phone: '5550100', confirmed: true,
  });
  const notes = await store.listNotifications();
  const kinds = notes.map((n) => n.kind);
  assert.ok(kinds.includes('confirmation'));
  assert.ok(kinds.includes('alert'));
  assert.ok(kinds.includes('reminder-24h') || kinds.includes('reminder-2h'));
  assert.ok(kinds.includes('review'));
  assert.ok(kinds.includes('noshow'));
  // No provider env: everything queued, nothing claimed sent.
  assert.ok(notes.every((n) => n.status === 'queued'));
  const confirmation = notes.find((n) => n.kind === 'confirmation');
  assert.match(confirmation.body, /\/booking\/manage\?token=/);
  assert.equal(booking.reference.length > 0, true);
});

test('email html is branded with signature; send needs provider env', async () => {
  const html = emailHtml(config, 'Hello <b>', 'First para.\n\nSecond para.');
  assert.match(html, /Bright Smile Dental/);
  assert.match(html, /Alex Example/);
  assert.ok(!html.includes('<b>'));
  const store = new MemoryStore();
  const rec = await queueNotification(store, config,
    { kind: 'confirmation', to: 'a@example.com', subject: 's', body: 'b' }, {});
  assert.equal(rec.status, 'queued');
  // Runner is a safe no-op without provider.
  const due = await queueNotification(store, config,
    { kind: 'reminder-2h', to: 'a@example.com', subject: 's', body: 'b', dueAt: NOW }, {});
  assert.equal(due.status, 'queued');
  const report = await runDueNotifications(store, config, {}, fetch, NOW);
  assert.equal(report.sent, 0);
  assert.ok(report.due >= 1);
});

test('scheduled drafts respect timings and review config', () => {
  const booking = {
    reference: 'FBA-TEST', serviceName: 'Check-up', name: 'Test',
    email: 't@example.com', start: '2026-12-25T10:00:00Z',
  };
  const drafts = scheduledDrafts(config, booking, { manageUrl: 'https://example.com/m', label: 'Fri' });
  assert.deepEqual(drafts.map((d) => d.kind),
    ['reminder-24h', 'reminder-2h', 'review', 'noshow']);
});

test('manage token verifies only with the right secret', () => {
  const token = makeManageToken('FBA-ABC123', 'secret-1');
  assert.equal(verifyManageToken(token, 'secret-1'), 'FBA-ABC123');
  assert.equal(verifyManageToken(token, 'secret-2'), null);
  assert.equal(verifyManageToken('FBA-ABC123.forged', 'secret-1'), null);
  assert.equal(makeManageToken('FBA-ABC123', ''), null);
  assert.match(manageUrl(config, 'FBA-ABC123', 'secret-1'), /\/booking\/manage\?token=/);
});

test('cancel offers freed slot to earliest waitlist entry', async () => {
  const store = new MemoryStore();
  const tools = createTools({ config, store, now: () => NOW, env: {} });
  await tools.join_waitlist({ service_id: 'checkup', name: 'Waiting Person', email: 'wait@example.com' });
  const slot = await firstSlot(tools);
  const { booking } = await tools.create_booking({
    service_id: 'checkup', datetime: slot.start, customer_name: 'Test Person',
    email: 'test@example.com', confirmed: true,
  });
  const { waitlistOffer } = await tools.cancel_booking({
    booking_id: booking.reference, acknowledge_late_policy: true,
  });
  assert.ok(waitlistOffer);
  assert.equal(waitlistOffer.kind, 'waitlist-offer');
  assert.equal(waitlistOffer.to, 'wait@example.com');
  assert.equal((await store.listWaitlist()).length, 0);
});

test('owner stats counts the week', async () => {
  const store = new MemoryStore();
  const tools = createTools({ config, store, now: () => NOW, env: {} });
  const slot = await firstSlot(tools);
  await tools.create_booking({
    service_id: 'checkup', datetime: slot.start, customer_name: 'Test Person',
    email: 'test@example.com', confirmed: true,
  });
  const stats = await tools.owner_stats();
  assert.equal(stats.bookingsThisWeek, 1);
  assert.ok(stats.queuedNotifications > 0);
});
