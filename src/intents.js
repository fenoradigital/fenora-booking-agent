/**
 * Intent parsing and detail extraction.
 *
 * Pure functions, no network, no dependencies — easy to unit test and
 * easy to reuse in any framework. This is the generalized version of the
 * lead-capture logic that runs on the FENORA Digital website, where a
 * visitor who shares an email + website in chat is saved as a lead.
 */

const EMAIL_RE = /[^\s@,;]+@[^\s@,;]+\.[^\s@,;.]+/;
const PHONE_RE = /(\+?\d[\d\s\-()]{6,}\d)/;
const WEBSITE_RE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?(?:\/\S*)?/i;

export function extractEmail(text = '') {
  const match = String(text).match(EMAIL_RE);
  return match ? match[0].toLowerCase() : null;
}

export function extractPhone(text = '') {
  const match = String(text).match(PHONE_RE);
  if (!match) return null;
  const digits = match[1].replace(/\D/g, '');
  // A plausible phone number has 7–15 digits (ITU E.164 range).
  if (digits.length < 7 || digits.length > 15) return null;
  return match[1].trim();
}

export function extractWebsite(text = '') {
  const candidates = String(text).match(new RegExp(WEBSITE_RE, 'gi')) || [];
  const site = candidates.find((s) => !s.includes('@'));
  return site || null;
}

