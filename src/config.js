/**
 * Business configuration for the booking agent.
 *
 * Everything business-specific lives here (or in your own config object),
 * so the same agent can run for a dental clinic, a law firm, a salon —
 * any small business that takes appointments. The demo data below is
 * fictional. No secrets belong in this file: API keys and webhook URLs
 * are read from environment variables only (see .env.example).
 *
 * The agent NEVER invents pricing, availability or policies: it answers
 * strictly from this config + the live availability engine.
 */

const WEEKDAY_HOURS = [['09:00', '18:00']];

export const defaultConfig = {
  // --- White-label identity (per customer) ---------------------------------
  // This agent is a product you install on ANY business website. The
  // character introduces itself with the CUSTOMER's chosen agent name and
  // business name, in the customer's colours — e.g. "Hi, I'm Mia, your
  // Bright Smile Dental helping agent". FENORA's own site demo uses
  // agentName "Feno" for FENORA Digital; that name is an example, not
  // the product name. Set these per customer in config/business.json.
  agentName: 'Mia',
  brand: {
    primaryColor: '#111111',   // black-white premium default: header/buttons/user bubbles
    accentColor: '#d4af37',    // highlights
    logoUrl: '',               // optional customer logo shown in the header
    character: 'falcon',       // character style key (falcon | simple)
  },
  businessName: 'Bright Smile Dental',
  businessType: 'dental clinic',
  tagline: 'Gentle dentistry for the whole family',
  city: 'Example City',
  timezone: 'Asia/Karachi',
  timezoneLabel: 'PKT',
  // Digits only, with country code. Replace with the business's real number.
  whatsappNumber: '15551234567',
  contactName: 'our front desk',
  location: '12 High Street, Example City',
  bookingUrl: 'https://example.com/book',
  website: 'https://example.com',
  contactEmail: 'hello@example.com',
  ownerEmail: '',            // owner alerts go here (or OWNER_ALERT_EMAIL env)
  manageBaseUrl: '',         // e.g. https://your-server — enables signed manage links
  reviewUrl: '',             // Google review link for post-visit requests
  reviewDelayHours: 2,
  noshowDelayHours: 3,
  // Slot labels can show a second timezone, e.g. UK/US clients:
  // displayTimezones: [{ timeZone: 'Europe/London', label: 'London' },
  //                    { timeZone: 'America/New_York', label: 'New York' }]
  displayTimezones: [],
  emailSignature: { name: '', title: '', phone: '' },
  responseSla: '2 business hours',

  // --- Languages -------------------------------------------------------------
  // The agent greets and books in the visitor's language (detected from
  // their message) and switches if they switch. Pakistan → Assalam-o-Alaikum
  // (Roman Urdu), UK/US → Hello, Spain → Hola, Russia → Russian, plus Arabic.
  defaultLanguage: 'en',
  supportedLanguages: ['en', 'ur', 'hi', 'es', 'ru', 'ar'],

  // --- Licence / hosted plan ---------------------------------------------
  // Monthly hosted customers get a licence key; set active:false (or an
  // expiresAt in the past) and the agent politely pauses instead of
  // booking. Lifetime/self-hosted installs leave licence unset/active.
  // Honest limit: this is a config check in the hosted deployment — the
  // key is verified by YOUR hosted server, never trusted from the browser.
  licence: { key: '', plan: 'lifetime', active: true, expiresAt: '', pausedMessage: '' },

  // --- Calendar / availability -------------------------------------------
  businessHours: {
    mon: WEEKDAY_HOURS, tue: WEEKDAY_HOURS, wed: WEEKDAY_HOURS,
    thu: WEEKDAY_HOURS, fri: WEEKDAY_HOURS, sat: [['10:00', '14:00']], sun: [],
  },
  hoursText: 'Monday–Friday 9am–6pm, Saturday 10am–2pm, Sunday closed',
  slotIntervalMinutes: 30,
  leadTimeMinutes: 60,
  lookaheadDays: 14,
  noticeWindowHours: 24,
  holidays: [],
  blockedDates: [],
  cancellationPolicy:
    'Appointments can be rescheduled or cancelled free of charge up to 24 hours before. ' +
    'Inside 24 hours a late-change fee may apply — the team will confirm.',
  waitlistEnabled: true,

  // --- WhatsApp confirmations & reminders --------------------------------
  // The agent prepares confirmation + reminder messages and POSTs a
  // schedule payload to REMINDER_WEBHOOK_URL. Automated WhatsApp sending
  // needs a WhatsApp Business API / provider account per business — this
  // project never fakes sending. Messages go only to customers who opted
  // in at booking time (booking.whatsappOptIn === true). No spam, ever.
  reminders: {
    whatsapp: {
      enabled: true,
      confirmation: true,          // send a confirmation right after booking
      timingsHours: [24, 2],       // remind 24h and 2h before (configurable)
      optInRequired: true,         // only message customers who said yes
    },
  },

  // --- Services ------------------------------------------------------------
  services: [
    {
      id: 'checkup', name: 'Dental check-up', price: '$60', durationMinutes: 30,
      bufferMinutes: 10, keywords: ['check', 'checkup', 'check-up', 'exam', 'revisión', 'осмотр', 'فحص', 'muaina'],
      prepNotes: 'Please arrive 5 minutes early and bring your insurance card if you have one.',
    },
    {
      id: 'cleaning', name: 'Cleaning & polish', price: '$90', durationMinutes: 45,
      bufferMinutes: 10, keywords: ['clean', 'cleaning', 'polish', 'hygienist', 'limpieza', 'чистк', 'تنظيف', 'safai'],
      prepNotes: 'No special preparation needed. Avoid eating for 30 minutes after polishing.',
    },
    {
      id: 'whitening', name: 'Teeth whitening', price: '$250', durationMinutes: 60,
      bufferMinutes: 15, keywords: ['whiten', 'whitening', 'bleach', 'blanqueamiento', 'отбеливани', 'تبييض'],
      prepNotes: 'Avoid coffee, tea and red wine for 24 hours before your appointment.',
    },
    {
      id: 'emergency', name: 'Emergency appointment', price: 'from $80', durationMinutes: 30,
      bufferMinutes: 10, keywords: ['emergency', 'pain', 'toothache', 'broken', 'urgent', 'urgencia', 'dolor', 'срочно', 'боль', 'طوارئ', 'ألم', 'dard'],
      prepNotes: 'If you have swelling or fever, please call us straight away as well.',
    },
  ],

  // --- Staff (optional) ------------------------------------------------------
  staff: [
    { id: 'dr-ayesha', name: 'Dr Ayesha', services: ['checkup', 'whitening', 'emergency'] },
    {
      id: 'hygienist-sam', name: 'Sam (hygienist)', services: ['cleaning', 'checkup'],
      hours: {
        mon: [['09:00', '17:00']], tue: [['09:00', '17:00']], wed: [['09:00', '17:00']],
        thu: [['09:00', '17:00']], fri: [['09:00', '13:00']], sat: [], sun: [],
      },
    },
  ],

  // --- Knowledge base (the agent answers ONLY from here + services) ---------
  knowledge: {
    parking: 'Free parking is available behind the clinic, entrance on Example Lane.',
    payment: 'We accept card and cash, and we can provide receipts for insurance claims. Nothing is paid to book.',
    insurance: 'We work with most major insurers and provide itemised receipts for claims.',
    accessibility: 'The clinic is step-free with an accessible treatment room on the ground floor.',
  },
  faqs: [
    {
      patterns: ['price', 'cost', 'how much', 'fee', 'charge', 'precio', 'precios', 'cuánto', 'цена', 'цены', 'أسعار', 'السعر', 'qeemat', 'kitne'],
      answer: (c) =>
        `Our prices: ${c.services.map((s) => `${s.name} ${s.price}`).join(', ')}. ` +
        'Want me to check open times?',
    },
    {
      patterns: ['hour', 'open', 'close', 'when are you', 'horario', 'часы', 'ساعات', 'timing'],
      answer: (c) => `We are open ${c.hoursText}. Would you like me to check open times?`,
    },
    {
      patterns: ['where', 'location', 'address', 'find you', 'directions'],
      answer: (c) => `You can find us at ${c.location}. Shall I check open times for you?`,
    },
    { patterns: ['parking', 'park'], answer: (c) => c.knowledge.parking },
    { patterns: ['insurance', 'payment', 'pay', 'card', 'cash'], answer: (c) => c.knowledge.payment },
    { patterns: ['wheelchair', 'accessible', 'accessibility', 'step-free'], answer: (c) => c.knowledge.accessibility },
    { patterns: ['cancel policy', 'cancellation policy', 'late fee'], answer: (c) => c.cancellationPolicy },
  ],

  greeting: (c) =>
    `Hi! I'm ${c.agentName || 'your assistant'}, your ${c.businessName} helping agent (AI assistant). ` +
    'Looking to book an appointment, or have a quick question about our services?',
  quickReplies: ['Book an appointment', 'Prices?', 'Opening hours', 'Reschedule or cancel'],
};

