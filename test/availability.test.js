import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.js';
import { checkAvailability, pickSlots } from '../src/availability.js';
import { resolveRelativeDate, zonedToUtc } from '../src/time.js';

const config = resolveConfig();
// Monday 2026-12-21 09:00 PKT
const NOW = new Date('2026-12-21T04:00:00Z');

test('slots respect business hours, staff hours and service duration', () => {
  const { slots } = checkAvailability(config, [], {
    serviceId: 'cleaning', from: '2026-12-22', to: '2026-12-22', now: NOW,
  });
  assert.ok(slots.length > 0);
  // Cleaning is Sam-only, Mon–Thu 09:00–17:00, 45 minutes.
  assert.ok(slots.every((s) => s.staffId === 'hygienist-sam'));
  assert.equal(slots[0].label, 'Tuesday, Dec 22 at 9:00 AM PKT');
  const last = slots[slots.length - 1];
  assert.match(last.label, /4:00 PM/); // 16:00 + 45min ends before 17:00; 16:30 would end 17:15
});

test('closed days, holidays and lead time produce no slots', () => {
  const sunday = checkAvailability(config, [], {
    serviceId: 'checkup', from: '2026-12-27', to: '2026-12-27', now: NOW,
  });
  assert.equal(sunday.slots.length, 0); // Sunday closed

  const holidayConfig = resolveConfig({ holidays: ['2026-12-22'] });
  const holiday = checkAvailability(holidayConfig, [], {
    serviceId: 'checkup', from: '2026-12-22', to: '2026-12-22', now: NOW,
  });
  assert.equal(holiday.slots.length, 0);

  // Lead time 60min: nothing before 10:00 PKT today.
  const today = checkAvailability(config, [], {
    serviceId: 'checkup', from: '2026-12-21', to: '2026-12-21', now: NOW,
  });
  assert.ok(today.slots.every((s) => new Date(s.start) >= new Date('2026-12-21T05:00:00Z')));
});

test('existing bookings block their staff diary incl. buffer', () => {
  const existing = [{
    reference: 'FBA-TEST01', status: 'confirmed', serviceId: 'cleaning',
    staffId: 'hygienist-sam',
    start: zonedToUtc('2026-12-22', '09:00', 'Asia/Karachi').toISOString(),
    end: zonedToUtc('2026-12-22', '09:45', 'Asia/Karachi').toISOString(),
    bufferMinutes: 10,
  }];
  const { slots } = checkAvailability(config, existing, {
    serviceId: 'cleaning', from: '2026-12-22', to: '2026-12-22', now: NOW,
  });
  const labels = slots.map((s) => s.label);
  assert.ok(!labels.some((l) => l.includes('9:00 AM')));
  assert.ok(!labels.some((l) => l.includes('9:30 AM'))); // buffer until 09:55
  assert.ok(labels.some((l) => l.includes('10:00 AM')));
  // A cancelled booking does not block.
  const cancelled = [{ ...existing[0], status: 'cancelled' }];
  const free = checkAvailability(config, cancelled, {
    serviceId: 'cleaning', from: '2026-12-22', to: '2026-12-22', now: NOW,
  });
  assert.ok(free.slots.some((s) => s.label.includes('9:00 AM')));
});

test('timezone conversion is correct across zones', () => {
  // 09:00 in Karachi (UTC+5) is 04:00 UTC; 09:00 in London winter is 09:00 UTC.
  assert.equal(zonedToUtc('2026-12-22', '09:00', 'Asia/Karachi').toISOString(), '2026-12-22T04:00:00.000Z');
  assert.equal(zonedToUtc('2026-12-22', '09:00', 'Europe/London').toISOString(), '2026-12-22T09:00:00.000Z');
  // London summer (BST, UTC+1)
  assert.equal(zonedToUtc('2026-07-01', '09:00', 'Europe/London').toISOString(), '2026-07-01T08:00:00.000Z');
});

test('relative dates resolve in the business timezone', () => {
  const tz = 'Asia/Karachi';
  assert.equal(resolveRelativeDate('tomorrow morning', NOW, tz).dateStr, '2026-12-22');
  assert.equal(resolveRelativeDate('tomorrow morning', NOW, tz).partOfDay, 'morning');
  assert.equal(resolveRelativeDate('this Thursday', NOW, tz).dateStr, '2026-12-24');
  assert.equal(resolveRelativeDate('next Monday', NOW, tz).dateStr, '2026-12-28');
  assert.equal(resolveRelativeDate('Friday 3pm', NOW, tz).dateStr, '2026-12-25');
  assert.equal(resolveRelativeDate('Friday 3pm', NOW, tz).timeHint, '15:00');
  assert.equal(resolveRelativeDate('in 3 days', NOW, tz).dateStr, '2026-12-24');
  assert.equal(resolveRelativeDate('no date here', NOW, tz), null);
});

test('pickSlots presents 2-3 distinct times honouring preference', () => {
  const { slots } = checkAvailability(config, [], {
    serviceId: 'checkup', from: '2026-12-22', to: '2026-12-22', now: NOW,
  });
  const morning = pickSlots(slots, { dateStr: '2026-12-22', partOfDay: 'morning' }, 3);
  assert.equal(morning.length, 3);
  assert.ok(morning.every((s) => /AM/.test(s.label)));
  assert.equal(new Set(morning.map((s) => s.start)).size, 3);
});
