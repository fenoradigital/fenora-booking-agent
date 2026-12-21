/**
 * The agent's tools — real functions, also exposed as HTTP endpoints
 * (src/server.js) and as LLM tool schemas (schemas/tools.json +
 * schemas/tools.anthropic.json). Parameter names match the schemas.
 *
 *   check_availability(service_id, date_range, staff_id?)
 *   create_booking(service_id, datetime, customer_name, phone, email, notes?)
 *   find_booking(email_or_phone_or_booking_id, verify?)
 *   update_booking(booking_id, new_datetime)
 *   cancel_booking(booking_id, reason?)
 *   escalate_to_human(summary, visitor_email_or_phone)
 *
 * Guardrails enforced here, not just in the prompt:
 *   - create_booking refuses unless `confirmed: true` (the visitor saw the
 *     summary and explicitly said yes) and the slot is still free.
 *   - find_booking by reference requires a matching email/phone (`verify`)
 *     before any booking details are exposed (privacy).
 *   - reschedule/cancel inside the notice window require
 *     `acknowledge_late_policy: true` after the policy was explained.
 */

import { randomBytes } from 'node:crypto';
import { checkAvailability, isSlotFree } from './availability.js';
import { serviceById } from './config.js';
import { formatSlot } from './time.js';
import { googleCalendarLink, icsForBooking, reminderPayload } from './calendar.js';

export class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function newReference() {
  return `FBA-${randomBytes(3).toString('hex').toUpperCase()}`;
}

function publicBooking(booking, config) {
  if (!booking) return null;
  return {
    ...booking,
    label: formatSlot(new Date(booking.start), config.timezone, config.timezoneLabel),
    googleCalendarLink: googleCalendarLink(booking, config),
  };
}