/** Merge user config over the defaults (shallow; nested objects replaced wholesale). */
export function resolveConfig(userConfig = {}) {
  const config = { ...defaultConfig, ...userConfig };
  config.services = (config.services || []).map((s) => ({
    bufferMinutes: 0,
    ...s,
    durationMinutes: s.durationMinutes ?? (parseInt(s.duration, 10) || 30),
    duration: s.duration || `${s.durationMinutes ?? 30} minutes`,
  }));
  if (!config.hoursText && config.hours) config.hoursText = config.hours;
  const langs = ['en', 'ur', 'hi', 'es', 'ru', 'ar'];
  config.supportedLanguages = (config.supportedLanguages || langs).filter((l) => langs.includes(l));
  if (!config.supportedLanguages.length) config.supportedLanguages = ['en'];
  if (!config.supportedLanguages.includes(config.defaultLanguage)) {
    config.defaultLanguage = config.supportedLanguages[0];
  }
  return config;
}

/** True when the hosted licence allows booking right now. */
export function licenceActive(config, now = new Date()) {
  const lic = config?.licence;
  if (!lic) return true;
  if (lic.active === false) return false;
  if (lic.expiresAt && new Date(lic.expiresAt).getTime() < now.getTime()) return false;
  return true;
}

export function serviceById(config, serviceId) {
  return config.services.find((s) => s.id === serviceId) || null;
}

