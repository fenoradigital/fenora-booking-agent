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

import { resolveConfig, licenceActive } from './config.js';
import { MemoryStore } from './store.js';
import { createTools, ToolError } from './tools.js';
import { groupSlots, pickSlots } from './availability.js';
import { resolveRelativeDate, dateStrOf, addDays } from './time.js';
import {
  extractDetails, extractEmail, extractName, extractPhone, extractReference, extractWebsite,
  isAdviceRequest, isDropOff, isFrustrated, isInjectionAttempt, matchFaq,
  matchService, parseIntent, parseManageIntent, parseYesNo, whatsappLink,
} from './intents.js';
import { detectLanguage, formatSlotLabel, t } from './i18n.js';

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
      language: config.defaultLanguage,
    };
  }

  const langOf = (session) => session?.language || config.defaultLanguage;
  const tr = (session, key, vars) => t(langOf(session), key, vars);
  const quick = (session) => t(langOf(session), 'quick');

  function greeting(lang = config.defaultLanguage) {
    // A custom config greeting wins for the default language; other
    // languages use the localized AI-disclosed greeting.
    if (lang === config.defaultLanguage && config.greeting) {
      return typeof config.greeting === 'function' ? config.greeting(config) : config.greeting;
    }
    return t(lang, 'greeting', { business: config.businessName, agent: config.agentName || 'your assistant' });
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
    // Morning / afternoon / evening first: when a day is chosen but no
    // part of day, ask which part before showing a long list of times.
    if (preference.groupFirst && preference.dateStr && !preference.partOfDay && !preference.timeHint
        && config.slotGrouping !== false) {
      const day = groupSlots(slots).find((g) => g.dateStr === preference.dateStr);
      const parts = day ? ['morning', 'afternoon', 'evening'].filter((k) => day[k].length) : [];
      if (parts.length > 1) {
        session.step = 'day_part';
        session.pendingPreference = preference;
        const labels = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };
        return {
          reply: `For that day, would morning, afternoon or evening suit you best?`,
          quickReplies: parts.map((k) => labels[k]),
          slotGroups: day,
        };
      }
    }
    const picks = pickSlots(slots, preference, 3);
    session.offeredSlots = picks;
    if (!picks.length) {
      session.step = config.waitlistEnabled ? 'waitlist_contact' : 'escalate_contact';
      session.pendingIntent = 'waitlist';
      return {
        reply: tr(session, config.waitlistEnabled ? 'noSlotsWaitlist' : 'noSlots', {
          service: b.service.name, days: config.lookaheadDays, url: config.bookingUrl,
        }),
        quickReplies: [tr(session, 'talkToPerson')],
      };
    }
    session.step = 'slot';
    // Localize slot labels (Spanish/Russian/Arabic dates) for display+buttons.
    for (const slot of picks) {
      const local = formatSlotLabel(langOf(session), slot.start, config.timezone, config.timezoneLabel);
      if (local) slot.label = local;
    }
    const lines = picks.map((s, i) =>
      `• ${s.label}${s.staffName ? tr(session, 'withStaff', { staff: s.staffName }) : ''}  (${i + 1})`);
    return {
      reply:
        `${tr(session, 'slotsIntro', { service: b.service.name })}\n${lines.join('\n')}\n` +
        tr(session, 'slotsHint'),
      slots: picks,
      quickReplies: [...picks.map((s) => s.label), tr(session, 'anotherDay')],
    };
  }

  function summaryGate(session) {
    const b = session.booking;
    session.step = 'confirm';
    return {
      reply: tr(session, 'summary', {
        service: b.service.name, minutes: b.service.durationMinutes, price: b.service.price,
        slot: b.slot.label,
        withStaff: b.slot.staffName ? tr(session, 'withStaff', { staff: b.slot.staffName }) : '',
        location: config.location, name: b.name, email: b.email || '—', phone: b.phone || '—',
      }),
      quickReplies: [tr(session, 'yesBook'), tr(session, 'noChange')],
    };
  }

  function askContact(session) {
    // ONE question at a time; anything already given is never re-asked.
    const b = session.booking;
    session.step = 'contact';
    if (!b.name) return { reply: tr(session, 'askName', { slot: b.slot.label }) };
    if (!b.phone) return { reply: tr(session, 'askPhone') };
    if (!b.email && !b.emailSkipped) return { reply: tr(session, 'askEmail', { name: b.name.split(' ')[0] }) };
    if (b.phone && b.whatsappOptIn === undefined && config.reminders?.whatsapp?.enabled !== false) {
      session.step = 'whatsapp_optin';
      return { reply: tr(session, 'askOptIn', { phone: b.phone }),
        quickReplies: [tr(session, 'optInYes'), tr(session, 'optInNo')] };
    }
    return summaryGate(session);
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
        whatsappOptIn: b.whatsappOptIn === true,
        notes: b.notes || '',
        confirmed: true, // visitor explicitly said yes at the gate
      });
      session.step = 'done';
      session.booking = { ...b, reference: booking.reference };
      const localSlot = formatSlotLabel(langOf(session), booking.start, config.timezone, config.timezoneLabel);
      return {
        reply: tr(session, 'booked', {
          name: b.name, service: booking.serviceName, slot: localSlot || booking.label,
          withStaff: booking.staffName ? tr(session, 'withStaff', { staff: booking.staffName }) : '',
          reference: booking.reference,
          prep: booking.prepNotes ? tr(session, 'prepLine', { prep: booking.prepNotes }) : '',
          calendar: booking.googleCalendarLink,
        }),
        booking, ics, done: true,
        quickReplies: [tr(session, 'bookAnother'), tr(session, 'rescheduleOrCancel')],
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
    return { reply: tr(session, 'manageAsk', { action: tr(session, action) }) };
  }

  async function manageIdentify(session, text) {
    const reference = extractReference(text);
    const email = extractEmail(text);
    const phone = extractPhone(text);
    const identifier = reference || email || phone;
    if (!identifier) return { reply: tr(session, 'manageNeedId') };
    try {
      const { bookings } = await tools.find_booking({
        email_or_phone_or_booking_id: identifier,
        verify: email || phone || session.lead.email || session.lead.phone,
      });
      if (!bookings.length) {
        return {
          reply: tr(session, 'manageNotFound'),
          quickReplies: [tr(session, 'talkToPerson'), quick(session)[0]],
        };
      }
      if (bookings.length > 1) {
        session.manage.candidates = bookings;
        session.step = 'manage_pick';
        return {
          reply: tr(session, 'manageMany', {
            list: bookings.map((b, i) => `${i + 1}. ${b.serviceName} — ${b.label} (${b.reference})`).join('\n'),
            action: tr(session, session.manage.action),
          }),
          quickReplies: bookings.map((b) => b.reference),
        };
      }
      return manageWithBooking(session, bookings[0]);
    } catch (err) {
      if (err instanceof ToolError && err.code === 'verification_required') {
        session.step = 'manage_verify';
        session.manage.reference = reference;
        return { reply: tr(session, 'manageVerify') };
      }
      throw err;
    }
  }

  function latePolicyNote(session, booking) {
    const hoursUntil = (new Date(booking.start).getTime() - now().getTime()) / 3600_000;
    if (hoursUntil >= config.noticeWindowHours) return null;
    return tr(session, 'lateNote', { hours: config.noticeWindowHours, policy: config.cancellationPolicy });
  }

  async function manageWithBooking(session, booking) {
    session.manage.booking = booking;
    const note = latePolicyNote(session, booking);
    session.manage.latePolicyExplained = Boolean(note);
    if (session.manage.action === 'cancel') {
      session.step = 'cancel_confirm';
      return {
        reply:
          tr(session, 'found', { service: booking.serviceName, slot: booking.label, reference: booking.reference }) +
          (note ? `\n${note}` : '') + '\n' + tr(session, 'cancelConfirm'),
        quickReplies: [tr(session, 'yesCancel'), tr(session, 'noKeep')],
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
        tr(session, 'found', { service: booking.serviceName, slot: booking.label, reference: booking.reference }) +
        (note ? `\n${note}` : '') + `\n${offered.reply}`,
    };
  }

  async function escalate(session, text, intentLabel) {
    const email = extractEmail(text) || session.lead.email;
    const phone = extractPhone(text) || session.lead.phone;
    if (!email && !phone) {
      session.step = 'escalate_contact';
      session.pendingIntent = intentLabel;
      return { reply: tr(session, 'escalateAsk', { contact: config.contactName, sla: config.responseSla }) };
    }
    await tools.escalate_to_human({
      summary: [
        `Visitor: ${session.booking.name || session.lead.name || 'unknown'} | ${email || phone}`,
        `Intent: ${intentLabel}${session.currentPageUrl ? ` | page: ${session.currentPageUrl}` : ''}`,
        `Summary: ${session.history.slice(-6).map((m) => `${m.role}: ${m.text}`).join(' | ')}`,
      ].join('\n'),
      visitor_email_or_phone: email || phone,
      visitor_name: session.booking.name || session.lead.name || '',
      page_url: session.currentPageUrl || '',
      intent: intentLabel,
    });
    session.step = 'idle';
    return {
      reply: tr(session, 'escalated', { contact: config.contactName, sla: config.responseSla }),
      escalated: true,
    };
  }

  async function handle(session, message, context = {}) {
    const text = String(message || '').trim().slice(0, 1000);
    session.currentPageUrl = context.currentPageUrl || session.currentPageUrl || '';
    if (!text) return { reply: tr(session, 'empty'), session, done: false, language: langOf(session) };

    // Speak the visitor's language; switch when they switch.
    const detected = detectLanguage(text);
    if (detected && config.supportedLanguages.includes(detected)) session.language = detected;

    session.history.push({ role: 'user', text });
    session.history = session.history.slice(-12);
    captureLead(session, text);
    const details = extractDetails(text, config.services);
    if (details.name && !session.lead.name) session.lead.name = details.name;
    if (['service','time_pref','slot','contact','whatsapp_optin'].includes(session.step)) {
      if (details.name && !session.booking.name) session.booking.name = details.name;
      if (details.email && !session.booking.email) session.booking.email = details.email;
      if (details.phone && !session.booking.phone) session.booking.phone = details.phone;
    }

    const finish = (result) => {
      session.history.push({ role: 'assistant', text: result.reply });
      return {
        session,
        language: langOf(session),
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

    if (!licenceActive(config, now())) {
      return finish({ reply: config.licence?.pausedMessage ||
        tr(session, 'paused', { business: config.businessName,
          contact: config.whatsappNumber ? ' on WhatsApp below' : '' }), paused: true });
    }
    // --- Guardrails first ---------------------------------------------------
    if (isInjectionAttempt(text)) {
      return finish({
        reply: tr(session, 'injection', { business: config.businessName }),
        quickReplies: langOf(session) === config.defaultLanguage ? config.quickReplies : quick(session),
      });
    }
    if (isAdviceRequest(text)) {
      return finish({
        reply: tr(session, 'advice'),
        quickReplies: [quick(session)[0], tr(session, 'talkToPerson')],
      });
    }
    if (isFrustrated(text)) return finish(await escalate(session, text, 'complaint'));
    const intent = parseIntent(text, config);
    if (intent === 'human') return finish(await escalate(session, text, 'human_request'));
    if (isDropOff(text) && session.step !== 'confirm') {
      session.step = 'dropoff_email';
      return finish({ reply: tr(session, 'dropoff', { url: config.bookingUrl }) });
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
            const pref = resolveRelativeDate(text, now(), config.timezone);
            if (pref) return finish(await offerSlots(session, pref));
            session.step = 'time_pref';
            return finish({
              reply: tr(session, 'greatChoice', { service: service.name, price: service.price, minutes: service.durationMinutes }),
              quickReplies: [tr(session, 'tomorrowMorning'), tr(session, 'tomorrowAfternoon'), tr(session, 'firstAvailable')],
            });
          }
          break;
        }
        case 'day_part': {
          const pref = resolveRelativeDate(text, now(), config.timezone);
          const part = pref?.partOfDay
            || (/morning|subah/i.test(text) ? 'morning'
              : /afternoon|dopahar/i.test(text) ? 'afternoon'
                : /evening|shaam/i.test(text) ? 'evening' : null);
          if (part) {
            return finish(await offerSlots(session,
              { ...session.pendingPreference, partOfDay: part }));
          }
          break;
        }
        case 'time_pref': {
          const firstAvail = /first available|any|soonest|earliest|lo antes posible|как можно раньше|أقرب وقت|sab se pehla/i.test(text);
          const pref = firstAvail ? {} : resolveRelativeDate(text, now(), config.timezone);
          if (pref || firstAvail) {
            return finish(await offerSlots(session,
              pref ? { ...pref, groupFirst: true } : {}));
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
                reply: tr(session, 'moveConfirm', {
                  service: session.manage.booking.serviceName, slot: chosen.label,
                  withStaff: chosen.staffName ? tr(session, 'withStaff', { staff: chosen.staffName }) : '',
                }),
                quickReplies: [tr(session, 'yesMove'), tr(session, 'noKeepOriginal')],
              });
            }
            return finish(askContact(session));
          }
          if (/another day|other day|different|otro día|другой день|يوم آخر|koi aur din/i.test(text)) {
            session.step = 'time_pref';
            return finish({ reply: tr(session, 'anotherDayAsk') });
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
          if (/^(skip|no email|nahi|omitir|пропустить)$/i.test(text.trim()) && session.booking.phone) {
            session.booking.emailSkipped = true;
          }
          if (!session.booking.name) {
            const withoutContact = text.replace(email || '', '').replace(phone || '', '')
              .replace(/[,;|]/g, ' ').trim();
            const name = extractName(withoutContact);
            if (name && !/^(skip|yes|no)$/i.test(name)) session.booking.name = name;
          }
          if (email || phone || session.booking.name || session.booking.emailSkipped) {
            return finish(askContact(session));
          }
          break;
        }
        case 'whatsapp_optin': {
          const yesNo = parseYesNo(text);
          if (yesNo !== null) {
            session.booking.whatsappOptIn = yesNo;
            return finish(summaryGate(session));
          }
          break;
        }
        case 'confirm': {
          const yesNo = parseYesNo(text);
          if (yesNo === true) return finish(await confirmBooking(session));
          if (yesNo === false) {
            session.step = 'time_pref';
            session.booking.slot = null;
            return finish({
              reply: tr(session, 'changeWhat'),
              quickReplies: [tr(session, 'tomorrowMorning'), tr(session, 'firstAvailable'), tr(session, 'talkToPerson')],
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
            return finish({ reply: tr(session, 'manageVerifyAgain') });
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
              reply: tr(session, 'cancelled', { service: booking.serviceName, slot: booking.label, reference: booking.reference }),
              booking, done: true,
            });
          }
          if (yesNo === false) {
            session.step = 'idle';
            session.manage = null;
            return finish({ reply: tr(session, 'keepAppointment') });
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
              const localSlot = formatSlotLabel(langOf(session), booking.start, config.timezone, config.timezoneLabel);
              return finish({
                reply: tr(session, 'moved', {
                  service: booking.serviceName, slot: localSlot || booking.label,
                  reference: booking.reference, calendar: booking.googleCalendarLink,
                }),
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
            return finish({ reply: tr(session, 'keepOriginal') });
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
            return finish({ reply: tr(session, 'waitlistDone', { url: config.bookingUrl }), done: true });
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
            return finish({ reply: tr(session, 'dropoffDone', { email, url: config.bookingUrl }), done: true });
          }
          break;
        }
        default:
          break;
      }
      // A clear question can interrupt the flow without losing it.
      if (faq && looksLikeQuestion) {
        return finish({ reply: faq.answer(config) + tr(session, 'backToBooking', { prompt: promptFor(session) }) });
      }
      if (manageIntent && session.step !== 'manage_identify') {
        return finish(await startManage(session, manageIntent === 'find' ? 'reschedule' : manageIntent));
      }
      return finish({ reply: tr(session, 'sorry') + promptFor(session) });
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
    if (intent === 'book' || (service && /\b(book|appointment|slot|available|when|reservar|cita)\b/i.test(text)) ||
        (service && /(записаться|حجز|موعد)/.test(text))) {
      session.booking = {};
      if (service || pageService) session.booking.service = service || pageService;
      const pref = resolveRelativeDate(text, now(), config.timezone);
      if (session.lead.email) session.booking.email = session.lead.email;
      if (session.lead.phone) session.booking.phone = session.lead.phone;
      if (details.name) session.booking.name = details.name;
      if (details.email) session.booking.email = details.email;
      if (details.phone) session.booking.phone = details.phone;
      if (!session.booking.service) {
        session.step = 'service';
        return finish({
          reply: tr(session, 'whichService', { list: serviceList() }),
          quickReplies: config.services.map((s) => s.name),
        });
      }
      if (pref) return finish(await offerSlots(session, pref));
      session.step = 'time_pref';
      return finish({
        reply: tr(session, 'greatChoice', {
          service: session.booking.service.name, price: session.booking.service.price,
          minutes: session.booking.service.durationMinutes,
        }),
        quickReplies: [tr(session, 'tomorrowMorning'), tr(session, 'tomorrowAfternoon'), tr(session, 'firstAvailable')],
      });
    }

    const intentAnswers = {
      price: () => matchFaq('price', config)?.answer(config),
      hours: () => matchFaq('hours', config)?.answer(config),
      location: () => matchFaq('where', config)?.answer(config),
      services: () => tr(session, 'servicesList', { list: serviceList() }),
      parking: () => config.knowledge?.parking,
      payment: () => config.knowledge?.payment,
      policy: () => config.cancellationPolicy,
      accessibility: () => config.knowledge?.accessibility,
    };
    if (intent === 'insurance') {
      if (config.knowledge?.insurance) {
        return finish({ reply: config.knowledge.insurance, quickReplies: [quick(session)[0], tr(session, 'talkToPerson')] });
      }
      const esc = await escalate(session, text, 'insurance_question');
      return finish({ ...esc, reply: `${tr(session, 'insuranceUnknown')}\n${esc.reply}` });
    }
    if (intentAnswers[intent]) {
      const answer = intentAnswers[intent]();
      if (answer) return finish({ reply: answer, quickReplies: [quick(session)[0], tr(session, 'talkToPerson')] });
    }

    if (service) {
      return finish({
        reply: tr(session, 'serviceInfo', {
          service: service.name, price: service.price, minutes: service.durationMinutes,
          prep: service.prepNotes ? ` ${service.prepNotes}` : '',
        }),
        quickReplies: [tr(session, 'bookService', { service: service.name }), tr(session, 'prices'), tr(session, 'openingHours')],
      });
    }

    if (intent === 'greeting' || !session.greeted) {
      session.greeted = true;
      if (intent === 'greeting') {
        const pageNote = pageService
          ? tr(session, 'pageNote', { service: pageService.name }) : '';
        return finish({
          reply: greeting(langOf(session)) + pageNote,
          quickReplies: langOf(session) === config.defaultLanguage ? config.quickReplies : quick(session),
        });
      }
    }
    if (intent === 'thanks') {
      return finish({ reply: tr(session, 'thanks') });
    }

    const faq = matchFaq(text, config);
    if (faq) return finish({ reply: faq.answer(config), quickReplies: [quick(session)[0], tr(session, 'talkToPerson')] });

    if (session.lead.email || session.lead.phone) {
      await store.addLead({ at: now().toISOString(), ...session.lead, notes: 'shared in chat' });
      return finish({ reply: tr(session, 'leadNoted'), quickReplies: [quick(session)[0]] });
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
    return finish({ ...escalated, reply: `${tr(session, 'unknown')}\n${escalated.reply}` });
  }

  function promptFor(session) {
    switch (session.step) {
      case 'service': return tr(session, 'promptService', { list: serviceList() });
      case 'time_pref': return tr(session, 'promptTime');
      case 'slot':
      case 'reschedule_slot': return tr(session, 'promptSlot');
      case 'contact': return tr(session, 'promptContact');
      case 'confirm': return tr(session, 'promptConfirm');
      case 'manage_identify': return tr(session, 'promptManage');
      default: return tr(session, 'promptHelp');
    }
  }

  return {
    config, store, tools, newSession, greeting, handle,
    whatsappLink: (b) => whatsappLink(config, b),
  };
}

export default createAgent;