export function createTools({ config, store, now = () => new Date(), notify = async () => {} }) {
  async function check_availability({ service_id, date_range, staff_id } = {}) {
    const bookings = await store.list();
    const { service, slots } = checkAvailability(config, bookings, {
      serviceId: service_id,
      from: date_range?.from,
      to: date_range?.to,
      staffId: staff_id || undefined,
      now: now(),
    });
    return { service: { id: service.id, name: service.name }, timezone: config.timezone, slots };
  }

  async function create_booking({
    service_id, datetime, staff_id, customer_name, phone, email, notes, confirmed, whatsappOptIn,
  } = {}) {
    if (confirmed !== true) {
      throw new ToolError('confirmation_required',
        'Booking not created: the visitor must explicitly confirm the summary first.');
    }
    const service = serviceById(config, service_id);
    if (!service) throw new ToolError('unknown_service', `Unknown service: ${service_id}`);
    if (!customer_name || (!phone && !email)) {
      throw new ToolError('missing_contact', 'A name plus a phone number or email are required.');
    }
    const start = new Date(datetime);
    if (Number.isNaN(start.getTime())) throw new ToolError('bad_datetime', `Invalid datetime: ${datetime}`);

    const bookings = await store.list();
    const free = isSlotFree(config, bookings, {
      serviceId: service_id, start: start.toISOString(), staffId: staff_id || undefined, now: now(),
    });
    if (!free) {
      throw new ToolError('slot_taken', 'That time is no longer available. Please pick another slot.');
    }
    // Resolve which staff member takes it when not specified.
    let staff = (config.staff || []).find((s) => s.id === staff_id) || null;
    if (!staff && (config.staff || []).length) {
      const { slots } = checkAvailability(config, bookings, {
        serviceId: service_id,
        from: start.toISOString().slice(0, 10),
        to: start.toISOString().slice(0, 10),
        now: now(),
      });
      const match = slots.find((s) => s.start === start.toISOString());
      staff = (config.staff || []).find((s) => s.id === match?.staffId) || null;
    }

    const booking = {
      reference: newReference(),
      status: 'confirmed',
      serviceId: service.id,
      serviceName: service.name,
      staffId: staff?.id || null,
      staffName: staff?.name || null,
      start: start.toISOString(),
      end: new Date(start.getTime() + service.durationMinutes * 60_000).toISOString(),
      bufferMinutes: service.bufferMinutes || 0,
      name: customer_name,
      phone: phone || '',
      email: (email || '').toLowerCase(),
      notes: notes || '',
      whatsappOptIn: whatsappOptIn === true,
      prepNotes: service.prepNotes || '',
      createdAt: now().toISOString(),
      updatedAt: now().toISOString(),
    };
    await store.create(booking);
    await notify({ type: 'booking_created', booking, reminder: reminderPayload(booking, config) });
    return {
      booking: publicBooking(booking, config),
      ics: icsForBooking(booking, config),
    };
  }

  function identityMatches(booking, verify) {
    if (!verify) return false;
    const needle = String(verify).trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return (booking.email && booking.email.toLowerCase() === needle) ||
      (digits.length >= 7 && booking.phone &&
        booking.phone.replace(/\D/g, '').endsWith(digits.slice(-9)));
  }

  async function find_booking({ email_or_phone_or_booking_id, verify } = {}) {
    const identifier = String(email_or_phone_or_booking_id || '').trim();
    if (!identifier) throw new ToolError('missing_identifier', 'Give an email, phone number or booking reference.');
    if (/^FBA-/i.test(identifier)) {
      const booking = await store.get(identifier.toUpperCase());
      if (!booking) return { bookings: [] };
      // Privacy: a reference alone never exposes details.
      if (!identityMatches(booking, verify)) {
        throw new ToolError('verification_required',
          'To protect privacy, please confirm the email or phone number used for this booking.');
      }
      return { bookings: [publicBooking(booking, config)] };
    }
    const found = await store.findByContact(identifier);
    return {
      bookings: found
        .filter((b) => b.status === 'confirmed')
        .sort((a, b) => a.start.localeCompare(b.start))
        .map((b) => publicBooking(b, config)),
    };
  }

  function assertPolicy(booking, acknowledge) {
    const hoursUntil = (new Date(booking.start).getTime() - now().getTime()) / 3600_000;
    const insideWindow = hoursUntil < (config.noticeWindowHours ?? 24);
    if (insideWindow && acknowledge !== true) {
      throw new ToolError('late_policy',
        `This appointment is inside the ${config.noticeWindowHours}-hour notice window. ` +
        `${config.cancellationPolicy} Confirm you understand before I proceed.`);
    }
    return insideWindow;
  }

  async function update_booking({ booking_id, new_datetime, staff_id, acknowledge_late_policy } = {}) {
    const booking = await store.get(String(booking_id || '').toUpperCase());
    if (!booking || booking.status !== 'confirmed') {
      throw new ToolError('not_found', 'No confirmed booking with that reference.');
    }
    assertPolicy(booking, acknowledge_late_policy);
    const start = new Date(new_datetime);
    if (Number.isNaN(start.getTime())) throw new ToolError('bad_datetime', `Invalid datetime: ${new_datetime}`);
    const bookings = await store.list();
    const free = isSlotFree(config, bookings, {
      serviceId: booking.serviceId, start: start.toISOString(),
      staffId: staff_id || booking.staffId || undefined, now: now(),
      ignoreReference: booking.reference,
    });
    if (!free) throw new ToolError('slot_taken', 'That new time is not available. Please pick another slot.');
    const service = serviceById(config, booking.serviceId);
    const updated = await store.update(booking.reference, {
      start: start.toISOString(),
      end: new Date(start.getTime() + service.durationMinutes * 60_000).toISOString(),
      ...(staff_id ? { staffId: staff_id } : {}),
    }, 'booking_rescheduled');
    await notify({ type: 'booking_rescheduled', booking: updated, reminder: reminderPayload(updated, config) });
    return { booking: publicBooking(updated, config), ics: icsForBooking(updated, config) };
  }

  async function cancel_booking({ booking_id, reason, acknowledge_late_policy } = {}) {
    const booking = await store.get(String(booking_id || '').toUpperCase());
    if (!booking || booking.status !== 'confirmed') {
      throw new ToolError('not_found', 'No confirmed booking with that reference.');
    }
    assertPolicy(booking, acknowledge_late_policy);
    const updated = await store.update(booking.reference, {
      status: 'cancelled', cancelReason: reason || '',
    }, 'booking_cancelled');
    await notify({ type: 'booking_cancelled', booking: updated });
    return { booking: publicBooking(updated, config) };
  }

  async function escalate_to_human({ summary, visitor_email_or_phone, visitor_name, page_url, intent } = {}) {
    const entry = {
      at: now().toISOString(),
      name: visitor_name || '',
      email: /@/.test(visitor_email_or_phone || '') ? visitor_email_or_phone : '',
      phone: /@/.test(visitor_email_or_phone || '') ? '' : (visitor_email_or_phone || ''),
      pageUrl: page_url || '',
      intent: intent || 'question',
      summary: summary || '',
    };
    await store.addEscalation(entry);
    await notify({ type: 'escalation', escalation: entry });
    return { escalated: true, responseSla: config.responseSla };
  }

  async function join_waitlist({ service_id, name, email, phone, preference } = {}) {
    const entry = {
      at: now().toISOString(), serviceId: service_id || '', name: name || '',
      email: email || '', phone: phone || '', notes: preference || '',
    };
    await store.addWaitlist(entry);
    await notify({ type: 'waitlist', waitlist: entry });
    return { waitlisted: true };
  }

  return {
    check_availability, create_booking, find_booking,
    update_booking, cancel_booking, escalate_to_human, join_waitlist,
  };
}
