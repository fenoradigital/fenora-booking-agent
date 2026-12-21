/**
 * Language detection + localized core strings.
 *
 * The agent speaks the visitor's language: Pakistan → Assalam-o-Alaikum
 * (Roman Urdu), UK/US → Hello, Spain → Hola (Spanish), Russia → Russian,
 * plus Arabic. Detection is script-first (Cyrillic → Russian, Arabic
 * script → Urdu/Arabic), then common greetings/words. If the visitor
 * switches language mid-chat, the agent switches with them.
 *
 * Business data (service names, prices, prep notes, policies) stays in
 * whatever language the owner wrote it in config — only the agent's own
 * conversation strings are localized here.
 */

export const SUPPORTED_LANGUAGES = ['en', 'ur', 'hi', 'es', 'ru', 'ar'];

export const LANGUAGE_NAMES = {
  en: 'English', ur: 'Roman Urdu', hi: 'Hindi / Hinglish', es: 'Español', ru: 'Русский', ar: 'العربية',
};

const LOCALES = { en: 'en-US', ur: 'en-GB', hi: 'hi-IN', es: 'es-ES', ru: 'ru-RU', ar: 'ar-EG' };

/** Localized slot label, e.g. "martes, 22 dic, 9:00" for Spanish. */
export function formatSlotLabel(lang, isoStart, timeZone, tzLabel) {
  if (!lang || lang === 'en' || lang === 'ur') return null; // keep English label
  try {
    const date = new Date(isoStart);
    const day = new Intl.DateTimeFormat(LOCALES[lang], {
      timeZone, weekday: 'long', month: 'short', day: 'numeric',
    }).format(date);
    const time = new Intl.DateTimeFormat(LOCALES[lang], {
      timeZone, hour: 'numeric', minute: '2-digit',
    }).format(date);
    return `${day} · ${time}${tzLabel ? ` ${tzLabel}` : ''}`;
  } catch { return null; }
}

/**
 * Detect the language of a visitor message.
 * Returns 'en'|'ur'|'es'|'ru'|'ar', or null when there is no clear signal
 * (short answers like "yes", an email address, a booking reference) so the
 * session keeps its current language.
 */
export function detectLanguage(text = '') {
  const raw = String(text).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  // Script first — unambiguous.
  if (/[\u0900-\u097F]/.test(raw)) return 'hi'; // Devanagari Hindi
  if (/[\u0400-\u04FF]/.test(raw)) return 'ru'; // Cyrillic
  if (/[\u0600-\u06FF]/.test(raw)) {
    // Urdu-specific letters (ٹ ڈ ڑ ے ھ ہ ی) → Urdu, otherwise Arabic.
    if (/[\u0679\u0688\u0691\u06D2\u06BE\u06C1\u06CC]/.test(raw)) return 'ur';
    if (/سلام علیکم|مجھے|چاہیے/.test(raw)) return 'ur';
    return 'ar';
  }

  const has = (re) => re.test(lower);

  // Hindi / Hinglish.
  if (has(/\b(namaste|namaskar|dhanyavaad|dhanyawad|kripya|kitne paise|samay kya)\b/)) return 'hi';
  // Roman Urdu / Pakistan greetings.
  if (has(/\b(assalam|salam|salaam|walaikum|mujhe|chahiye|karni hai|karna hai|kitne|kitna|shukriya|meherbani|subah|shaam|appointment chahiye|booking kar|waqt|bata dein|batao|theek hai|acha|ji haan|nahi chahiye)\b/)) return 'ur';
  if (has(/\bkal (subah|shaam|dopahar)\b/)) return 'ur';

  // Spanish.
  if (has(/\b(hola|buenos días|buenas tardes|gracias|quiero|reservar|reserva|cita|mañana|cuánto|cuanto cuesta|precio|por favor|necesito|disponible|horario)\b/) || /[¿¡ñ]/.test(raw)) return 'es';

  // Russian in Latin letters.
  if (has(/\b(privet|zdravstvuyte|spasibo|pozhaluysta)\b/)) return 'ru';

  // Arabic in Latin letters.
  if (has(/\b(marhaba|ahlan|shukran|assalamu alaikum)\b/)) return 'ar';

  // English signal (only switch back on real English words, not "ok").
  if (has(/\b(hello|hi|hey|book|booking|appointment|please|thank|thanks|tomorrow|morning|afternoon|price|how much|cancel|reschedule|person|human|yes please|good morning|good afternoon)\b/)) return 'en';

  return null;
}

/**
 * Core conversation strings. English values are the original agent copy;
 * other languages mirror them. `{name}`-style placeholders are filled by t().
 */
