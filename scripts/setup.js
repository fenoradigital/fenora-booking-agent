#!/usr/bin/env node
/**
 * Interactive setup wizard — no coding needed.
 *
 *   npm run setup
 *
 * Asks a few plain questions about your business and writes
 * config/business.json. Press Enter to accept the suggested answer.
 * Run it again any time to change your details.
 */

import { createInterface } from 'node:readline';
import { mkdir, writeFile } from 'node:fs/promises';
import { validateConfig, resolveConfig } from '../src/config.js';

// Line queue so the wizard works both interactively and with piped input
// (scripted installs / tests): answers are consumed in order.
const rl = createInterface({ input: process.stdin, output: process.stdout });
const lines = [];
const waiters = [];
let inputEnded = false;
rl.on('line', (line) => {
  if (waiters.length) waiters.shift()(line);
  else lines.push(line);
});
rl.on('close', () => {
  inputEnded = true;
  while (waiters.length) waiters.shift()('');
});

function nextLine() {
  if (lines.length) return Promise.resolve(lines.shift());
  if (inputEnded) return Promise.resolve('');
  return new Promise((resolve) => waiters.push(resolve));
}

async function ask(question, fallback = '') {
  const suffix = fallback ? ` [${fallback}]` : '';
  process.stdout.write(`${question}${suffix}: `);
  const answer = (await nextLine()).trim();
  return answer || fallback;
}

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'service';
}

function parseHours(text, fallback) {
  // Accepts "9-18", "09:00-18:00", "9am-6pm", "closed"
  const t = text.trim().toLowerCase();
  if (!t || t === 'closed' || t === 'off') return t ? [] : fallback;
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[-–to]+\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  const to24 = (h, ap) => {
    let hour = Number(h) % 12;
    if (ap === 'pm') hour += 12;
    else if (!ap && Number(h) >= 12) hour = Number(h);
    return hour;
  };
  const open = `${String(to24(m[1], m[3])).padStart(2, '0')}:${m[2] || '00'}`;
  const close = `${String(to24(m[4], m[6])).padStart(2, '0')}:${m[5] || '00'}`;
  return open < close ? [[open, close]] : null;
}

console.log('\n👋 Welcome to fenora-booking-agent setup!');
console.log('Answer a few simple questions and your booking assistant will be ready.');
console.log('Press Enter to accept the suggested answer in [brackets].\n');

const businessName = await ask('1) What is your business name?', 'Bright Smile Dental');
const businessType = await ask('2) What kind of business is it? (e.g. dental clinic, law firm, salon)', 'dental clinic');
const city = await ask('3) Which city are you in?', 'Example City');
let timezone = await ask('4) Your timezone (e.g. Asia/Karachi, Europe/London, America/New_York)', 'Asia/Karachi');
try {
  new Intl.DateTimeFormat('en-US', { timeZone: timezone });
} catch {
  console.log(`   ⚠️  "${timezone}" was not recognised, so we will use Asia/Karachi. You can fix it later in config/business.json.`);
  timezone = 'Asia/Karachi';
}
const location = await ask('5) Your address (shown to customers)', '12 High Street');
let whatsappNumber = await ask('6) WhatsApp number with country code, digits only (e.g. 923001234567)', '15551234567');
whatsappNumber = whatsappNumber.replace(/\D/g, '') || '15551234567';
const bookingUrl = await ask('7) Your booking page link (optional)', 'https://example.com/book');

console.log('\n8) Opening hours. Type like 9am-6pm, or "closed".');
let weekday = parseHours(await ask('   Monday to Friday', '9am-6pm'), [['09:00', '18:00']]);
while (weekday === null) {
  console.log('   ⚠️  Please type hours like 9am-6pm.');
  weekday = parseHours(await ask('   Monday to Friday', '9am-6pm'), [['09:00', '18:00']]);
}
let saturday = parseHours(await ask('   Saturday', '10am-2pm'), [['10:00', '14:00']]);
while (saturday === null) {
  console.log('   ⚠️  Please type hours like 10am-2pm, or "closed".');
  saturday = parseHours(await ask('   Saturday', '10am-2pm'), [['10:00', '14:00']]);
}
let sunday = parseHours(await ask('   Sunday', 'closed'), []);
while (sunday === null) {
  console.log('   ⚠️  Please type hours like 10am-2pm, or "closed".');
  sunday = parseHours(await ask('   Sunday', 'closed'), []);
}

console.log('\n9) Your services. Add one per line as:  Name, price, minutes');
console.log('   Example:  Dental check-up, $60, 30');
console.log('   Press Enter on an empty line when you are done.');
const services = [];
for (;;) {
  const line = await ask(`   Service ${services.length + 1}`, services.length ? '' : 'Dental check-up, $60, 30');
  if (!line) break;
  const [name, price, minutes] = line.split(',').map((s) => s?.trim());
  if (!name || !price || !(Number(minutes) > 0)) {
    console.log('   ⚠️  Please use the format:  Name, price, minutes   (e.g. Cleaning, $90, 45)');
    continue;
  }
  services.push({
    id: slug(name), name, price,
    durationMinutes: Number(minutes), bufferMinutes: 10,
    keywords: [name.toLowerCase().split(' ')[0]],
  });
  if (services.length >= 12) break;
}
if (!services.length) {
  services.push({
    id: 'appointment', name: 'Appointment', price: 'free',
    durationMinutes: 30, bufferMinutes: 10, keywords: ['appointment'],
  });
}

const notice = Number(await ask('\n10) Hours of notice needed to reschedule/cancel free of charge?', '24')) || 24;

const config = {
  businessName, businessType, city, timezone, location,
  whatsappNumber, bookingUrl,
  contactName: 'our team',
  hoursText: 'Monday–Friday, Saturday morning (see config for exact hours)',
  businessHours: {
    mon: weekday, tue: weekday, wed: weekday, thu: weekday, fri: weekday,
    sat: saturday, sun: sunday,
  },
  noticeWindowHours: notice,
  services,
  staff: [],
};

const problems = validateConfig(resolveConfig(config));
await mkdir('config', { recursive: true });
await writeFile('config/business.json', `${JSON.stringify(config, null, 2)}\n`);
rl.close();

console.log('\n✅ Saved to config/business.json');
if (problems.length) {
  console.log('A few things to double-check:');
  for (const p of problems) console.log(`   • ${p}`);
}
console.log('\nNext steps:');
console.log('   1. Start your booking assistant:   npm start');
console.log('   2. Open the link it prints and tap "💬 Book / Ask".');
console.log('   3. Put it on your website with one script tag (see README).');
console.log('\nBookings will be saved to data/bookings.csv — open it in Excel or Google Sheets any time.\n');
