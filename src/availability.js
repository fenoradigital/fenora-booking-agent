/**
 * Availability engine — the calendar brain.
 *
 * Generates real bookable slots from:
 *   business hours per weekday  ×  staff hours (intersected)
 *   service duration + buffer   ×  holidays / blocked dates
 *   existing confirmed bookings (they block their staff member's diary)
 *   lead time + lookahead window, all timezone-correct.
 *
 * Pure function of (config, bookings, query) — easy to unit test.
 */

import { serviceById } from './config.js';
import {
  addDays, dateStrOf, formatSlot, formatSlotDual, fromMinutes, partOfDayOf,
  toMinutes, weekdayOf, zonedToUtc,
} from './time.js';

function intersectWindows(a = [], b = []) {
  const out = [];
  for (const [aStart, aEnd] of a) {
    for (const [bStart, bEnd] of b) {
      const start = Math.max(toMinutes(aStart), toMinutes(bStart));
      const end = Math.min(toMinutes(aEnd), toMinutes(bEnd));
      if (end > start) out.push([fromMinutes(start), fromMinutes(end)]);
    }
  }
  return out;
}

function eligibleStaff(config, serviceId, staffId) {
  const staff = config.staff || [];
  if (!staff.length) return [{ id: null, name: null, services: null, hours: null }];
  return staff.filter((s) =>
    (!staffId || s.id === staffId) &&
    (!s.services || s.services.includes(serviceId)));
}

/**
 * check_availability(serviceId, dateRange, staffId?)
 * @param {object} config resolved config
 * @param {Array} bookings existing bookings (any status; only 'confirmed' blocks)
 * @param {object} query { serviceId, from?, to?, staffId?, now?, limit? }
 *        from/to are dateStrs in the business timezone.
 * @returns {{service:object, slots:Array, timezone:string}}
 *   slot: { start, end, staffId, staffName, dateStr, label }
 */
export function checkAvailability(config, bookings = [], query = {}) {
  const service = serviceById(config, query.serviceId);
  if (!service) throw Object.assign(new Error(`Unknown service: ${query.serviceId}`), { code: 'unknown_service' });

  const tz = config.timezone || 'UTC';
  const now = query.now || new Date();
  const todayStr = dateStrOf(now, tz);
  const from = query.from && query.from > todayStr ? query.from : todayStr;
  const maxTo = addDays(todayStr, config.lookaheadDays ?? 14);
  const to = query.to && query.to < maxTo ? query.to : maxTo;
  const limit = query.limit ?? 200;
  const earliest = now.getTime() + (config.leadTimeMinutes ?? 0) * 60_000;
  const closed = new Set([...(config.holidays || []), ...(config.blockedDates || [])]);
  const interval = config.slotIntervalMinutes || 30;
  const duration = service.durationMinutes;
  const buffer = service.bufferMinutes || 0;

  const confirmed = bookings.filter((b) => b.status === 'confirmed');
  const slots = [];

  for (let dateStr = from; dateStr <= to && slots.length < limit; dateStr = addDays(dateStr, 1)) {
    if (closed.has(dateStr)) continue;
    const weekday = weekdayOf(dateStr);
    const businessWindows = config.businessHours?.[weekday] || [];
    if (!businessWindows.length) continue;

    for (const member of eligibleStaff(config, service.id, query.staffId)) {
      const windows = member.hours
        ? intersectWindows(businessWindows, member.hours[weekday] || [])
        : businessWindows;

      for (const [open, close] of windows) {
        for (let startMin = toMinutes(open);
          startMin + duration <= toMinutes(close) && slots.length < limit;
          startMin += interval) {
          const start = zonedToUtc(dateStr, fromMinutes(startMin), tz);
          if (start.getTime() < earliest) continue;
          const end = new Date(start.getTime() + duration * 60_000);

          const clash = confirmed.some((b) => {
            if (member.id && b.staffId && b.staffId !== member.id) return false;
            const bStart = new Date(b.start).getTime();
            const bEnd = new Date(b.end).getTime() + (b.bufferMinutes || 0) * 60_000;
            return start.getTime() < bEnd && bStart < end.getTime() + buffer * 60_000;
          });
          if (clash) continue;

          slots.push({
            start: start.toISOString(),
            end: end.toISOString(),
            staffId: member.id,
            staffName: member.name,
            dateStr,
            partOfDay: partOfDayOf(start, tz),
            label: formatSlotDual(start, config.displayTimezones)
              || formatSlot(start, tz, config.timezoneLabel),
          });
        }
      }
    }
  }

  slots.sort((a, b) => a.start.localeCompare(b.start) || String(a.staffId).localeCompare(String(b.staffId)));
  return { service, slots: slots.slice(0, limit), timezone: tz };
}