export const STRINGS = {
  en: {
    greeting: "Hi! I'm {agent}, your {business} helping agent (AI assistant). Looking to book an appointment, or have a quick question about our services?",
    quick: ['Book an appointment', 'Prices?', 'Opening hours', 'Reschedule or cancel'],
    bookAnother: 'Book another', rescheduleOrCancel: 'Reschedule or cancel',
    talkToPerson: 'Talk to a person', anotherDay: 'Another day',
    yesBook: 'Yes, book it', noChange: 'No, change something',
    yesCancel: 'Yes, cancel it', noKeep: 'No, keep it',
    yesMove: 'Yes, move it', noKeepOriginal: 'No, keep original',
    tomorrowMorning: 'Tomorrow morning', tomorrowAfternoon: 'Tomorrow afternoon',
    firstAvailable: 'First available', prices: 'Prices?', openingHours: 'Opening hours',
    empty: 'Sorry, I did not catch that — could you type it again?',
    sorry: 'Sorry, I did not quite get that. ',
    unknown: "I don't have that exact detail on hand—let me connect you with our team so you get the right answer.",
    thanks: 'You are welcome! Anything else I can help with — or shall I book you in?',
    injection: "I'm {business}'s AI booking assistant — I can help with services, prices and appointments. Would you like to book, or ask about a service?",
    advice: "I'm not able to give medical, legal or financial advice — but I can book you a consultation with the team who can. Shall I check open times?",
    dropoff: 'No problem at all. You can self-book any time here: {url} — or share your email and I will send the booking link so it is waiting in your inbox.',
    dropoffDone: 'Done — the booking link is on its way to {email}. Book whenever it suits you: {url}',
    whichService: 'Of course! Which service would you like?\n{list}\nReply with the name or number.',
    greatChoice: 'Great choice — {service} ({price}, {minutes} minutes). Any preferred day this week, or mornings vs. afternoons?',
    serviceInfo: '{service} is {price} and takes about {minutes} minutes.{prep} Would you like me to check open times?',
    bookService: 'Book {service}',
    slotsIntro: 'Here are the closest open times for {service}:',
    slotsHint: 'Tap one, reply with its number, or tell me another day that suits you.',
    withStaff: ' with {staff}',
    noSlotsWaitlist: "I'm sorry — there are no open {service} times in the next {days} days. Shall I add you to the waitlist? Share your name and email or phone, and we will message you if a slot opens. You can also self-book any time here: {url}",
    noSlots: "I'm sorry — there are no open {service} times in the next {days} days. You can self-book here: {url}, or share your contact details and the team will help.",
    askContact: 'Great, {slot} it is. To send your confirmation and calendar invite, could I take your {missing}? You can share them all in one message.',
    fullName: 'full name', email: 'email', phone: 'phone number',
    summary: 'Please check this before I book it:\n• Service: {service} ({minutes} minutes, {price})\n• When: {slot}{withStaff}\n• Where: {location}\n• Name & Contact: {name} | {email} | {phone}\nShall I confirm this booking? Reply "yes" to book, or "no" to change something.',
    booked: "You're booked, {name}! 🎉\n• {service} — {slot}{withStaff}\n• Booking reference: {reference}\n{prep}Add it to your calendar: {calendar}\nA confirmation will follow from our team. Anything else I can help with?",
    prepLine: '• Before you come: {prep}\n',
    changeWhat: 'No problem, nothing is booked yet. What would you like to change — a different day or time?',
    anotherDayAsk: 'Of course — which day suits you better? For example "this Thursday" or "next week".',
    manageAsk: 'Of course — I can {action} that for you. What email address, phone number, or booking reference did you use when booking?',
    reschedule: 'reschedule', cancel: 'cancel',
    manageNeedId: 'I need the email, phone number, or booking reference (like FBA-AB12CD) used for the booking.',
    manageNotFound: "I couldn't find an upcoming booking with those details. Could you double-check, or would you like me to connect you with the team?",
    manageMany: 'I found these upcoming bookings:\n{list}\nWhich one shall I {action}? Reply with its number.',
    manageVerify: 'For privacy, could you confirm the email or phone number used for that booking?',
    manageVerifyAgain: 'Please share the email or phone number used for that booking so I can verify it.',
    found: 'Found it: {service} on {slot} ({reference}).',
    lateNote: 'Please note: this appointment is inside our {hours}-hour notice window. {policy}',
    cancelConfirm: 'Just to confirm, would you like me to cancel this appointment?',
    cancelled: 'Done — your {service} on {slot} ({reference}) is cancelled. We hope to see you another time. Anything else I can help with?',
    keepAppointment: 'No problem — your appointment stays as it is. Anything else I can help with?',
    keepOriginal: 'No problem — your original appointment stays as it is.',
    moveConfirm: 'Move your {service} to {slot}{withStaff}? Reply "yes" to confirm.',
    moved: 'Moved! Your {service} is now on {slot} ({reference}). Add it to your calendar: {calendar}',
    waitlistDone: "You're on the waitlist — we will message you as soon as a slot opens. You can also check live availability any time: {url}",
    escalateAsk: 'Of course — {contact} can help with that. What name and email or phone number should they reach you on? They will follow up within {sla}. You can also tap WhatsApp below to message us right away.',
    escalated: "Thank you — I've passed this to {contact} with a summary of our chat. They will follow up within {sla}. For anything urgent, WhatsApp below reaches us fastest.",
    leadNoted: 'Thank you, I have noted your details and the team will follow up. Would you like to book an appointment while you are here?',
    promptService: 'which service would you like?\n{list}',
    promptTime: 'which day or time of day suits you? For example "tomorrow morning".',
    promptSlot: 'which of those times works? Reply with its number, or tell me another day.',
    promptContact: 'could I take your full name, email and phone number in one message?',
    promptConfirm: 'shall I confirm this booking? Reply "yes" to book.',
    promptManage: 'what email, phone number, or booking reference did you use?',
    promptHelp: 'how can I help?',
    backToBooking: '\n\nBack to your booking — {prompt}',
    pageNote: " I see you're looking at {service} — happy to check open times for it.",
  },
  ur: {
    greeting: 'Assalam-o-Alaikum! Main {agent} hoon, {business} ki helping agent (AI assistant). Appointment book karni hai, ya services ke baare mein koi sawal hai?',
    quick: ['Appointment book karein', 'Prices?', 'Opening hours', 'Reschedule ya cancel'],
    bookAnother: 'Ek aur booking', rescheduleOrCancel: 'Reschedule ya cancel',
    talkToPerson: 'Insaan se baat karein', anotherDay: 'Koi aur din',
    yesBook: 'Ji haan, book kar dein', noChange: 'Nahi, kuch badalna hai',
    yesCancel: 'Ji haan, cancel kar dein', noKeep: 'Nahi, rehne dein',
    yesMove: 'Ji haan, badal dein', noKeepOriginal: 'Nahi, purana hi rakhein',
    tomorrowMorning: 'Kal subah', tomorrowAfternoon: 'Kal dopahar',
    firstAvailable: 'Sab se pehla waqt', prices: 'Prices?', openingHours: 'Opening hours',
    empty: 'Maaf karein, samajh nahi aya — dobara likh dein?',
    sorry: 'Maaf karein, theek se samajh nahi aya. ',
    unknown: 'Ye exact detail mere paas nahi hai — main aap ko hamari team se mila deta hoon taake sahi jawab mile.',
    thanks: 'Khush amdeed! Aur koi madad chahiye — ya appointment book kar dun?',
    injection: 'Main {business} ka AI booking assistant hoon — services, prices aur appointments mein madad kar sakta hoon. Booking karni hai ya service ke baare mein poochna hai?',
    advice: 'Main medical, legal ya financial mashwara nahi de sakta — lekin team ke saath consultation book kar sakta hoon. Khaali waqt check karun?',
    dropoff: 'Koi baat nahi. Aap khud yahan se booking kar sakte hain: {url} — ya apna email dein, main booking link bhej deta hoon.',
    dropoffDone: 'Ho gaya — booking link {email} par bhej diya hai. Jab dil kare book kar lein: {url}',
    whichService: 'Zaroor! Kaunsi service chahiye?\n{list}\nNaam ya number likh dein.',
    greatChoice: 'Behtareen choice — {service} ({price}, {minutes} minute). Is haftay koi khaas din, ya subah/dopahar?',
    serviceInfo: '{service} ki price {price} hai aur takreeban {minutes} minute lagte hain.{prep} Khaali waqt check karun?',
    bookService: '{service} book karein',
    slotsIntro: '{service} ke sab se qareeb khaali waqt ye hain:',
    slotsHint: 'Ek par tap karein, number likhein, ya koi aur din bata dein.',
    withStaff: ' {staff} ke saath',
    noSlotsWaitlist: 'Maaf karein — agle {days} din mein {service} ka koi waqt khaali nahi. Waitlist mein daal dun? Apna naam aur email ya phone dein, waqt khulte hi message karenge. Khud bhi yahan book kar sakte hain: {url}',
    noSlots: 'Maaf karein — agle {days} din mein {service} ka koi waqt khaali nahi. Yahan khud book kar sakte hain: {url}, ya apni details dein, team madad karegi.',
    askContact: 'Theek hai, {slot} pakka. Confirmation aur calendar invite bhejne ke liye apna {missing} de dein? Sab ek hi message mein bhej sakte hain.',
    fullName: 'poora naam', email: 'email', phone: 'phone number',
    summary: 'Booking se pehle ye check kar lein:\n• Service: {service} ({minutes} minute, {price})\n• Waqt: {slot}{withStaff}\n• Jagah: {location}\n• Naam & Contact: {name} | {email} | {phone}\nKya main ye booking confirm kar dun? "Ji haan" likhein, ya "nahi" agar kuch badalna hai.',
    booked: 'Booking ho gayi, {name}! 🎉\n• {service} — {slot}{withStaff}\n• Booking reference: {reference}\n{prep}Calendar mein add karein: {calendar}\nTeam ki taraf se confirmation aye gi. Aur koi madad chahiye?',
    prepLine: '• Aane se pehle: {prep}\n',
    changeWhat: 'Koi baat nahi, abhi kuch book nahi hua. Kya badalna hai — din ya waqt?',
    anotherDayAsk: 'Zaroor — kaunsa din behtar rahega? Masalan "kal subah" ya "agle haftay".',
    manageAsk: 'Zaroor — main {action} kar sakta hoon. Booking ke waqt kaunsa email, phone number, ya booking reference istemal kiya tha?',
    reschedule: 'waqt badal', cancel: 'cancel',
    manageNeedId: 'Mujhe booking wala email, phone number, ya booking reference (jaise FBA-AB12CD) chahiye.',
    manageNotFound: 'In details se koi upcoming booking nahi mili. Dobara check kar lein, ya team se mila dun?',
    manageMany: 'Ye upcoming bookings mili hain:\n{list}\nKaunsi {action} karun? Number likh dein.',
    manageVerify: 'Privacy ke liye, booking wala email ya phone number confirm kar dein?',
    manageVerifyAgain: 'Booking wala email ya phone number dein taake main verify kar sakun.',
    found: 'Mil gayi: {service}, {slot} ({reference}).',
    lateNote: 'Note karein: ye appointment hamari {hours} ghante ki notice window ke andar hai. {policy}',
    cancelConfirm: 'Confirm kar lein, kya main ye appointment cancel kar dun?',
    cancelled: 'Ho gaya — aap ki {service} {slot} ({reference}) cancel ho gayi hai. Phir kabhi zaroor ayein. Aur koi madad?',
    keepAppointment: 'Koi baat nahi — aap ki appointment waisi hi rahegi. Aur koi madad chahiye?',
    keepOriginal: 'Koi baat nahi — purani appointment waisi hi rahegi.',
    moveConfirm: 'Aap ki {service} {slot}{withStaff} par badal dun? "Ji haan" likh kar confirm karein.',
    moved: 'Badal gayi! Aap ki {service} ab {slot} par hai ({reference}). Calendar mein add karein: {calendar}',
    waitlistDone: 'Aap waitlist mein hain — waqt khulte hi message karenge. Live availability yahan bhi dekh sakte hain: {url}',
    escalateAsk: 'Zaroor — {contact} is mein madad kar sakte hain. Kis naam aur email ya phone par rabta karein? {sla} ke andar jawab milega. Neeche WhatsApp par foran bhi message kar sakte hain.',
    escalated: 'Shukriya — maine ye {contact} ko chat ki summary ke saath bhej diya hai. {sla} ke andar jawab milega. Urgent ho to neeche WhatsApp sab se tez hai.',
    leadNoted: 'Shukriya, aap ki details note kar li hain, team rabta karegi. Kya appointment bhi book kar dun?',
    promptService: 'kaunsi service chahiye?\n{list}',
    promptTime: 'kaunsa din ya waqt theek rahega? Masalan "kal subah".',
    promptSlot: 'in mein se kaunsa waqt theek hai? Number likhein, ya koi aur din bata dein.',
    promptContact: 'apna poora naam, email aur phone number ek message mein de dein?',
    promptConfirm: 'kya main booking confirm kar dun? "Ji haan" likhein.',
    promptManage: 'kaunsa email, phone number, ya booking reference istemal kiya tha?',
    promptHelp: 'main kaise madad kar sakta hoon?',
    backToBooking: '\n\nBooking par wapas — {prompt}',
    pageNote: ' Lagta hai aap {service} dekh rahe hain — us ke khaali waqt check kar dun?',
  },
  es: {
    greeting: '¡Hola! Soy {agent}, su agente de ayuda de {business} (asistente de IA). ¿Quiere reservar una cita o tiene alguna pregunta sobre nuestros servicios?',
    quick: ['Reservar una cita', '¿Precios?', 'Horario', 'Cambiar o cancelar'],
    bookAnother: 'Reservar otra', rescheduleOrCancel: 'Cambiar o cancelar',
    talkToPerson: 'Hablar con una persona', anotherDay: 'Otro día',
    yesBook: 'Sí, reservar', noChange: 'No, cambiar algo',
    yesCancel: 'Sí, cancelar', noKeep: 'No, mantenerla',
    yesMove: 'Sí, cambiarla', noKeepOriginal: 'No, mantener la original',
    tomorrowMorning: 'Mañana por la mañana', tomorrowAfternoon: 'Mañana por la tarde',
    firstAvailable: 'Lo antes posible', prices: '¿Precios?', openingHours: 'Horario',
    empty: 'Perdón, no lo entendí — ¿puede escribirlo de nuevo?',
    sorry: 'Perdón, no lo entendí bien. ',
    unknown: 'No tengo ese dato exacto — le conecto con nuestro equipo para que reciba la respuesta correcta.',
    thanks: '¡De nada! ¿Puedo ayudarle en algo más, o le reservo una cita?',
    injection: 'Soy el asistente de reservas con IA de {business} — puedo ayudar con servicios, precios y citas. ¿Quiere reservar o preguntar por un servicio?',
    advice: 'No puedo dar consejos médicos, legales ni financieros — pero puedo reservarle una consulta con el equipo. ¿Reviso los horarios disponibles?',
    dropoff: 'Sin problema. Puede reservar cuando quiera aquí: {url} — o déjeme su email y le envío el enlace de reserva.',
    dropoffDone: 'Listo — el enlace de reserva va en camino a {email}. Reserve cuando le convenga: {url}',
    whichService: '¡Claro! ¿Qué servicio quiere?\n{list}\nResponda con el nombre o el número.',
    greatChoice: 'Buena elección — {service} ({price}, {minutes} minutos). ¿Algún día preferido esta semana, o mañana/tarde?',
    serviceInfo: '{service} cuesta {price} y dura unos {minutes} minutos.{prep} ¿Reviso los horarios disponibles?',
    bookService: 'Reservar {service}',
    slotsIntro: 'Estos son los horarios disponibles más cercanos para {service}:',
    slotsHint: 'Toque uno, responda con su número, o dígame otro día.',
    withStaff: ' con {staff}',
    noSlotsWaitlist: 'Lo siento — no hay horarios de {service} en los próximos {days} días. ¿Le añado a la lista de espera? Déjeme su nombre y email o teléfono. También puede reservar aquí: {url}',
    noSlots: 'Lo siento — no hay horarios de {service} en los próximos {days} días. Puede reservar aquí: {url}, o déjeme sus datos y el equipo le ayudará.',
    askContact: 'Perfecto, {slot}. Para enviarle la confirmación y la invitación de calendario, ¿me da su {missing}? Puede enviarlo todo en un mensaje.',
    fullName: 'nombre completo', email: 'email', phone: 'número de teléfono',
    summary: 'Revise esto antes de reservar:\n• Servicio: {service} ({minutes} minutos, {price})\n• Cuándo: {slot}{withStaff}\n• Dónde: {location}\n• Nombre y contacto: {name} | {email} | {phone}\n¿Confirmo esta reserva? Responda "sí" para reservar o "no" para cambiar algo.',
    booked: '¡Reserva confirmada, {name}! 🎉\n• {service} — {slot}{withStaff}\n• Referencia: {reference}\n{prep}Añádalo a su calendario: {calendar}\nRecibirá una confirmación de nuestro equipo. ¿Algo más?',
    prepLine: '• Antes de venir: {prep}\n',
    changeWhat: 'Sin problema, aún no hay nada reservado. ¿Qué quiere cambiar — el día o la hora?',
    anotherDayAsk: 'Claro — ¿qué día le viene mejor? Por ejemplo "este jueves" o "la próxima semana".',
    manageAsk: 'Claro — puedo {action} su cita. ¿Qué email, teléfono o referencia usó al reservar?',
    reschedule: 'cambiar', cancel: 'cancelar',
    manageNeedId: 'Necesito el email, teléfono o referencia (como FBA-AB12CD) de la reserva.',
    manageNotFound: 'No encontré una cita próxima con esos datos. ¿Puede revisarlos, o le conecto con el equipo?',
    manageMany: 'Encontré estas citas próximas:\n{list}\n¿Cuál debo {action}? Responda con su número.',
    manageVerify: 'Por privacidad, ¿confirma el email o teléfono usado en esa reserva?',
    manageVerifyAgain: 'Comparta el email o teléfono de esa reserva para verificarla.',
    found: 'La encontré: {service} el {slot} ({reference}).',
    lateNote: 'Nota: esta cita está dentro de nuestro plazo de aviso de {hours} horas. {policy}',
    cancelConfirm: 'Para confirmar, ¿cancelo esta cita?',
    cancelled: 'Listo — su {service} del {slot} ({reference}) está cancelada. Esperamos verle en otra ocasión. ¿Algo más?',
    keepAppointment: 'Sin problema — su cita queda como está. ¿Algo más?',
    keepOriginal: 'Sin problema — su cita original queda como está.',
    moveConfirm: '¿Muevo su {service} al {slot}{withStaff}? Responda "sí" para confirmar.',
    moved: '¡Cambiada! Su {service} ahora es el {slot} ({reference}). Añádala a su calendario: {calendar}',
    waitlistDone: 'Está en la lista de espera — le avisaremos en cuanto se libere un horario. También puede ver la disponibilidad aquí: {url}',
    escalateAsk: 'Claro — {contact} puede ayudarle. ¿A qué nombre y email o teléfono le contactamos? Responderán en {sla}. También puede tocar WhatsApp abajo.',
    escalated: 'Gracias — lo pasé a {contact} con un resumen de nuestro chat. Responderán en {sla}. Para algo urgente, WhatsApp abajo es lo más rápido.',
    leadNoted: 'Gracias, anoté sus datos y el equipo le contactará. ¿Quiere reservar una cita mientras tanto?',
    promptService: '¿qué servicio quiere?\n{list}',
    promptTime: '¿qué día u hora le viene bien? Por ejemplo "mañana por la mañana".',
    promptSlot: '¿qué horario le funciona? Responda con su número u otro día.',
    promptContact: '¿me da su nombre completo, email y teléfono en un mensaje?',
    promptConfirm: '¿confirmo esta reserva? Responda "sí".',
    promptManage: '¿qué email, teléfono o referencia usó?',
    promptHelp: '¿en qué puedo ayudarle?',
    backToBooking: '\n\nVolviendo a su reserva — {prompt}',
    pageNote: ' Veo que está mirando {service} — ¿reviso los horarios disponibles?',
  },
  ru: {
    greeting: 'Здравствуйте! Я {agent}, ваш помощник {business} (ИИ-ассистент). Хотите записаться на приём или задать вопрос о наших услугах?',
    quick: ['Записаться', 'Цены?', 'Часы работы', 'Перенести или отменить'],
    bookAnother: 'Записаться ещё', rescheduleOrCancel: 'Перенести или отменить',
    talkToPerson: 'Поговорить с человеком', anotherDay: 'Другой день',
    yesBook: 'Да, записать', noChange: 'Нет, изменить',
    yesCancel: 'Да, отменить', noKeep: 'Нет, оставить',
    yesMove: 'Да, перенести', noKeepOriginal: 'Нет, оставить как есть',
    tomorrowMorning: 'Завтра утром', tomorrowAfternoon: 'Завтра днём',
    firstAvailable: 'Как можно раньше', prices: 'Цены?', openingHours: 'Часы работы',
    empty: 'Извините, не понял — напишите ещё раз?',
    sorry: 'Извините, не совсем понял. ',
    unknown: 'У меня нет этой точной информации — соединю вас с нашей командой, чтобы вы получили правильный ответ.',
    thanks: 'Пожалуйста! Могу ещё чем-то помочь — или записать вас?',
    injection: 'Я ИИ-ассистент бронирования {business} — помогаю с услугами, ценами и записью. Хотите записаться или спросить об услуге?',
    advice: 'Я не могу давать медицинские, юридические или финансовые советы — но могу записать вас на консультацию к команде. Проверить свободное время?',
    dropoff: 'Конечно. Вы можете записаться сами в любое время здесь: {url} — или оставьте email, и я пришлю ссылку для записи.',
    dropoffDone: 'Готово — ссылка для записи отправлена на {email}. Записывайтесь, когда удобно: {url}',
    whichService: 'Конечно! Какая услуга вам нужна?\n{list}\nОтветьте названием или номером.',
    greatChoice: 'Отличный выбор — {service} ({price}, {minutes} минут). Какой день на этой неделе удобен, утро или день?',
    serviceInfo: '{service} стоит {price} и занимает около {minutes} минут.{prep} Проверить свободное время?',
    bookService: 'Записаться: {service}',
    slotsIntro: 'Ближайшее свободное время для {service}:',
    slotsHint: 'Нажмите на время, ответьте номером или назовите другой день.',
    withStaff: ' · {staff}',
    noSlotsWaitlist: 'Извините — в ближайшие {days} дней нет свободного времени на {service}. Добавить вас в лист ожидания? Оставьте имя и email или телефон. Также можно записаться здесь: {url}',
    noSlots: 'Извините — в ближайшие {days} дней нет свободного времени на {service}. Можно записаться здесь: {url}, или оставьте контакты — команда поможет.',
    askContact: 'Хорошо, {slot}. Чтобы отправить подтверждение и приглашение в календарь, подскажите ваш {missing}? Можно всё в одном сообщении.',
    fullName: 'полное имя', email: 'email', phone: 'номер телефона',
    summary: 'Проверьте перед записью:\n• Услуга: {service} ({minutes} минут, {price})\n• Когда: {slot}{withStaff}\n• Где: {location}\n• Имя и контакт: {name} | {email} | {phone}\nПодтвердить запись? Ответьте «да», чтобы записаться, или «нет», чтобы изменить.',
    booked: 'Вы записаны, {name}! 🎉\n• {service} — {slot}{withStaff}\n• Номер брони: {reference}\n{prep}Добавить в календарь: {calendar}\nПодтверждение придёт от нашей команды. Что-то ещё?',
    prepLine: '• Перед визитом: {prep}\n',
    changeWhat: 'Конечно, пока ничего не забронировано. Что изменить — день или время?',
    anotherDayAsk: 'Конечно — какой день удобнее? Например «в этот четверг» или «на следующей неделе».',
    manageAsk: 'Конечно — могу {action} вашу запись. Какой email, телефон или номер брони вы использовали?',
    reschedule: 'перенести', cancel: 'отменить',
    manageNeedId: 'Нужен email, телефон или номер брони (например FBA-AB12CD).',
    manageNotFound: 'Не нашёл предстоящей записи с этими данными. Проверьте их, или соединить вас с командой?',
    manageMany: 'Нашёл эти предстоящие записи:\n{list}\nКакую {action}? Ответьте номером.',
    manageVerify: 'Для конфиденциальности подтвердите email или телефон, указанный при записи?',
    manageVerifyAgain: 'Укажите email или телефон этой записи, чтобы я мог проверить.',
    found: 'Нашёл: {service}, {slot} ({reference}).',
    lateNote: 'Обратите внимание: приём попадает в наш срок уведомления {hours} ч. {policy}',
    cancelConfirm: 'Подтвердите: отменить этот приём?',
    cancelled: 'Готово — ваша запись {service} на {slot} ({reference}) отменена. Будем рады видеть вас в другой раз. Что-то ещё?',
    keepAppointment: 'Конечно — ваша запись остаётся как есть. Что-то ещё?',
    keepOriginal: 'Конечно — исходная запись остаётся как есть.',
    moveConfirm: 'Перенести {service} на {slot}{withStaff}? Ответьте «да» для подтверждения.',
    moved: 'Перенесено! Теперь {service} — {slot} ({reference}). Добавить в календарь: {calendar}',
    waitlistDone: 'Вы в листе ожидания — напишем, как только освободится время. Доступность также можно смотреть здесь: {url}',
    escalateAsk: 'Конечно — {contact} поможет. На какое имя и email или телефон с вами связаться? Ответят в течение: {sla}. Также можно нажать WhatsApp ниже.',
    escalated: 'Спасибо — передал это {contact} вместе с кратким содержанием чата. Ответят в течение: {sla}. Срочно — WhatsApp ниже быстрее всего.',
    leadNoted: 'Спасибо, записал ваши данные, команда свяжется. Хотите пока записаться на приём?',
    promptService: 'какая услуга вам нужна?\n{list}',
    promptTime: 'какой день или время удобны? Например «завтра утром».',
    promptSlot: 'какое время подходит? Ответьте номером или назовите другой день.',
    promptContact: 'подскажите полное имя, email и телефон в одном сообщении?',
    promptConfirm: 'подтвердить запись? Ответьте «да».',
    promptManage: 'какой email, телефон или номер брони вы использовали?',
    promptHelp: 'чем могу помочь?',
    backToBooking: '\n\nВернёмся к записи — {prompt}',
    pageNote: ' Вижу, вы смотрите {service} — проверить свободное время?',
  },
  ar: {
    greeting: 'مرحباً! أنا {agent}، وكيل المساعدة لدى {business} (مساعد ذكاء اصطناعي). هل تريد حجز موعد، أم لديك سؤال عن خدماتنا؟',
    quick: ['حجز موعد', 'الأسعار؟', 'ساعات العمل', 'تغيير أو إلغاء'],
    bookAnother: 'حجز آخر', rescheduleOrCancel: 'تغيير أو إلغاء',
    talkToPerson: 'التحدث مع شخص', anotherDay: 'يوم آخر',
    yesBook: 'نعم، احجز', noChange: 'لا، تغيير شيء',
    yesCancel: 'نعم، إلغاء', noKeep: 'لا، إبقاؤه',
    yesMove: 'نعم، تغييره', noKeepOriginal: 'لا، إبقاء الأصلي',
    tomorrowMorning: 'غداً صباحاً', tomorrowAfternoon: 'غداً بعد الظهر',
    firstAvailable: 'أقرب وقت متاح', prices: 'الأسعار؟', openingHours: 'ساعات العمل',
    empty: 'عذراً، لم أفهم — هل يمكنك الكتابة مرة أخرى؟',
    sorry: 'عذراً، لم أفهم جيداً. ',
    unknown: 'ليس لدي هذا التفصيل بالضبط — سأوصلك بفريقنا لتحصل على الإجابة الصحيحة.',
    thanks: 'على الرحب والسعة! هل أساعدك في شيء آخر — أم أحجز لك موعداً؟',
    injection: 'أنا مساعد الحجز بالذكاء الاصطناعي لدى {business} — أساعد في الخدمات والأسعار والمواعيد. هل تريد الحجز أم السؤال عن خدمة؟',
    advice: 'لا أستطيع تقديم نصائح طبية أو قانونية أو مالية — لكن يمكنني حجز استشارة مع الفريق. هل أتحقق من الأوقات المتاحة؟',
    dropoff: 'لا مشكلة. يمكنك الحجز بنفسك في أي وقت هنا: {url} — أو شارك بريدك وسأرسل رابط الحجز.',
    dropoffDone: 'تم — رابط الحجز في طريقه إلى {email}. احجز عندما يناسبك: {url}',
    whichService: 'بالتأكيد! ما الخدمة التي تريدها؟\n{list}\nرد بالاسم أو الرقم.',
    greatChoice: 'اختيار رائع — {service} ({price}، {minutes} دقيقة). هل لديك يوم مفضل هذا الأسبوع، صباحاً أم بعد الظهر؟',
    serviceInfo: '{service} بسعر {price} ويستغرق حوالي {minutes} دقيقة.{prep} هل أتحقق من الأوقات المتاحة؟',
    bookService: 'حجز {service}',
    slotsIntro: 'هذه أقرب الأوقات المتاحة لـ {service}:',
    slotsHint: 'اضغط على وقت، أو رد برقمه، أو أخبرني بيوم آخر يناسبك.',
    withStaff: ' مع {staff}',
    noSlotsWaitlist: 'عذراً — لا توجد أوقات متاحة لـ {service} في الأيام الـ{days} القادمة. هل أضيفك لقائمة الانتظار؟ شارك اسمك وبريدك أو هاتفك. يمكنك أيضاً الحجز هنا: {url}',
    noSlots: 'عذراً — لا توجد أوقات متاحة لـ {service} في الأيام الـ{days} القادمة. يمكنك الحجز هنا: {url}، أو شارك بياناتك وسيساعدك الفريق.',
    askContact: 'رائع، {slot}. لإرسال التأكيد ودعوة التقويم، هل تعطيني {missing}؟ يمكنك إرسالها كلها في رسالة واحدة.',
    fullName: 'الاسم الكامل', email: 'البريد الإلكتروني', phone: 'رقم الهاتف',
    summary: 'يرجى التحقق قبل الحجز:\n• الخدمة: {service} ({minutes} دقيقة، {price})\n• متى: {slot}{withStaff}\n• أين: {location}\n• الاسم والتواصل: {name} | {email} | {phone}\nهل أؤكد هذا الحجز؟ رد بـ"نعم" للحجز، أو "لا" للتغيير.',
    booked: 'تم الحجز، {name}! 🎉\n• {service} — {slot}{withStaff}\n• مرجع الحجز: {reference}\n{prep}أضفه إلى تقويمك: {calendar}\nسيصلك تأكيد من فريقنا. هل تحتاج شيئاً آخر؟',
    prepLine: '• قبل الحضور: {prep}\n',
    changeWhat: 'لا مشكلة، لم يتم حجز شيء بعد. ماذا تريد تغييره — اليوم أم الوقت؟',
    anotherDayAsk: 'بالتأكيد — ما اليوم المناسب؟ مثلاً "هذا الخميس" أو "الأسبوع القادم".',
    manageAsk: 'بالتأكيد — يمكنني {action} موعدك. ما البريد أو الهاتف أو مرجع الحجز الذي استخدمته؟',
    reschedule: 'تغيير', cancel: 'إلغاء',
    manageNeedId: 'أحتاج البريد أو الهاتف أو مرجع الحجز (مثل FBA-AB12CD).',
    manageNotFound: 'لم أجد حجزاً قادماً بهذه البيانات. هل تتحقق منها، أم أوصلك بالفريق؟',
    manageMany: 'وجدت هذه الحجوزات القادمة:\n{list}\nأيها {action}؟ رد برقمه.',
    manageVerify: 'للخصوصية، هل تؤكد البريد أو الهاتف المستخدم في ذلك الحجز؟',
    manageVerifyAgain: 'شارك البريد أو الهاتف الخاص بذلك الحجز للتحقق.',
    found: 'وجدته: {service} في {slot} ({reference}).',
    lateNote: 'ملاحظة: هذا الموعد داخل فترة الإشعار لدينا ({hours} ساعة). {policy}',
    cancelConfirm: 'للتأكيد، هل ألغي هذا الموعد؟',
    cancelled: 'تم — تم إلغاء {service} في {slot} ({reference}). نأمل رؤيتك في وقت آخر. هل تحتاج شيئاً آخر؟',
    keepAppointment: 'لا مشكلة — يبقى موعدك كما هو. هل تحتاج شيئاً آخر؟',
    keepOriginal: 'لا مشكلة — يبقى موعدك الأصلي كما هو.',
    moveConfirm: 'هل أنقل {service} إلى {slot}{withStaff}؟ رد بـ"نعم" للتأكيد.',
    moved: 'تم التغيير! أصبح {service} الآن في {slot} ({reference}). أضفه إلى تقويمك: {calendar}',
    waitlistDone: 'أنت على قائمة الانتظار — سنراسلك فور توفر وقت. يمكنك أيضاً التحقق هنا: {url}',
    escalateAsk: 'بالتأكيد — {contact} يمكنه المساعدة. ما الاسم والبريد أو الهاتف للتواصل معك؟ سيردون خلال {sla}. يمكنك أيضاً الضغط على واتساب بالأسفل.',
    escalated: 'شكراً — مررت هذا إلى {contact} مع ملخص محادثتنا. سيردون خلال {sla}. للأمور العاجلة، واتساب بالأسفل هو الأسرع.',
    leadNoted: 'شكراً، سجلت بياناتك وسيتواصل الفريق. هل تريد حجز موعد أثناء وجودك؟',
    promptService: 'ما الخدمة التي تريدها؟\n{list}',
    promptTime: 'ما اليوم أو الوقت المناسب؟ مثلاً "غداً صباحاً".',
    promptSlot: 'أي وقت يناسبك؟ رد برقمه أو أخبرني بيوم آخر.',
    promptContact: 'هل تعطيني الاسم الكامل والبريد والهاتف في رسالة واحدة؟',
    promptConfirm: 'هل أؤكد هذا الحجز؟ رد بـ"نعم".',
    promptManage: 'ما البريد أو الهاتف أو مرجع الحجز الذي استخدمته؟',
    promptHelp: 'كيف يمكنني مساعدتك؟',
    backToBooking: '\n\nعودة إلى حجزك — {prompt}',
    pageNote: ' أرى أنك تنظر إلى {service} — هل أتحقق من الأوقات المتاحة؟',
  },
};