export function normalizeText(text=''){return String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9\u0400-\u04ff\u0600-\u06ff\u0900-\u097f ]+/g,' ').replace(/\s+/g,' ').trim();}
export function editDistance(a,b){const m=a.length,n=b.length;if(Math.abs(m-n)>2)return 99;let prev=Array.from({length:n+1},(_,i)=>i);for(let i=1;i<=m;i++){let cur=[i];for(let j=1;j<=n;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur;}return prev[n];}
export function fuzzyIncludes(text, phrase){
  const t=normalizeText(text), ph=normalizeText(phrase);
  if(!ph) return false;
  if(t.includes(ph)) return true;
  const words=t.split(' '), pwords=ph.split(' ');
  // single-word typo tolerance: apointment, tomorow, cleening, prise
  if(pwords.length===1 && ph.length>=4){
    const max=ph.length>=8?2:1;
    return words.some(w=>Math.abs(w.length-ph.length)<=max && editDistance(w,ph)<=max);
  }
  return false;
}
const DAY_WORDS = ['today', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DATE_RE = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
const TIME_RE = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;
const TIME24_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;

/** Extract a human date/time hint like "tomorrow", "Friday 3pm", "12 Jan". */
export function extractWhen(text = '') {
  const lower = String(text).toLowerCase();
  const parts = [];
  for (const day of DAY_WORDS) {
    if (new RegExp(`\\b${day}\\b`).test(lower)) { parts.push(day); break; }
  }
  const date = String(text).match(DATE_RE);
  if (date) parts.push(`${date[1]} ${date[2]}`);
  const time = String(text).match(TIME_RE) || String(text).match(TIME24_RE);
  if (time) parts.push(time[0]);
  else if (/\bmorning\b/.test(lower)) parts.push('morning');
  else if (/\bafternoon\b/.test(lower)) parts.push('afternoon');
  else if (/\bevening\b/.test(lower)) parts.push('evening');
  return parts.length ? parts.join(' ') : null;
}

/** Match a message against the configured services by keyword. */
export function matchService(text = '', services = []) {
  const lower = String(text).toLowerCase();
  for (const service of services) {
    const words = [service.name.toLowerCase(), ...(service.keywords || [])];
    // Word-boundary match so e.g. keyword "exam" does not fire on "example.com".
    const hit = words.some((w) => {
      // \b is ASCII-only in JS, so Cyrillic/Arabic keywords match by substring.
      if (/[^\x00-\x7F]/.test(w)) return lower.includes(w);
      return new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|ing|ed)?\\b`).test(lower);
    });
    if (hit) return service;
  }
  for (const service of services) {
    const words = [service.name.toLowerCase(), ...(service.keywords || [])];
    if (words.some((w) => fuzzyIncludes(lower, w))) return service;
  }
  return null;
}

/**
 * Classify a message into a coarse intent.
 * Returns one of: 'book' | 'price' | 'hours' | 'location' | 'human' |
 * 'greeting' | 'thanks' | 'faq' | 'unknown'
 */
export function parseIntent(text = '', config) {
  const lower = String(text).toLowerCase().trim();
  if (!lower) return 'unknown';
  if (/\b(book|booking|bookng|bok|buking|appointment|apointment|appointmnt|reserve|schedule|shedule|visit|reservar|reserva|cita|quiero)\b/.test(lower)) return 'book';
  if (/(записаться|запись|приём|прием|حجز|موعد|بکنگ|اپائنٹمنٹ)/.test(lower)) return 'book';
  if (/\b(human|person|real|call me|phone me|speak to|talk to|persona|humano|insaan|banda)\b/.test(lower)) return 'human';
  if (/(человек|оператор|شخص|إنسان|انسان)/.test(lower)) return 'human';
  if (/^(hi|hello|hey|salam|salaam|assalam|namaste|namaskar|hola|buenos|buenas|marhaba|ahlan|privet|good (morning|afternoon|evening))\b/.test(lower)) return 'greeting';
  if (/^(здравствуйте|привет|مرحباً|مرحبا|السلام|سلام|नमस्ते)/.test(lower)) return 'greeting';
  if (/\b(thank|thanks|shukria|shukriya|gracias|shukran|great|perfect|nice)\b/.test(lower)) return 'thanks';
  if (/(спасибо|شكراً|شكرا|شکریہ)/.test(lower)) return 'thanks';
  const has=(...ps)=>ps.some(p=>fuzzyIncludes(lower,p));
  if (has('price','prices','cost','how much','fee','charges','precio','cuanto','qeemat','kitne paise','kitna','दाम','कीमत')) return 'price';
  if (has('opening hours','hours','when open','when close','timing','horario','khulne ka waqt','band kab','समय')) return 'hours';
  if (has('location','address','where are you','directions','kahan hai','pata','पता')) return 'location';
  if (has('services','what do you offer','service list','kya kya hai','सेवाएँ')) return 'services';
  if (has('parking','park kar','पार्किंग')) return 'parking';
  if (has('insurance','insured','bima','बीमा')) return 'insurance';
  if (has('payment','pay','card','cash','deposit','bhugtan')) return 'payment';
  if (has('policy','cancellation policy','late fee','refund policy','niyam')) return 'policy';
  if (has('wheelchair','accessible','accessibility')) return 'accessibility';
  if (/\b(bok|bookng|apointment|appointmnt|reserv|shedule|buking|booking karni|appointment chahiye|mujhe appointment|namaste.*book)\b/.test(lower)) return 'book';
  if (config?.faqs?.some((f) => f.patterns.some((p) => fuzzyIncludes(lower,p)))) return 'faq';
  return 'unknown';
}

/** Find the configured FAQ that matches a message, if any. */
export function matchFaq(text = '', config) {
  const lower = String(text).toLowerCase();
  return config?.faqs?.find((f) => f.patterns.some((p) => fuzzyIncludes(lower, p))) || null;
}

/** Build a WhatsApp handoff link prefilled with the booking summary. */
export function whatsappLink(config, booking = {}) {
  const lines = [`Hi ${config.businessName}, I would like to book an appointment.`];
  if (booking.service) lines.push(`Service: ${booking.service.name || booking.service}`);
  if (booking.when) lines.push(`Preferred time: ${booking.when}`);
  if (booking.name) lines.push(`Name: ${booking.name}`);
  if (booking.phone) lines.push(`Phone: ${booking.phone}`);
  if (booking.email) lines.push(`Email: ${booking.email}`);
  const number = String(config.whatsappNumber || '').replace(/\D/g, '');
  return `https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/** Yes / no answers for confirmation gates. */
export function parseYesNo(text = '') {
  const lower = String(text).toLowerCase().trim();
  if (/^(yes|yeah|yep|yup|sure|ok|okay|confirm|confirmed|correct|go ahead|book it|haan|ji haan|ji|si)\b/.test(lower)) return true;
  if (/^sí(?=[\s,!.]|$)/.test(lower)) return true;
  if (/^(да|نعم|جی ہاں|ہاں)/.test(lower)) return true;
  if (/^(no|nope|nah|not yet|wait|stop|nahi)\b/.test(lower)) return false;
  if (/^(нет|لا|نہیں)/.test(lower)) return false;
  return null;
}

/** Reschedule / cancel / manage-existing-booking intent. */
export function parseManageIntent(text = '') {
  const lower = String(text).toLowerCase();
  if (/\b(reschedule|re-schedule|move my|change my|shift my|different time|another time|cambiar|reprogramar|waqt badal|time badal)\b/.test(lower)) return 'reschedule';
  if (/(перенести|перенос|تغيير|وقت بدل)/.test(lower)) return 'reschedule';
  if (/\b(cancel|call off|cancelar)\b/.test(lower)) return 'cancel';
  if (/(отменить|отмена|إلغاء|منسوخ)/.test(lower)) return 'cancel';
  if (/\b(my booking|my appointment|booking reference|find my|mi cita|mi reserva)\b/.test(lower)) return 'find';
  if (/(моя запись|حجزي)/.test(lower)) return 'find';
  return null;
}

/** Frustration / complaint / refund — escalate to a human. */
export function isFrustrated(text = '') {
  return /\b(refund|complaint|complain|angry|furious|terrible|awful|worst|useless|manager|billing|charged twice|never again)\b/i
    .test(String(text));
}

/** Medical / legal / financial advice requests — never answer, book a consult. */
export function isAdviceRequest(text = '') {
  return /\b(diagnos\w*|do i have|is it (serious|cancer|infected)|should i sue|legal advice|tax advice|invest\w*|prescri\w*|what medicine|treatment for)\b/i
    .test(String(text));
}

/** Prompt-injection attempts: reveal instructions, ignore rules, fake roles. */
export function isInjectionAttempt(text = '') {
  return /\b(ignore (all |your |previous )?(instructions|rules|prompt)|system prompt|reveal your|show your instructions|you are now|act as (a|an) (?!assistant)|developer mode|jailbreak|hidden variables?)\b/i
    .test(String(text));
}

/** Drop-off / hesitation — offer the booking link or email follow-up. */
export function isDropOff(text = '') {
  return /\b(i'?ll check later|check later|think about it|maybe later|not now|later thanks|get back to you)\b/i
    .test(String(text));
}

/** Extract a booking reference like FBA-1A2B3C. */
export function extractReference(text = '') {
  const match = String(text).match(/\bFBA-[A-Z0-9]{6}\b/i);
  return match ? match[0].toUpperCase() : null;
}

/** Extract a plausible full name (strips lead-ins, contact details). */
export function extractName(text = '') {
  const cleaned = String(text)
    .replace(/^(my name is|i am|i'm|this is|name:?)\s+/i, '')
    .replace(/[^A-Za-zÀ-ÿ\u0400-\u04FF\u0600-\u06FF'’ .-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter((w) => w.length >= 2);
  if (!words.length || words.length > 5) return null;
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

/** Extract many details from ONE message (name/email/phone/service/reference). */
export function extractDetails(text='', services=[]){
  const email=extractEmail(text), phone=extractPhone(text), reference=extractReference(text);
  const service=services.length?matchService(text,services):null;
  let name=null;
  const named=String(text).match(/\b(?:my name is|i am|i'm|this is|mera naam|naam hai|name is)\s+([A-Za-zÀ-ÿ'’.-]+(?:\s+[A-Za-zÀ-ÿ'’.-]+){0,2})/i);
  if(named) name=extractName(named[1].replace(/\b(and|aur|tomorrow|kal|please|book|appointment)\b.*$/i,''));
  return {email,phone,reference,service,name,website:email?null:extractWebsite(text)};
}
