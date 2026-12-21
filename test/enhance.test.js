import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../src/agent.js';
import { parseIntent, extractDetails, fuzzyIncludes } from '../src/intents.js';
import { detectLanguage } from '../src/i18n.js';
import { licenceActive, resolveConfig } from '../src/config.js';
import { createGroqBrain } from '../src/groq.js';

const NOW = () => new Date('2026-12-21T04:00:00Z');
const makeAgent = (config = {}, options = {}) => createAgent(config, { now: NOW, ...options });

test('typo tolerance: intents, services, dates', async () => {
  assert.equal(parseIntent('prise kitne hai?', resolveConfig()), 'price');
  assert.equal(parseIntent('parking hai kya', resolveConfig()), 'parking');
  assert.equal(parseIntent('insurance cover hai?', resolveConfig()), 'insurance');
  assert.ok(fuzzyIncludes('apointment bok karni hai', 'appointment'));
  const agent = makeAgent();
  const r = await agent.handle(agent.newSession(), 'bok a cleening tomorow mornig');
  assert.match(r.reply, /Cleaning|open times|Tuesday/);
});

test('one message, many details: never re-asks answered questions', async () => {
  const agent = makeAgent();
  const s = agent.newSession();
  let r = await agent.handle(s, 'Book cleaning tomorrow morning. My name is Sara Khan, sara@example.com, +44 7700 900123');
  assert.ok(r.slots?.length);
  r = await agent.handle(s, '1');
  assert.match(r.reply, /WhatsApp confirmation/); // name/phone/email already known
  r = await agent.handle(s, 'yes');
  assert.match(r.reply, /Please check/);
  r = await agent.handle(s, 'yes');
  assert.equal(r.booking.whatsappOptIn, true);
  const d = extractDetails('My name is Ali Raza, ali@example.com', []);
  assert.equal(d.name, 'Ali Raza');
});

test('one question at a time in contact flow + email skip', async () => {
  const agent = makeAgent();
  const s = agent.newSession();
  await agent.handle(s, 'book a checkup tomorrow');
  let r = await agent.handle(s, '1');
  assert.match(r.reply, /full name\?/);
  r = await agent.handle(s, 'Ali Raza');
  assert.match(r.reply, /phone \/ WhatsApp/);
  r = await agent.handle(s, '0300 1234567');
  assert.match(r.reply, /email/);
  r = await agent.handle(s, 'skip');
  assert.match(r.reply, /WhatsApp confirmation/);
  r = await agent.handle(s, 'no');
  assert.match(r.reply, /Please check/);
  assert.equal(s.booking.whatsappOptIn, false);
});

test('Hindi/Hinglish greeting and flow', async () => {
  assert.equal(detectLanguage('Namaste, appointment chahiye'), 'hi');
  assert.equal(detectLanguage('नमस्ते, अपॉइंटमेंट चाहिए'), 'hi');
  const agent = makeAgent();
  const r = await agent.handle(agent.newSession(), 'Namaste');
  assert.equal(r.language, 'hi');
  assert.match(r.reply, /Namaste/);
});

test('intent answers: hours, location, services, policy, parking', async () => {
  const agent = makeAgent();
  for (const [q, re] of [
    ['opening hours?', /Monday/],
    ['where are you located?', /High Street/],
    ['what services do you offer?', /Cleaning/],
    ['cancellation policy?', /24 hours/],
    ['is there parking?', /parking/i],
  ]) {
    const r = await agent.handle(agent.newSession(), q);
    assert.match(r.reply, re, q);
  }
});

test('insurance without knowledge hands off, never guesses', async () => {
  const agent = makeAgent({ knowledge: {} });
  const r = await agent.handle(agent.newSession(), 'Do you accept my insurance?');
  assert.match(r.reply, /do not want to guess|connect you/);
});

test('licence inactive or expired pauses booking politely', async () => {
  assert.equal(licenceActive(resolveConfig({ licence: { active: false } })), false);
  assert.equal(licenceActive(resolveConfig({ licence: { active: true, expiresAt: '2020-01-01' } })), false);
  const agent = makeAgent({ licence: { active: false, plan: 'monthly' } });
  const r = await agent.handle(agent.newSession(), 'book a cleaning tomorrow');
  assert.equal(r.paused, true);
  assert.match(r.reply, /paused/);
  assert.equal((await agent.store.list()).length, 0);
});

test('groq brain: mocked fetch, guardrails, fallback on error/429/no key', async () => {
  assert.equal(createGroqBrain({ apiKey: '' }), null);
  let seen;
  const brain = createGroqBrain({
    apiKey: 'test-key-not-real',
    fetchImpl: async (url, opts) => {
      seen = { url, opts };
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'We are open Mon-Fri.' } }] }) };
    },
  });
  const config = resolveConfig();
  const reply = await brain('hours?', [], config, {});
  assert.equal(reply, 'We are open Mon-Fri.');
  assert.match(seen.url, /api\.groq\.com/);
  const body = JSON.parse(seen.opts.body);
  assert.equal(body.model, 'openai/gpt-oss-20b');
  assert.ok(body.max_tokens >= 1024, 'max_tokens must leave room for reasoning + reply');
  assert.match(body.messages[0].content, /Bright Smile Dental/);
  assert.match(body.messages[0].content, /Never say a booking is confirmed/);

  const limited = createGroqBrain({ apiKey: 'x', fetchImpl: async () => ({ ok: false, status: 429 }) });
  assert.equal(await limited('hi', [], config, {}), null);
  const broken = createGroqBrain({ apiKey: 'x', fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(await broken('hi', [], config, {}), null);
});

test('groq answers questions but booking still uses confirm gate', async () => {
  const brain = createGroqBrain({
    apiKey: 'test-key-not-real',
    fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Groq answer.' } }] }) }),
  });
  const agent = makeAgent({}, { llm: brain });
  const s = agent.newSession();
  let r = await agent.handle(s, 'Do you treat nervous patients?');
  assert.equal(r.reply, 'Groq answer.');
  r = await agent.handle(s, 'book a cleaning tomorrow morning');
  assert.ok(r.slots?.length); // deterministic slots, not LLM-invented
  assert.equal((await agent.store.list()).length, 0);
});