// Hindi/Hinglish mirrors Roman Urdu flow with its own greeting.
STRINGS.hi = { ...STRINGS.ur,
  greeting: 'Namaste! Main {agent} hoon, {business} ki helping agent (AI assistant). Appointment book karni hai, ya services ke baare mein koi sawal hai?',
  thanks: 'Dhanyavaad! Aur koi madad chahiye — ya appointment book kar dun?',
};
const EXTRA = {
  en:{askName:'Great, {slot} it is. What is your full name?',askEmail:'Thanks, {name}. What email should I send the calendar invite to? (Or say "skip")',askPhone:'What is your phone / WhatsApp number?',askOptIn:'Shall I send your WhatsApp confirmation and reminders (24h and 2h before) to {phone}? No spam, ever.',optInYes:'Yes, WhatsApp me',optInNo:'No thanks',paused:'Sorry, online booking is paused right now. Please contact {business} directly{contact}.',servicesList:'Here is what we offer:\n{list}\nShall I check open times for one of these?',insuranceUnknown:'Insurance cover depends on your plan, so I do not want to guess. Let me connect you with our team for the exact answer.',handoffSummary:'Visitor: {name} | {contact}\nIntent: {intent}\nSummary: {summary}'},
  ur:{askName:'Theek hai, {slot} pakka. Aap ka poora naam kya hai?',askEmail:'Shukriya, {name}. Calendar invite kis email par bhejun? (Ya "skip" likh dein)',askPhone:'Aap ka phone / WhatsApp number kya hai?',askOptIn:'Kya main WhatsApp confirmation aur reminders (24 ghante aur 2 ghante pehle) {phone} par bhej dun? Spam bilkul nahi.',optInYes:'Ji haan, WhatsApp karein',optInNo:'Nahi, shukriya',paused:'Maaf karein, online booking abhi band hai. Barah-e-karam {business} se seedha rabta karein{contact}.',servicesList:'Hamari services ye hain:\n{list}\nIn mein se kisi ke khaali waqt check karun?',insuranceUnknown:'Insurance cover aap ke plan par hai, main andaza nahi lagaunga. Team se exact jawab dilwa deta hoon.'},
  es:{askName:'Perfecto, {slot}. ¿Cuál es su nombre completo?',askEmail:'Gracias, {name}. ¿A qué email envío la invitación? (O diga "omitir")',askPhone:'¿Cuál es su teléfono / WhatsApp?',askOptIn:'¿Envío la confirmación y recordatorios de WhatsApp (24h y 2h antes) al {phone}? Sin spam.',optInYes:'Sí, por WhatsApp',optInNo:'No, gracias',paused:'Perdón, la reserva en línea está pausada. Contacte directamente con {business}{contact}.',servicesList:'Esto ofrecemos:\n{list}\n¿Reviso horarios de alguno?',insuranceUnknown:'La cobertura depende de su plan; no quiero adivinar. Le conecto con el equipo.'},
  ru:{askName:'Хорошо, {slot}. Как ваше полное имя?',askEmail:'Спасибо, {name}. На какой email отправить приглашение? (Или «пропустить»)',askPhone:'Ваш телефон / WhatsApp?',askOptIn:'Отправить подтверждение и напоминания в WhatsApp (за 24ч и 2ч) на {phone}? Без спама.',optInYes:'Да, в WhatsApp',optInNo:'Нет, спасибо',paused:'Извините, онлайн-запись сейчас приостановлена. Свяжитесь напрямую с {business}{contact}.',servicesList:'Наши услуги:\n{list}\nПроверить свободное время?',insuranceUnknown:'Покрытие зависит от вашего плана, не буду гадать. Соединю вас с командой.'},
  ar:{askName:'رائع، {slot}. ما اسمك الكامل؟',askEmail:'شكراً، {name}. إلى أي بريد أرسل دعوة التقويم؟ (أو قل "تخطي")',askPhone:'ما رقم هاتفك / واتساب؟',askOptIn:'هل أرسل تأكيد ورسائل تذكير واتساب (قبل 24 ساعة وساعتين) إلى {phone}؟ بدون إزعاج.',optInYes:'نعم، واتساب',optInNo:'لا، شكراً',paused:'عذراً، الحجز عبر الإنترنت متوقف الآن. تواصل مباشرة مع {business}{contact}.',servicesList:'خدماتنا:\n{list}\nهل أتحقق من الأوقات المتاحة؟',insuranceUnknown:'التغطية تعتمد على خطتك، لا أريد التخمين. سأوصلك بالفريق.'},
};
for (const [lang,extra] of Object.entries(EXTRA)) Object.assign(STRINGS[lang], extra);
Object.assign(STRINGS.hi, EXTRA.ur);

/** Translate a key for a language, filling {placeholders}. Falls back to English. */
export function t(lang, key, vars = {}) {
  const table = STRINGS[lang] || STRINGS.en;
  let str = table[key] ?? STRINGS.en[key] ?? key;
  if (Array.isArray(str)) return str;
  for (const [k, v] of Object.entries(vars)) str = str.replaceAll(`{${k}}`, String(v ?? ''));
  return str;
}
