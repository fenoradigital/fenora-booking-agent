/**
 * fenora-booking-agent — conversation engine (rule-based brain).
 *
 * Implements the full booking-specialist spec with NO API key:
 *   greeting (AI disclosed) → discovery → service → time preference →
 *   2–3 REAL slots from the availability engine → contact details →
 *   confirmation-summary gate → booking reference + prep notes + .ics.
 *   Plus reschedule/cancel with notice-window policy, waitlist, drop-off
 *   capture, human escalation, advice/injection guardrails, page-context
 *   awareness, and knowledge-base-only answers.
 *
 * An optional LLM can answer free-form questions the rules cannot; it
 * receives the rendered system prompt (src/prompt.js). Booking actions
 * always go through the guarded tools (src/tools.js) either way.
 */

import { resolveConfig } from './config.js';
import { MemoryStore } from './store.js';
import { createTools, ToolError } from './tools.js';
import { pickSlots } from './availability.js';
import { resolveRelativeDate, dateStrOf, addDays } from './time.js';
import {
  extractEmail, extractName, extractPhone, extractReference, extractWebsite,
  isAdviceRequest, isDropOff, isFrustrated, isInjectionAttempt, matchFaq,
  matchService, parseIntent, parseManageIntent, parseYesNo, whatsappLink,
} from './intents.js';

const UNKNOWN_LINE =
  "I don't have that exact detail on hand—let me connect you with our team so you get the right answer.";