/** Optional runtime settings from environment variables. Never hard-code keys. */
export function envSettings(env = process.env) {
  return {
    port: Number(env.PORT || 3000),
    groqApiKey: env.GROQ_API_KEY || '',
    groqModel: env.GROQ_MODEL || 'openai/gpt-oss-20b',
    llmApiKey: env.LLM_API_KEY || '',
    llmBaseUrl: env.LLM_BASE_URL || 'https://api.openai.com/v1',
    llmModel: env.LLM_MODEL || 'gpt-4o-mini',
    store: env.BOOKING_STORE || 'file',
    sheetPath: env.BOOKING_SHEET_PATH || 'data/bookings.csv',
    dataPath: env.BOOKING_DATA_PATH || 'data/bookings.json',
    googleSheetsWebhookUrl: env.GOOGLE_SHEETS_WEBHOOK_URL || '',
    leadWebhookUrl: env.LEAD_WEBHOOK_URL || '',
    escalationWebhookUrl: env.ESCALATION_WEBHOOK_URL || '',
    reminderWebhookUrl: env.REMINDER_WEBHOOK_URL || '',
    licenceKey: env.BOOKING_LICENCE_KEY || '',
    bookingSecret: env.BOOKING_SECRET || '',
    cronSecret: env.CRON_SECRET || '',
    ownerAlertEmail: env.OWNER_ALERT_EMAIL || '',
    resendApiKey: env.RESEND_API_KEY || '',
    notifyFrom: env.NOTIFY_FROM || '',
    groqVoice: env.GROQ_VOICE || 'autumn',
  };
}

