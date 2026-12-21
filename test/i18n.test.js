import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../src/agent.js';
import { detectLanguage } from '../src/i18n.js';

// Fixed "now": Monday 2026-12-21 10:00 PKT.
const now = () => new Date('2026-12-21T05:00:00Z');
const agent = () => createAgent({}, { now });

test('detectLanguage: script and greetings per country', () => {
  assert.equal(detectLanguage('Assalam-o-Alaikum'), 'ur');
  assert.equal(detectLanguage('مجھے اپائنٹمنٹ چاہیے'), 'ur');
  assert.equal(detectLanguage('Hello, I want to book'), 'en');
  assert.equal(detectLanguage('Hola, quiero reservar una cita'), 'es');
  assert.equal(detectLanguage('Здравствуйте, хочу записаться'), 'ru');
  assert.equal(detectLanguage('مرحباً، أريد حجز موعد'), 'ar');
  assert.equal(detectLanguage('FBA-AB12CD ahmad@example.com'), null); // keep session language
  assert.equal(detectLanguage('1'), null);
});

const GREETINGS = [
  ['Assalam-o-Alaikum', 'ur', /Assalam-o-Alaikum.*AI assistant/],
  ['Hello', 'en', /Hi!.*AI assistant/],
  ['Hola', 'es', /¡Hola!.*asistente de IA/],
  ['Здравствуйте', 'ru', /Здравствуйте!.*ИИ-ассистент/],
  ['مرحباً', 'ar', /مرحباً!.*مساعد ذكاء اصطناعي/],
];

for (const [hello, lang, pattern] of GREETINGS) {
  test(`greeting in ${lang} with AI disclosure`, async () => {
    const a = agent();
    const r = await a.handle(a.newSession(), hello);
    assert.equal(r.language, lang);
    assert.match(r.reply, pattern);
    assert.ok(r.quickReplies?.length, 'localized quick replies');
  });
}

test('booking step in Spanish: slots offered in Spanish', async () => {
  const a = agent();
  const s = a.newSession();
  await a.handle(s, 'Hola');
  const r = await a.handle(s, 'Quiero reservar una limpieza mañana por la mañana');
  assert.equal(r.language, 'es');
  assert.match(r.reply, /horarios disponibles más cercanos/);
  assert.ok(r.slots?.length >= 2, 'real slots offered');
});

test('booking step in Roman Urdu: kal subah slots', async () => {
  const a = agent();
  const s = a.newSession();
  await a.handle(s, 'Assalam-o-Alaikum');
  const r = await a.handle(s, 'Mujhe kal subah safai ki appointment chahiye');
  assert.equal(r.language, 'ur');
  assert.match(r.reply, /khaali waqt/);
  assert.ok(r.slots?.length >= 2);
});

test('booking step in Russian and Arabic', async () => {
  const a = agent();
  const s1 = a.newSession();
  const ru = await a.handle(s1, 'Здравствуйте, хочу записаться на чистку завтра утром');
  assert.equal(ru.language, 'ru');
  assert.match(ru.reply, /свободное время/);
  assert.ok(ru.slots?.length >= 2);

  const s2 = a.newSession();
  const ar = await a.handle(s2, 'مرحباً، أريد حجز تنظيف غداً صباحاً');
  assert.equal(ar.language, 'ar');
  assert.match(ar.reply, /الأوقات المتاحة/);
  assert.ok(ar.slots?.length >= 2);
});

test('full booking in Spanish confirms with sí', async () => {
  const a = agent();
  const s = a.newSession();
  let r = await a.handle(s, 'Hola, quiero reservar una limpieza mañana por la mañana');
  r = await a.handle(s, '1');
  assert.match(r.reply, /nombre completo|email/);
  r = await a.handle(s, 'Maria Garcia, maria@example.com, +34 600 123 456');
  assert.match(r.reply, /WhatsApp/);
  r = await a.handle(s, 'Sí');
  assert.match(r.reply, /Revise esto antes de reservar/);
  r = await a.handle(s, 'Sí, reservar');
  assert.match(r.reply, /Reserva confirmada/);
  assert.ok(r.booking?.reference);
});

test('switching language mid-chat switches the agent', async () => {
  const a = agent();
  const s = a.newSession();
  let r = await a.handle(s, 'Hello');
  assert.equal(r.language, 'en');
  r = await a.handle(s, 'Assalam-o-Alaikum, mujhe appointment chahiye');
  assert.equal(r.language, 'ur');
  assert.match(r.reply, /service chahiye|khaali waqt|Assalam/);
  r = await a.handle(s, 'Actually, hello again, please book an appointment');
  assert.equal(r.language, 'en');
});

test('defaultLanguage config is honoured', async () => {
  const a = createAgent({ defaultLanguage: 'es' }, { now });
  const r = await a.handle(a.newSession(), '¿Precios?');
  assert.equal(r.language, 'es');
  assert.equal(a.greeting(), a.greeting('es'));
});

test('white-label: agent introduces with customer agentName + businessName', async () => {
  const a = createAgent(
    { agentName: 'Sara', businessName: 'Glow Salon', greeting: undefined },
    { now },
  );
  const r = await a.handle(a.newSession(), 'Hello');
  assert.match(r.reply, /I'm Sara, your Glow Salon helping agent/);
  const r2 = await a.handle(a.newSession(), 'Hola');
  assert.match(r2.reply, /Soy Sara, su agente de ayuda de Glow Salon/);
});