/** Is one specific slot still free? Used as the final gate before booking. */
export function isSlotFree(config, bookings, { serviceId, start, staffId, now, ignoreReference }) {
  const others = bookings.filter((b) => b.reference !== ignoreReference);
  const dateStr = dateStrOf(new Date(start), config.timezone || 'UTC');
  const { slots } = checkAvailability(config, others, {
    serviceId, from: dateStr, to: dateStr, staffId, now,
  });
  return slots.some((s) => s.start === new Date(start).toISOString() &&
    (!staffId || s.staffId === staffId));
}

/**
 * Pick 2–3 presentable slots: honour a preferred date / part-of-day /
 * exact time when given, otherwise earliest spread across the day.
 */
export function pickSlots(slots, preference = {}, count = 3) {
  if (!slots.length) return [];
  let pool = slots;
  if (preference.dateStr) {
    const onDay = pool.filter((s) => s.dateStr === preference.dateStr);
    if (onDay.length) pool = onDay;
    else pool = pool.filter((s) => s.dateStr >= preference.dateStr);
    if (!pool.length) pool = slots;
  }
  if (preference.partOfDay) {
    const hourOf = (s) => Number(s.label.match(/at (\d{1,2}):/)?.[1] || 0) +
      (/PM/.test(s.label) && !/12:/.test(s.label) ? 12 : 0);
    const inPart = pool.filter((s) => {
      if (s.partOfDay) return s.partOfDay === preference.partOfDay;
      const h = hourOf(s);
      return preference.partOfDay === 'morning' ? h < 12
        : preference.partOfDay === 'afternoon' ? h >= 12 && h < 17
          : h >= 17;
    });
    if (inPart.length) pool = inPart;
  }
  if (preference.timeHint) {
    const target = toMinutes(preference.timeHint);
    const minutesOf = (s) => {
      const m = s.label.match(/at (\d{1,2}):(\d{2})\s*(AM|PM)/);
      if (!m) return 0;
      let h = Number(m[1]) % 12;
      if (m[3] === 'PM') h += 12;
      return h * 60 + Number(m[2]);
    };
    pool = [...pool].sort((a, b) =>
      Math.abs(minutesOf(a) - target) - Math.abs(minutesOf(b) - target) ||
      a.start.localeCompare(b.start));
    // Exact/closest first, then the next distinct times chronologically.
    const first = pool[0];
    const rest = pool.slice(1).sort((a, b) => a.start.localeCompare(b.start));
    pool = [first, ...rest];
  }
  // Dedupe identical start times (different staff) for presentation,
  // keeping the first staff member; spread picks when many are available.
  const seen = new Set();
  const distinct = pool.filter((s) => (seen.has(s.start) ? false : seen.add(s.start)));
  if (distinct.length <= count) return distinct;
  if (preference.earliest || preference.dateStr || preference.partOfDay || preference.timeHint) {
    return distinct.slice(0, count);
  }
  const picks = [distinct[0]];
  const step = Math.max(1, Math.floor(distinct.length / count));
  for (let i = step; picks.length < count && i < distinct.length; i += step) picks.push(distinct[i]);
  return picks.slice(0, count);
}

/**
 * Group slots by day, then morning / afternoon / evening — so chat can
 * ask "morning, afternoon or evening?" before showing times.
 * Returns [{ dateStr, morning: [...], afternoon: [...], evening: [...] }]
 */
export function groupSlots(slots) {
  const byDay = new Map();
  for (const slot of slots) {
    if (!byDay.has(slot.dateStr)) {
      byDay.set(slot.dateStr, { dateStr: slot.dateStr, morning: [], afternoon: [], evening: [] });
    }
    const part = slot.partOfDay || 'morning';
    byDay.get(slot.dateStr)[part].push(slot);
  }
  return [...byDay.values()].sort((a, b) => a.dateStr.localeCompare(b.dateStr));
}