/**
 * Friendly config validation: returns a list of plain-language problems
 * ("what's wrong + how to fix"), empty when the config is good to run.
 */
export function validateConfig(config) {
  const problems = [];
  const fix = (what, how) => problems.push(`${what} — fix: ${how}`);

  if (!config.businessName?.trim()) fix('Business name is missing', 'set "businessName" in config/business.json (or run: npm run setup)');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: config.timezone });
  } catch {
    fix(`Timezone "${config.timezone}" is not recognised`, 'use an IANA name like "Asia/Karachi", "Europe/London" or "America/New_York"');
  }
  if (!String(config.whatsappNumber || '').replace(/\D/g, '')) {
    fix('WhatsApp number is missing', 'set "whatsappNumber" to digits with country code, e.g. "923001234567"');
  }
  if (!Array.isArray(config.services) || !config.services.length) {
    fix('No services defined', 'add at least one service with id, name, price and durationMinutes');
  } else {
    const ids = new Set();
    for (const s of config.services) {
      if (!s.id || !s.name) fix(`A service is missing its id or name (${JSON.stringify(s)})`, 'give every service an "id" and a "name"');
      if (ids.has(s.id)) fix(`Service id "${s.id}" is used twice`, 'make every service id unique');
      ids.add(s.id);
      if (!(s.durationMinutes > 0)) fix(`Service "${s.name || s.id}" has no duration`, 'set "durationMinutes" to a positive number, e.g. 30');
      if (!s.price) fix(`Service "${s.name || s.id}" has no price`, 'set "price" (use "free" if it costs nothing) — the agent never invents prices');
    }
    for (const member of config.staff || []) {
      for (const sid of member.services || []) {
        if (!ids.has(sid)) fix(`Staff member "${member.name}" offers unknown service "${sid}"`, 'match the service ids defined above');
      }
    }
  }
  for (const [day, windows] of Object.entries(config.businessHours || {})) {
    for (const [open, close] of windows || []) {
      if (!/^\d{2}:\d{2}$/.test(open) || !/^\d{2}:\d{2}$/.test(close) || open >= close) {
        fix(`Opening hours for ${day} look wrong ("${open}–${close}")`, 'use 24-hour "HH:MM" with opening before closing, e.g. ["09:00", "18:00"]');
      }
    }
  }
  if (!(config.lookaheadDays > 0)) fix('lookaheadDays must be positive', 'set it to how many days ahead visitors may book, e.g. 14');
  if (!(config.noticeWindowHours >= 0)) fix('noticeWindowHours must be 0 or more', 'set your reschedule/cancel policy window in hours, e.g. 24');
  return problems;
}

/**
 * Load config/business.json when present (written by `npm run setup`),
 * otherwise fall back to the fictional demo business. Returns
 * { config, problems, source } — never throws on a missing file.
 */
export async function loadBusinessConfig(path = 'config/business.json') {
  const { readFile } = await import('node:fs/promises');
  try {
    const userConfig = JSON.parse(await readFile(path, 'utf8'));
    const config = resolveConfig(userConfig);
    return { config, problems: validateConfig(config), source: path };
  } catch (err) {
    if (err.code !== 'ENOENT') {
      return {
        config: resolveConfig(),
        problems: [`Could not read ${path} (${err.message}) — fix: check the file is valid JSON, or delete it and run: npm run setup`],
        source: 'demo (fallback)',
      };
    }
    const config = resolveConfig();
    return { config, problems: validateConfig(config), source: 'demo business (run: npm run setup to use your own)' };
  }
}
