/**
 * Timezone-correct date/time helpers. Zero dependencies — built on Intl.
 *
 * Conventions:
 *  - A "dateStr" is a calendar date in the business timezone: 'YYYY-MM-DD'.
 *  - Instants are real Date objects / ISO strings (UTC).
 *  - zonedToUtc() converts a wall-clock date+time in a timezone to an instant.
 */

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Parts of an instant as seen in `timeZone`. */
export function zonedParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second),
    weekday: parts.weekday.toLowerCase().slice(0, 3),
  };
}

export function dateStrOf(date, timeZone) {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function tzOffsetMs(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convert wall-clock 'YYYY-MM-DD' + 'HH:MM' in `timeZone` to a UTC Date. */
export function zonedToUtc(dateStr, timeStr, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes settle DST-transition edges for all practical cases.
  for (let i = 0; i < 2; i += 1) {
    guess = Date.UTC(y, m - 1, d, hh, mm) - tzOffsetMs(new Date(guess), timeZone);
  }
  return new Date(guess);
}

/** Add days to a dateStr (pure calendar math, timezone-free). */
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Weekday key ('mon'...) of a calendar dateStr. */
export function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 'Tuesday, Dec 22 at 11:00 AM PKT' style label for a slot instant. */
export function formatSlot(date, timeZone, tzLabel) {
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'long', month: 'short', day: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: '2-digit', hourCycle: 'h12',
  }).format(date);
  const zone = tzLabel || new Intl.DateTimeFormat('en-US', {
    timeZone, timeZoneName: 'short',
  }).formatToParts(date).find((p) => p.type === 'timeZoneName')?.value || timeZone;
  return `${day} at ${time} ${zone}`;
}

export function formatDateLong(dateStr, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(zonedToUtc(dateStr, '12:00', timeZone));
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/**
 * Resolve a relative-date phrase against "now" in the business timezone.
 * Returns { dateStr, partOfDay: 'morning'|'afternoon'|'evening'|null,
 *           timeHint: 'HH:MM'|null, label } or null when nothing date-like.
 * Handles: today, tomorrow, day after tomorrow, (this|next) <weekday>,
 * bare weekday, "in 3 days", "22 Dec", "Dec 22", ISO dates, "next week".
 */
export function resolveRelativeDate(text = '', now = new Date(), timeZone = 'UTC') {
  const lower = ` ${String(text).toLowerCase()} `;
  const todayStr = dateStrOf(now, timeZone);
  let dateStr = null;
  let label = null;

  const iso = lower.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const dmy = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  const mdy = lower.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  const inDays = lower.match(/\bin\s+(\d{1,2})\s+days?\b/);

  if (iso) {
    dateStr = `${iso[1]}-${iso[2]}-${iso[3]}`; label = dateStr;
  } else if (dmy || mdy) {
    const day = Number(dmy ? dmy[1] : mdy[2]);
    const month = MONTHS[dmy ? dmy[2] : mdy[1]];
    const [ty] = todayStr.split('-').map(Number);
    let candidate = `${ty}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (candidate < todayStr) candidate = addDays(candidate, 365).replace(/^\d{4}/, String(ty + 1));
    dateStr = candidate; label = candidate;
  } else if (/\bday after tomorrow\b/.test(lower) || /(pasado mañana|послезавтра|بعد غد|پرسوں)/.test(lower)) {
    dateStr = addDays(todayStr, 2); label = 'day after tomorrow';
  } else if (/\b(tomorrow|tommorow|tomorow|tomorroww|mañana|kal)\b/.test(lower) || /(завтра|غداً|غدا|کل|कल)/.test(lower)) {
    dateStr = addDays(todayStr, 1); label = 'tomorrow';
  } else if (/\b(today|todya|hoy|aaj)\b/.test(lower) || /(сегодня|اليوم|آج|आज)/.test(lower)) {
    dateStr = todayStr; label = 'today';
  } else if (inDays) {
    dateStr = addDays(todayStr, Number(inDays[1])); label = `in ${inDays[1]} days`;
  } else {
    const wd = lower.match(/\b(this|next)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
    if (wd) {
      const target = WEEKDAYS.indexOf(wd[2].slice(0, 3));
      const current = WEEKDAYS.indexOf(weekdayOf(todayStr));
      let delta = (target - current + 7) % 7;
      if (wd[1] === 'next') delta = delta === 0 ? 7 : delta + 7;
      else if (delta === 0) delta = 7; // bare/this weekday today → next week occurrence is safer to offer
      dateStr = addDays(todayStr, delta); label = wd[0].trim();
    } else if (/\b(next week|próxima semana|agle haftay|aglay haftay)\b/.test(lower) || /(следующей неделе|الأسبوع القادم|اگلے ہفتے)/.test(lower)) {
      dateStr = addDays(todayStr, 7); label = 'next week';
    }
  }

  let partOfDay = null;
  if (/\b(morning|mornig|subah)\b/.test(lower) || /(por la mañana|утром|صباحاً|صباحا|صبح|सुबह)/.test(lower)) partOfDay = 'morning';
  else if (/\b(afternoon|dopahar)\b/.test(lower) || /(por la tarde|днём|днем|بعد الظهر|دوپہر)/.test(lower)) partOfDay = 'afternoon';
  else if (/\b(evening|evning|shaam|sham)\b/.test(lower) || /(por la noche|вечером|مساءً|مساء|شام)/.test(lower)) partOfDay = 'evening';

  let timeHint = null;
  const t12 = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  const t24 = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (t12) {
    let h = Number(t12[1]) % 12;
    if (t12[3] === 'pm') h += 12;
    timeHint = `${String(h).padStart(2, '0')}:${t12[2] || '00'}`;
  } else if (t24) {
    timeHint = `${String(Number(t24[1])).padStart(2, '0')}:${t24[2]}`;
  }

  if (!dateStr && !partOfDay && !timeHint) return null;
  return { dateStr, partOfDay, timeHint, label };
}

/** Minutes since midnight for 'HH:MM'. */
export function toMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}
export function fromMinutes(mins) {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** 'morning' (<12) | 'afternoon' (12–17) | 'evening' (>=17) in a timezone. */
export function partOfDayOf(date, timeZone) {
  const h = zonedParts(date, timeZone).hour;
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

/**
 * Dual-timezone label for UK/US-facing businesses, e.g.
 * "Wed 23 Dec, 9:00 AM London / 4:00 AM New York".
 * displayTimezones: [{ timeZone, label }, ...] (first entry owns the day).
 */
export function formatSlotDual(date, displayTimezones) {
  if (!displayTimezones?.length) return null;
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: displayTimezones[0].timeZone, weekday: 'short', day: 'numeric', month: 'short',
  }).format(date);
  const times = displayTimezones.map(({ timeZone, label }) => {
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: 'numeric', minute: '2-digit', hour12: true,
    }).format(date).toUpperCase();
    return `${time} ${label}`;
  });
  return `${day}, ${times.join(' / ')}`;
}