export function createAgent(userConfig = {}, options = {}) {
  const config = resolveConfig(userConfig);
  const store = options.store || new MemoryStore();
  const now = options.now || (() => new Date());
  const tools = options.tools || createTools({ config, store, now, notify: options.notify });
  const llm = options.llm || null; // async (message, history, config, context) => string

  function newSession() {
    return {
      step: 'idle',
      booking: {},          // in-progress new booking
      offeredSlots: [],     // slots currently shown as buttons
      manage: null,         // { action, booking, latePolicyExplained }
      lead: {},
      history: [],
      greeted: false,
    };
  }

  function greeting() {
    return typeof config.greeting === 'function' ? config.greeting(config) : config.greeting;
  }

  function serviceList() {
    return config.services
      .map((s, i) => `${i + 1}. ${s.name} — ${s.price} (${s.durationMinutes} min)`)
      .join('\n');
  }

  function captureLead(session, text) {
    const email = extractEmail(text);
    const phone = extractPhone(text);
    const website = extractWebsite(text);
    if (email) session.lead.email = email;
    if (phone) session.lead.phone = phone;
    if (website && !email) session.lead.website = website;
  }

  async function offerSlots(session, preference = {}) {
    const b = session.booking;
    const { slots } = await tools.check_availability({
      service_id: b.service.id,
      date_range: preference.dateStr
        ? { from: preference.dateStr, to: addDays(preference.dateStr, 6) }
        : undefined,
    });
    const picks = pickSlots(slots, preference, 3);
    session.offeredSlots = picks;
    if (!picks.length) {
      session.step = config.waitlistEnabled ? 'waitlist_contact' : 'escalate_contact';
      session.pendingIntent = 'waitlist';
      return {
        reply:
          `I'm sorry — there are no open ${b.service.name} times in the next ${config.lookaheadDays} days. ` +
          (config.waitlistEnabled
            ? 'Shall I add you to the waitlist? Share your name and email or phone, and we will message you if a slot opens. ' +
              `You can also self-book any time here: ${config.bookingUrl}`
            : `You can self-book here: ${config.bookingUrl}, or share your contact details and the team will help.`),
        quickReplies: ['Talk to a person'],
      };
    }
    session.step = 'slot';
    const lines = picks.map((s, i) =>
      `• ${s.label}${s.staffName ? ` with ${s.staffName}` : ''}  (${i + 1})`);
    return {
      reply:
        `Here are the closest open times for ${b.service.name}:\n${lines.join('\n')}\n` +
        'Tap one, reply with its number, or tell me another day that suits you.',
      slots: picks,
      quickReplies: [...picks.map((s) => s.label), 'Another day'],
    };
  }

  function summaryGate(session) {
    const b = session.booking;
    session.step = 'confirm';
    return {
      reply:
        'Please check this before I book it:\n' +
        `• Service: ${b.service.name} (${b.service.durationMinutes} minutes, ${b.service.price})\n` +
        `• When: ${b.slot.label}${b.slot.staffName ? ` with ${b.slot.staffName}` : ''}\n` +
        `• Where: ${config.location}\n` +
        `• Name & Contact: ${b.name} | ${b.email || '—'} | ${b.phone || '—'}\n` +
        'Shall I confirm this booking? Reply "yes" to book, or "no" to change something.',
      quickReplies: ['Yes, book it', 'No, change something'],
    };
  }

  function askContact(session) {
    const b = session.booking;
    const missing = [];
    if (!b.name) missing.push('full name');
    if (!b.email) missing.push('email');
    if (!b.phone) missing.push('phone number');
    if (!missing.length) return summaryGate(session);
    session.step = 'contact';
    return {
      reply:
        `Great, ${b.slot.label} it is. To send your confirmation and calendar invite, ` +
        `could I take your ${missing.join(', ')}? You can share them all in one message.`,
    };
  }

  async function confirmBooking(session) {
    const b = session.booking;
    try {
      const { booking, ics } = await tools.create_booking({
        service_id: b.service.id,
        datetime: b.slot.start,
        staff_id: b.slot.staffId || undefined,
        customer_name: b.name,
        phone: b.phone || '',
        email: b.email || '',
        confirmed: true, // visitor explicitly said yes at the gate
      });
      session.step = 'done';
      session.booking = { ...b, reference: booking.reference };
      return {
        reply:
          `You're booked, ${b.name}! 🎉\n` +
          `• ${booking.serviceName} — ${booking.label}${booking.staffName ? ` with ${booking.staffName}` : ''}\n` +
          `• Booking reference: ${booking.reference}\n` +
          (booking.prepNotes ? `• Before you come: ${booking.prepNotes}\n` : '') +
          `Add it to your calendar: ${booking.googleCalendarLink}\n` +
          'A confirmation will follow from our team. Anything else I can help with?',
        booking, ics, done: true,
        quickReplies: ['Book another', 'Reschedule or cancel'],
      };
    } catch (err) {
      if (err instanceof ToolError && err.code === 'slot_taken') {
        return offerSlots(session, {});
      }
      throw err;
    }
  }

  async function startManage(session, action) {
    session.manage = { action, booking: null, latePolicyExplained: false };
    session.step = 'manage_identify';
    return {
      reply:
        `Of course — I can ${action} that for you. ` +
        'What email address, phone number, or booking reference did you use when booking?',
    };
  }

  async function manageIdentify(session, text) {
    const reference = extractReference(text);
    const email = extractEmail(text);
    const phone = extractPhone(text);
    const identifier = reference || email || phone;
    if (!identifier) {
      return { reply: 'I need the email, phone number, or booking reference (like FBA-AB12CD) used for the booking.' };
    }
    try {
      const { bookings } = await tools.find_booking({
        email_or_phone_or_booking_id: identifier,
        verify: email || phone || session.lead.email || session.lead.phone,
      });
      if (!bookings.length) {
        return {
          reply:
            "I couldn't find an upcoming booking with those details. " +
            'Could you double-check, or would you like me to connect you with the team?',
          quickReplies: ['Talk to a person', 'Book an appointment'],
        };
      }
      if (bookings.length > 1) {
        session.manage.candidates = bookings;
        session.step = 'manage_pick';
        return {
          reply: 'I found these upcoming bookings:\n' + bookings.map((b, i) =>
            `${i + 1}. ${b.serviceName} — ${b.label} (${b.reference})`).join('\n') +
            '\nWhich one shall I ' + session.manage.action + '? Reply with its number.',
          quickReplies: bookings.map((b) => b.reference),
        };
      }
      return manageWithBooking(session, bookings[0]);
    } catch (err) {
      if (err instanceof ToolError && err.code === 'verification_required') {
        session.step = 'manage_verify';
        session.manage.reference = reference;
        return { reply: 'For privacy, could you confirm the email or phone number used for that booking?' };
      }
      throw err;
    }
  }

  function latePolicyNote(booking) {
    const hoursUntil = (new Date(booking.start).getTime() - now().getTime()) / 3600_000;
    if (hoursUntil >= config.noticeWindowHours) return null;
    return `Please note: this appointment is inside our ${config.noticeWindowHours}-hour notice window. ${config.cancellationPolicy}`;
  }

  async function manageWithBooking(session, booking) {
    session.manage.booking = booking;
    const note = latePolicyNote(booking);
    session.manage.latePolicyExplained = Boolean(note);
    if (session.manage.action === 'cancel') {
      session.step = 'cancel_confirm';
      return {
        reply:
          `Found it: ${booking.serviceName} on ${booking.label} (${booking.reference}).` +
          (note ? `\n${note}` : '') +
          '\nJust to confirm, would you like me to cancel this appointment?',
        quickReplies: ['Yes, cancel it', 'No, keep it'],
      };
    }
    // reschedule: offer fresh slots for the same service
    session.booking = {
      service: config.services.find((s) => s.id === booking.serviceId),
      name: booking.name, email: booking.email, phone: booking.phone,
    };
    const offered = await offerSlots(session, { earliest: true });
    session.step = 'reschedule_slot';
    return {
      ...offered,
      reply:
        `Found it: ${booking.serviceName} on ${booking.label} (${booking.reference}).` +
        (note ? `\n${note}` : '') +
        `\n${offered.reply}`,
    };
  }

  async function escalate(session, text, intentLabel) {
    const email = extractEmail(text) || session.lead.email;
    const phone = extractPhone(text) || session.lead.phone;
    if (!email && !phone) {
      session.step = 'escalate_contact';
      session.pendingIntent = intentLabel;
      return {
        reply:
          `Of course — ${config.contactName} can help with that. ` +
          'What name and email or phone number should they reach you on? ' +
          `They will follow up within ${config.responseSla}. ` +
          'You can also tap WhatsApp below to message us right away.',
      };
    }
    await tools.escalate_to_human({
      summary: session.history.slice(-6).map((m) => `${m.role}: ${m.text}`).join(' | '),
      visitor_email_or_phone: email || phone,
      visitor_name: session.booking.name || session.lead.name || '',
      page_url: session.currentPageUrl || '',
      intent: intentLabel,
    });
    session.step = 'idle';
    return {
      reply:
        `Thank you — I've passed this to ${config.contactName} with a summary of our chat. ` +
        `They will follow up within ${config.responseSla}. ` +
        'For anything urgent, WhatsApp below reaches us fastest.',
      escalated: true,
    };
  }

  async function handle(session, message, context = {}) {
    const text = String(message || '').trim().slice(0, 1000);
    session.currentPageUrl = context.currentPageUrl || session.currentPageUrl || '';
    if (!text) return { reply: 'Sorry, I did not catch that — could you type it again?', session, done: false };

    session.history.push({ role: 'user', text });
    session.history = session.history.slice(-12);
    captureLead(session, text);

    const finish = (result) => {
      session.history.push({ role: 'assistant', text: result.reply });
      return {
        session,
        done: Boolean(result.done),
        whatsapp: whatsappLink(config, {
          service: session.booking.service, name: session.booking.name,
          phone: session.booking.phone, email: session.booking.email,
          when: session.booking.slot?.label,
        }),
        bookingUrl: config.bookingUrl,
        ...(Object.keys(session.lead).length ? { lead: session.lead } : {}),
        ...result,
      };
    };

    // --- Guardrails first ---------------------------------------------------
    if (isInjectionAttempt(text)) {
      return finish({
        reply:
          `I'm ${config.businessName}'s AI booking assistant — I can help with services, ` +
          'prices and appointments. Would you like to book, or ask about a service?',
        quickReplies: config.quickReplies,
      });
    }
    if (isAdviceRequest(text)) {
      return finish({
        reply:
          "I'm not able to give medical, legal or financial advice — but I can book you " +
          `a consultation with the team who can. Shall I check open times?`,
        quickReplies: ['Book an appointment', 'Talk to a person'],
      });
    }
    if (isFrustrated(text)) return finish(await escalate(session, text, 'complaint'));
    const intent = parseIntent(text, config);
    if (intent === 'human') return finish(await escalate(session, text, 'human_request'));
    if (isDropOff(text) && session.step !== 'confirm') {
      session.step = 'dropoff_email';
      return finish({
        reply:
          `No problem at all. You can self-book any time here: ${config.bookingUrl} — ` +
          'or share your email and I will send the booking link so it is waiting in your inbox.',
      });
    }

    const manageIntent = parseManageIntent(text);
    const inFlow = !['idle', 'done'].includes(session.step);

    // --- In-flow steps --------------------------------------------------------
    if (inFlow) {
      const faq = matchFaq(text, config);
      const looksLikeQuestion = /\?/.test(text) || /^(how|what|when|where|do you|can i|is there)\b/i.test(text);

      switch (session.step) {
        case 'service': {
          const byNumber = config.services[Number(text.trim()) - 1];
          const service = byNumber || matchService(text, config.services);
          if (service) {
            session.booking.service = service;
            session.step = 'time_pref';
            return finish({
              reply:
                `Great choice — ${service.name} (${service.price}, ${service.durationMinutes} minutes). ` +
                'Any preferred day this week, or mornings vs. afternoons?',
              quickReplies: ['Tomorrow morning', 'Tomorrow afternoon', 'First available'],
            });
          }
          break;
        }
        case 'time_pref': {
          const pref = /first available|any|soonest|earliest/i.test(text)
            ? {} : resolveRelativeDate(text, now(), config.timezone);
          if (pref || /first available|any|soonest|earliest/i.test(text)) {
            return finish(await offerSlots(session, pref || {}));
          }
          break;
        }
        case 'slot':
        case 'reschedule_slot': {
          const byNumber = session.offeredSlots[Number(text.trim()) - 1];
          const byLabel = session.offeredSlots.find((s) => text.includes(s.label));
          const chosen = byNumber || byLabel;
          if (chosen) {
            session.booking.slot = chosen;
            if (session.step === 'reschedule_slot') {
              session.step = 'reschedule_confirm';
              return finish({
                reply:
                  `Move your ${session.manage.booking.serviceName} to ${chosen.label}` +
                  `${chosen.staffName ? ` with ${chosen.staffName}` : ''}? Reply "yes" to confirm.`,
                quickReplies: ['Yes, move it', 'No, keep original'],
              });
            }
            return finish(askContact(session));
          }
          if (/another day|other day|different/i.test(text)) {
            session.step = 'time_pref';
            return finish({ reply: 'Of course — which day suits you better? For example "this Thursday" or "next week".' });
          }
          const pref = resolveRelativeDate(text, now(), config.timezone);
          if (pref?.dateStr || pref?.partOfDay || pref?.timeHint) {
            const offered = await offerSlots(session, pref);
            if (session.step === 'slot' && session.manage?.action === 'reschedule') session.step = 'reschedule_slot';
            return finish(offered);
          }
          break;
        }
        case 'contact': {
          const email = extractEmail(text);
          const phone = extractPhone(text);
          if (email) session.booking.email = email;
          if (phone) session.booking.phone = phone;
          if (!session.booking.name) {
            const withoutContact = text
              .replace(email || '', '').replace(phone || '', '')
              .replace(/[,;|]/g, ' ').trim();
            const name = extractName(withoutContact);
            if (name) session.booking.name = name;
          }
          if (email || phone || session.booking.name) return finish(askContact(session));
          break;
        }
        case 'confirm': {
          const yesNo = parseYesNo(text);
          if (yesNo === true) return finish(await confirmBooking(session));
          if (yesNo === false) {
            session.step = 'time_pref';
            session.booking.slot = null;
            return finish({
              reply: 'No problem, nothing is booked yet. What would you like to change — a different day or time?',
              quickReplies: ['Tomorrow morning', 'First available', 'Talk to a person'],
            });
          }
          break;
        }
        case 'manage_identify':
          return finish(await manageIdentify(session, text));
        case 'manage_verify': {
          const email = extractEmail(text);
          const phone = extractPhone(text);
          if (!email && !phone) {
            return finish({ reply: 'Please share the email or phone number used for that booking so I can verify it.' });
          }
          return finish(await manageIdentify(session, `${session.manage.reference} ${email || phone}`));
        }
        case 'manage_pick': {
          const pick = session.manage.candidates[Number(text.trim()) - 1] ||
            session.manage.candidates.find((b) => text.toUpperCase().includes(b.reference));
          if (pick) return finish(await manageWithBooking(session, pick));
          break;
        }
        case 'cancel_confirm': {
          const yesNo = parseYesNo(text);
          if (yesNo === true) {
            const { booking } = await tools.cancel_booking({
              booking_id: session.manage.booking.reference,
              acknowledge_late_policy: session.manage.latePolicyExplained,
            });
            session.step = 'idle';
            session.manage = null;
            return finish({
              reply:
                `Done — your ${booking.serviceName} on ${booking.label} (${booking.reference}) is cancelled. ` +
                'We hope to see you another time. Anything else I can help with?',
              booking, done: true,
            });
          }
          if (yesNo === false) {
            session.step = 'idle';
            session.manage = null;
            return finish({ reply: 'No problem — your appointment stays as it is. Anything else I can help with?' });
          }
          break;
        }
        case 'reschedule_confirm': {
          const yesNo = parseYesNo(text);
          if (yesNo === true) {
            try {
              const { booking, ics } = await tools.update_booking({
                booking_id: session.manage.booking.reference,
                new_datetime: session.booking.slot.start,
                staff_id: session.booking.slot.staffId || undefined,
                acknowledge_late_policy: session.manage.latePolicyExplained,
              });
              session.step = 'idle';
              session.manage = null;
              return finish({
                reply:
                  `Moved! Your ${booking.serviceName} is now on ${booking.label} ` +
                  `(${booking.reference}). Add it to your calendar: ${booking.googleCalendarLink}`,
                booking, ics, done: true,
              });
            } catch (err) {
              if (err instanceof ToolError && err.code === 'slot_taken') {
                const offered = await offerSlots(session, {});
                session.step = 'reschedule_slot';
                return finish(offered);
              }
              throw err;
            }
          }
          if (yesNo === false) {
            session.step = 'idle';
            session.manage = null;
            return finish({ reply: 'No problem — your original appointment stays as it is.' });
          }
          break;
        }
        case 'waitlist_contact': {
          const email = extractEmail(text);
          const phone = extractPhone(text);
          if (email || phone) {
            await tools.join_waitlist({
              service_id: session.booking.service?.id,
              name: extractName(text.replace(email || '', '').replace(phone || '', '')) || '',
              email: email || '', phone: phone || '',
            });
            session.step = 'idle';
            return finish({
              reply:
                "You're on the waitlist — we will message you as soon as a slot opens. " +
                `You can also check live availability any time: ${config.bookingUrl}`,
              done: true,
            });
          }
          break;
        }
        case 'escalate_contact': {
          const email = extractEmail(text);
          const phone = extractPhone(text);
          if (email || phone) {
            if (!session.lead.name) {
              session.lead.name = extractName(text.replace(email || '', '').replace(phone || '', '')) || '';
            }
            return finish(await escalate(session, text, session.pendingIntent || 'question'));
          }
          break;
        }
        case 'dropoff_email': {
          const email = extractEmail(text);
          if (email) {
            await store.addLead({ at: now().toISOString(), email, notes: 'booking link requested' });
            session.step = 'idle';
            return finish({
              reply: `Done — the booking link is on its way to ${email}. Book whenever it suits you: ${config.bookingUrl}`,
              done: true,
            });
          }
          break;
        }
        default:
          break;
      }
      // A clear question can interrupt the flow without losing it.
      if (faq && looksLikeQuestion) {
        return finish({ reply: `${faq.answer(config)}\n\nBack to your booking — ${promptFor(session)}` });
      }
      if (manageIntent && session.step !== 'manage_identify') {
        return finish(await startManage(session, manageIntent === 'find' ? 'reschedule' : manageIntent));
      }
      return finish({ reply: `Sorry, I did not quite get that. ${promptFor(session)}` });
    }

    // --- Idle / discovery -----------------------------------------------------
    if (manageIntent) {
      return finish(await startManage(session, manageIntent === 'find' ? 'reschedule' : manageIntent));
    }

    // Page-context awareness: /services/cleaning, /pricing, etc.
    const pageService = session.currentPageUrl
      ? matchService(session.currentPageUrl.replace(/[-_/]/g, ' '), config.services)
      : null;

    const service = matchService(text, config.services);
    if (intent === 'book' || (service && /\b(book|appointment|slot|available|when)\b/i.test(text))) {
      session.booking = {};
      if (service || pageService) session.booking.service = service || pageService;
      const pref = resolveRelativeDate(text, now(), config.timezone);
      if (session.lead.email) session.booking.email = session.lead.email;
      if (session.lead.phone) session.booking.phone = session.lead.phone;
      if (!session.booking.service) {
        session.step = 'service';
        return finish({
          reply: `Of course! Which service would you like?\n${serviceList()}\nReply with the name or number.`,
          quickReplies: config.services.map((s) => s.name),
        });
      }
      if (pref) return finish(await offerSlots(session, pref));
      session.step = 'time_pref';
      return finish({
        reply:
          `Great choice — ${session.booking.service.name} (${session.booking.service.price}, ` +
          `${session.booking.service.durationMinutes} minutes). ` +
          'Any preferred day this week, or mornings vs. afternoons?',
        quickReplies: ['Tomorrow morning', 'Tomorrow afternoon', 'First available'],
      });
    }

    if (service) {
      return finish({
        reply:
          `${service.name} is ${service.price} and takes about ${service.durationMinutes} minutes.` +
          (service.prepNotes ? ` ${service.prepNotes}` : '') +
          ' Would you like me to check open times?',
        quickReplies: [`Book ${service.name}`, 'Prices?', 'Opening hours'],
      });
    }

    if (intent === 'greeting' || !session.greeted) {
      session.greeted = true;
      if (intent === 'greeting') {
        const pageNote = pageService
          ? ` I see you're looking at ${pageService.name} — happy to check open times for it.`
          : '';
        return finish({ reply: greeting() + pageNote, quickReplies: config.quickReplies });
      }
    }
    if (intent === 'thanks') {
      return finish({ reply: 'You are welcome! Anything else I can help with — or shall I book you in?' });
    }

    const faq = matchFaq(text, config);
    if (faq) return finish({ reply: faq.answer(config), quickReplies: ['Book an appointment', 'Talk to a person'] });

    if (session.lead.email || session.lead.phone) {
      await store.addLead({ at: now().toISOString(), ...session.lead, notes: 'shared in chat' });
      return finish({
        reply:
          'Thank you, I have noted your details and the team will follow up. ' +
          'Would you like to book an appointment while you are here?',
        quickReplies: ['Book an appointment'],
      });
    }

    // Free-form question: optional LLM with the rendered system prompt,
    // otherwise the exact knowledge-base handoff line.
    if (llm) {
      try {
        const reply = await llm(text, session.history, config, {
          currentPageUrl: session.currentPageUrl,
          currentDate: dateStrOf(now(), config.timezone),
        });
        if (reply) return finish({ reply });
      } catch { /* fall through to the handoff line */ }
    }
    const escalated = await escalate(session, text, 'unknown_question');
    return finish({ ...escalated, reply: `${UNKNOWN_LINE}\n${escalated.reply}` });
  }

  function promptFor(session) {
    switch (session.step) {
      case 'service': return `which service would you like?\n${serviceList()}`;
      case 'time_pref': return 'which day or time of day suits you? For example "tomorrow morning".';
      case 'slot':
      case 'reschedule_slot': return 'which of those times works? Reply with its number, or tell me another day.';
      case 'contact': return 'could I take your full name, email and phone number in one message?';
      case 'confirm': return 'shall I confirm this booking? Reply "yes" to book.';
      case 'manage_identify': return 'what email, phone number, or booking reference did you use?';
      default: return 'how can I help?';
    }
  }

  return {
    config, store, tools, newSession, greeting, handle,
    whatsappLink: (b) => whatsappLink(config, b),
  };
}

export default createAgent;
