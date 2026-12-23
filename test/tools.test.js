import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig, validateConfig } from '../src/config.js';
import { MemoryStore, FileSheetStore } from '../src/store.js';
import { createTools, ToolError } from '../src/tools.js';
import { icsForBooking, googleCalendarLink, reminderPayload } from '../src/calendar.js';
import { renderSystemPrompt } from '../src/prompt.js';

const config = resolveConfig();
let clock = new Date('2026-12-21T04:00:00Z'); // Mon 09:00 PKT
const now = () => clock;

async function setup() {
  const store = new MemoryStore();
  const events = [];
  const tools = createTools({ config, store, now, notify: async (e) => events.push(e) });
  const { slots } = await tools.check_availability({
    service_id: 'cleaning',
    date_range: { from: '2026-12-22', to: '2026-12-22' },
  });
  return { store, tools, events, slot: slots[0] };
}

test('create_booking requires explicit confirmation and a free slot', async () => {
  const { tools, slot } = await setup();
  await assert.rejects(
    tools.create_booking({
      service_id: 'cleaning', datetime: slot.start, staff_id: slot.staffId,
      customer_name: 'Sara Khan', email: 'sara@example.com', confirmed: false,
    }),
    (err) => err instanceof ToolError && err.code === 'confirmation_required',
  );
  const { booking, ics } = await tools.create_booking({
    service_id: 'cleaning', datetime: slot.start, staff_id: slot.staffId,
    customer_name: 'Sara Khan', email: 'sara@example.com',
    phone: '+44 7700 900123', confirmed: true,
  });
  assert.match(booking.reference, /^FBA-[A-Z0-9]{6}$/);
  assert.match(ics, /DTSTART:20261222T040000Z/);
  // Same slot again → taken.
  await assert.rejects(
    tools.create_booking({
      service_id: 'cleaning', datetime: slot.start, staff_id: slot.staffId,
      customer_name: 'Other Person', email: 'other@example.com', confirmed: true,
    }),
    (err) => err.code === 'slot_taken',
  );
});

test('find_booking privacy: reference needs matching contact', async () => {
  const { tools, slot } = await setup();
  const { booking } = await tools.create_booking({
    service_id: 'cleaning', datetime: slot.start, staff_id: slot.staffId,
    customer_name: 'Sara Khan', email: 'sara@example.com', confirmed: true,
  });
  await assert.rejects(
    tools.find_booking({ email_or_phone_or_booking_id: booking.reference }),
    (err) => err.code === 'verification_required',
  );
  const byRef = await tools.find_booking({
    email_or_phone_or_booking_id: booking.reference, verify: 'sara@example.com',
  });
  assert.equal(byRef.bookings.length, 1);
  const byEmail = await tools.find_booking({ email_or_phone_or_booking_id: 'sara@example.com' });
  assert.equal(byEmail.bookings.length, 1);
});

test('reschedule + cancel lifecycle and notice-window policy', async () => {
  const { tools, slot, store } = await setup();
  const { booking } = await tools.create_booking({
    service_id: 'cleaning', datetime: slot.start, staff_id: slot.staffId,
    customer_name: 'Sara Khan', email: 'sara@example.com', confirmed: true,
  });
  const { slots } = await tools.check_availability({
    service_id: 'cleaning', date_range: { from: '2026-12-23', to: '2026-12-23' },
  });
  const moved = await tools.update_booking({
    booking_id: booking.reference, new_datetime: slots[0].start,
  });
  assert.equal(moved.booking.start, slots[0].start);

  // Move clock inside the 24h notice window: cancel needs acknowledgement.
  clock = new Date(new Date(slots[0].start).getTime() - 2 * 3600_000);
  await assert.rejects(
    tools.cancel_booking({ booking_id: booking.reference }),
    (err) => err.code === 'late_policy',
  );
  const cancelled = await tools.cancel_booking({
    booking_id: booking.reference, reason: 'changed plans', acknowledge_late_policy: true,
  });
  assert.equal(cancelled.booking.status, 'cancelled');
  assert.deepEqual(
    store.rows.map((r) => r.event).filter((e) => e.startsWith('booking_')),
    ['booking_created', 'booking_rescheduled', 'booking_cancelled']);
  assert.ok(store.rows.some((r) => r.event === 'notify_confirmation'));
  clock = new Date('2026-12-21T04:00:00Z');
});

test('escalate_to_human writes a sheet row and notifies', async () => {
  const { tools, store, events } = await setup();
  const result = await tools.escalate_to_human({
    summary: 'Visitor wants a refund', visitor_email_or_phone: 'lee@example.com',
    visitor_name: 'Lee', intent: 'complaint',
  });
  assert.equal(result.escalated, true);
  assert.equal(store.escalations.length, 1);
  assert.equal(events[0].type, 'escalation');
});

test('file sheet store writes CSV rows and reloads', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fba-'));
  const dataPath = join(dir, 'bookings.json');
  const sheetPath = join(dir, 'bookings.csv');
  const store = await new FileSheetStore({ dataPath, sheetPath }).init();
  const tools = createTools({ config, store, now });
  const { slots } = await tools.check_availability({
    service_id: 'checkup', date_range: { from: '2026-12-22', to: '2026-12-22' },
  });
  await tools.create_booking({
    service_id: 'checkup', datetime: slots[0].start, staff_id: slots[0].staffId,
    customer_name: 'Test, Person', email: 'test@example.com', confirmed: true,
  });
  const csv = await readFile(sheetPath, 'utf8');
  assert.match(csv, /^timestamp,event,reference/);
  assert.match(csv, /booking_created,FBA-/);
  assert.match(csv, /"Test, Person"/); // CSV escaping

  const reloaded = await new FileSheetStore({ dataPath, sheetPath }).init();
  assert.equal((await reloaded.list()).length, 1);
});

test('calendar helpers: ics, google link, reminder payload', async () => {
  const { tools, slot } = await setup();
  const { booking } = await tools.create_booking({
    service_id: 'cleaning', datetime: slot.start, staff_id: slot.staffId,
    customer_name: 'Sara Khan', email: 'sara@example.com', confirmed: true,
  });
  const ics = icsForBooking(booking, config);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /SUMMARY:Cleaning & polish/);
  assert.match(googleCalendarLink(booking, config), /calendar\.google\.com\/calendar\/render/);
  const reminder = reminderPayload(booking, config);
  assert.equal(reminder.reminders.length, 2);
  assert.ok(new Date(reminder.reminders[0].sendAt) < new Date(booking.start));
});

test('system prompt renders every placeholder from config', () => {
  const prompt = renderSystemPrompt(config, {
    currentPageUrl: '/services/cleaning', currentDate: '2026-12-21',
  });
  assert.doesNotMatch(prompt, /\{\{\w+\}\}/);
  assert.match(prompt, /Bright Smile Dental/);
  assert.match(prompt, /24 hours/);
  assert.match(prompt, /Cleaning & polish/);
});

test('config validation gives friendly fix-it messages', () => {
  assert.deepEqual(validateConfig(config), []);
  const problems = validateConfig(resolveConfig({
    timezone: 'Mars/Olympus',
    whatsappNumber: '',
    services: [{ id: 'x', name: 'X' }],
    staff: [],
  }));
  assert.ok(problems.some((p) => p.includes('Timezone') && p.includes('fix:')));
  assert.ok(problems.some((p) => p.includes('WhatsApp')));
  assert.ok(problems.some((p) => p.includes('price')));
});
