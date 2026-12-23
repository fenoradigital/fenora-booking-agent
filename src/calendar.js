/**
 * Calendar invites + reminder hooks.
 *
 * Every confirmed booking can produce:
 *   - an .ics file (attach to a confirmation email; works everywhere)
 *   - a Google Calendar "add event" link (one click, no API key)
 *   - a reminder webhook payload (your email/WhatsApp sender consumes it;
 *     this project deliberately never fakes sending messages itself)
 *
 * Optional: a Google Calendar API adapter is documented in the README
 * (service-account env vars) for businesses that want events written
 * straight into a shared calendar.
 */

function icsDate(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeIcs(text = '') {
  return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;')
    .replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** RFC 5545 .ics content for one booking. */
export function icsForBooking(booking, config) {
  const title = `${booking.serviceName} — ${config.businessName}`;
  const description = [
    `Booking reference: ${booking.reference}`,
    booking.staffName ? `With: ${booking.staffName}` : '',
    booking.prepNotes || '',
    `Need to change it? Reply to your confirmation or message us on WhatsApp.`,
  ].filter(Boolean).join('\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//fenora-booking-agent//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${booking.reference}@fenora-booking-agent`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(booking.start)}`,
    `DTEND:${icsDate(booking.end)}`,
    `SUMMARY:${escapeIcs(title)}`,
    `LOCATION:${escapeIcs(config.location || '')}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    `STATUS:${booking.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT24H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcs(`Reminder: ${title} tomorrow`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/** One-click Google Calendar "add event" URL (no API key needed). */
export function googleCalendarLink(booking, config) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${booking.serviceName} — ${config.businessName}`,
    dates: `${icsDate(booking.start)}/${icsDate(booking.end)}`,
    details: `Booking reference: ${booking.reference}${booking.prepNotes ? `\n${booking.prepNotes}` : ''}`,
    location: config.location || '',
    ctz: config.timezone || 'UTC',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Reminder hook payload. POST this to REMINDER_WEBHOOK_URL (your email /
 * WhatsApp sender, Zapier, Make, n8n...) — schedule sends at
 * `sendAt` times. Example payload shape is documented in the README.
 */
export function reminderPayload(booking, config) {
  const start = new Date(booking.start).getTime();
  return {
    type: 'booking_reminder_schedule',
    businessName: config.businessName,
    reference: booking.reference,
    service: booking.serviceName,
    staff: booking.staffName || null,
    start: booking.start,
    end: booking.end,
    timezone: config.timezone,
    customer: { name: booking.name, email: booking.email, phone: booking.phone },
    whatsapp: whatsappReminderPlan(booking, config),
    reminders: reminderTimings(config).map((h) => ({
      sendAt: new Date(start - h * 3600_000).toISOString(),
      channel: 'whatsapp',
      template: `reminder_${h}h`,
    })),
    calendar: { googleLink: googleCalendarLink(booking, config) },
  };
}

/** Configured reminder timings in hours (default 24h + 2h). */
export function reminderTimings(config) {
  const t = config?.reminders?.whatsapp?.timingsHours;
  return Array.isArray(t) && t.length ? t.filter((h) => Number(h) > 0) : [24, 2];
}

/**
 * WhatsApp confirmation + reminder plan for one booking.
 * Honest by design: this prepares message text, a wa.me link and a
 * webhook schedule. Automated sending requires the business's own
 * WhatsApp Business API / provider setup. Opt-in is required.
 */
export function whatsappReminderPlan(booking, config) {
  const wa = config?.reminders?.whatsapp || {};
  const optedIn = booking.whatsappOptIn === true;
  const phone = String(booking.phone || '').replace(/\D/g, '');
  const when = new Date(booking.start).toLocaleString('en-GB', {
    timeZone: config.timezone, weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit',
  });
  const confirmationText =
    `Hi ${booking.name || 'there'}, your ${booking.serviceName} at ${config.businessName} ` +
    `is booked for ${when} (${config.timezoneLabel || config.timezone}). ` +
    `Reference: ${booking.reference}. Need to change it? Just reply here.`;
  const start = new Date(booking.start).getTime();
  return {
    enabled: wa.enabled !== false,
    optInRequired: wa.optInRequired !== false,
    optedIn,
    canAutoSend: false, // needs WhatsApp Business API/provider per business
    confirmation: wa.confirmation === false ? null : {
      channel: 'whatsapp',
      text: confirmationText,
      waLink: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(confirmationText)}` : null,
    },
    reminders: reminderTimings(config).map((h) => ({
      sendAt: new Date(start - h * 3600_000).toISOString(),
      hoursBefore: h,
      channel: 'whatsapp',
      text: `Reminder: your ${booking.serviceName} at ${config.businessName} is on ${when}. ` +
        `Reference: ${booking.reference}. Reply here if you need to reschedule.`,
    })),
  };
}
