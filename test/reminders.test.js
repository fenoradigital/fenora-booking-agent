import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig } from '../src/config.js';
import { reminderPayload, whatsappReminderPlan, reminderTimings } from '../src/calendar.js';

const booking = {
  reference: 'FBA-TEST1', serviceName: 'Cleaning & polish', staffName: 'Dr A',
  start: '2027-01-10T10:00:00.000Z', end: '2027-01-10T10:45:00.000Z',
  name: 'Sara', email: 'sara@example.com', phone: '+92 300 1234567', whatsappOptIn: true,
};

test('whatsapp plan: confirmation text, wa.me link, 24h+2h reminders, opt-in', () => {
  const plan = whatsappReminderPlan(booking, defaultConfig);
  assert.equal(plan.optedIn, true);
  assert.equal(plan.canAutoSend, false);
  assert.match(plan.confirmation.text, /FBA-TEST1/);
  assert.match(plan.confirmation.waLink, /^https:\/\/wa\.me\/923001234567\?text=/);
  assert.deepEqual(plan.reminders.map((r) => r.hoursBefore), [24, 2]);
});

test('reminder timings are configurable', () => {
  const cfg = { ...defaultConfig, reminders: { whatsapp: { timingsHours: [48, 3] } } };
  assert.deepEqual(reminderTimings(cfg), [48, 3]);
  assert.equal(reminderPayload(booking, cfg).reminders.length, 2);
});
