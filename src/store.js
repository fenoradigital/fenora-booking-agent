/**
 * Booking store — the "sheet".
 *
 * Pluggable storage behind one small interface:
 *   MemoryStore        in-memory (tests, demos)
 *   FileSheetStore     JSON data file + bookings.csv sheet (default;
 *                      open the CSV in Excel / Google Sheets any time)
 *   GoogleSheetsStore  appends every event as a row to a Google Sheet via
 *                      an Apps Script webhook you deploy (see README);
 *                      keeps an in-memory copy for availability checks.
 *
 * Every booking lifecycle event (created / rescheduled / cancelled /
 * waitlist / escalation / lead) writes one sheet row:
 *   timestamp, event, reference, status, service, staff, start, end,
 *   name, email, phone, notes
 */

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const SHEET_COLUMNS = [
  'timestamp', 'event', 'reference', 'status', 'service', 'staff',
  'start', 'end', 'name', 'email', 'phone', 'whatsappOptIn', 'notes',
];

export function sheetRow(event, booking = {}, extra = {}) {
  return {
    timestamp: new Date().toISOString(),
    event,
    reference: booking.reference || '',
    status: booking.status || '',
    service: booking.serviceName || booking.serviceId || '',
    staff: booking.staffName || booking.staffId || '',
    start: booking.start || '',
    end: booking.end || '',
    name: booking.name || extra.name || '',
    email: booking.email || extra.email || '',
    phone: booking.phone || extra.phone || '',
    notes: extra.notes || booking.notes || '',
  };
}

export function toCsvRow(row) {
  return SHEET_COLUMNS.map((col) => {
    const value = String(row[col] ?? '');
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  }).join(',');
}

class BaseStore {
  constructor() {
    this.bookings = [];
    this.rows = [];
    this.waitlist = [];
    this.escalations = [];
    this.leads = [];
    this.notifications = [];
  }

  async init() { return this; }
  async persist() {}
  async appendRow(row) { this.rows.push(row); }

  async create(booking) {
    this.bookings.push(booking);
    await this.appendRow(sheetRow('booking_created', booking));
    await this.persist();
    return booking;
  }

  async update(reference, patch, event = 'booking_updated') {
    const booking = this.bookings.find((b) => b.reference === reference);
    if (!booking) return null;
    Object.assign(booking, patch, { updatedAt: new Date().toISOString() });
    await this.appendRow(sheetRow(event, booking));
    await this.persist();
    return booking;
  }

  async get(reference) {
    return this.bookings.find((b) => b.reference === reference) || null;
  }

  async list() { return [...this.bookings]; }

  async findByContact(identifier) {
    const needle = String(identifier || '').trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return this.bookings.filter((b) =>
      (b.email && b.email.toLowerCase() === needle) ||
      (digits.length >= 7 && b.phone && b.phone.replace(/\D/g, '').endsWith(digits.slice(-9))));
  }

  async addWaitlist(entry) {
    this.waitlist.push(entry);
    await this.appendRow(sheetRow('waitlist', {}, entry));
    await this.persist();
    return entry;
  }

  async addEscalation(entry) {
    this.escalations.push(entry);
    await this.appendRow(sheetRow('escalation', {}, {
      ...entry, notes: entry.summary || '',
    }));
    await this.persist();
    return entry;
  }

  async addNotification(record) {
    this.notifications.push(record);
    await this.appendRow(sheetRow(`notify_${record.kind}`, {}, {
      name: '', email: record.to || '', notes: record.subject || '',
    }));
    await this.persist();
    return record;
  }

  async listNotifications() { return [...this.notifications]; }

  async updateNotification(id, patch) {
    const record = this.notifications.find((n) => n.id === id);
    if (!record) return null;
    Object.assign(record, patch);
    await this.persist();
    return record;
  }

  async listWaitlist() { return [...this.waitlist]; }

  async removeWaitlist(entry) {
    const i = this.waitlist.indexOf(entry);
    if (i >= 0) this.waitlist.splice(i, 1);
    await this.persist();
  }

  async addLead(entry) {
    this.leads.push(entry);
    await this.appendRow(sheetRow('lead', {}, entry));
    await this.persist();
    return entry;
  }
}

export class MemoryStore extends BaseStore {}

/**
 * File-backed sheet: bookings.json (source of truth for availability)
 * + bookings.csv (the human-readable sheet, appended on every event).
 */
export class FileSheetStore extends BaseStore {
  constructor({ dataPath = 'data/bookings.json', sheetPath = 'data/bookings.csv' } = {}) {
    super();
    this.dataPath = dataPath;
    this.sheetPath = sheetPath;
    this.sheetReady = false;
  }

  async init() {
    try {
      const raw = await readFile(this.dataPath, 'utf8');
      const data = JSON.parse(raw);
      this.bookings = data.bookings || [];
      this.waitlist = data.waitlist || [];
      this.escalations = data.escalations || [];
      this.leads = data.leads || [];
      this.notifications = data.notifications || [];
    } catch { /* first run — start empty */ }
    try {
      await readFile(this.sheetPath, 'utf8');
      this.sheetReady = true;
    } catch { this.sheetReady = false; }
    return this;
  }

  async persist() {
    await mkdir(dirname(this.dataPath), { recursive: true });
    await writeFile(this.dataPath, JSON.stringify({
      bookings: this.bookings, waitlist: this.waitlist,
      escalations: this.escalations, leads: this.leads,
      notifications: this.notifications,
    }, null, 2));
  }

  async appendRow(row) {
    this.rows.push(row);
    await mkdir(dirname(this.sheetPath), { recursive: true });
    if (!this.sheetReady) {
      await appendFile(this.sheetPath, `${SHEET_COLUMNS.join(',')}\n`);
      this.sheetReady = true;
    }
    await appendFile(this.sheetPath, `${toCsvRow(row)}\n`);
  }
}

/**
 * Google Sheets adapter: POSTs each sheet row as JSON to your Apps Script
 * web-app URL (GOOGLE_SHEETS_WEBHOOK_URL). The script appends it to the
 * sheet — full setup guide + script in the README. Bookings are also kept
 * in memory for availability; for multi-instance production, front this
 * with a real database (see README "Production notes").
 */
export class GoogleSheetsStore extends BaseStore {
  constructor({ webhookUrl, fetchImpl = fetch } = {}) {
    super();
    if (!webhookUrl) throw new Error('GoogleSheetsStore needs webhookUrl (GOOGLE_SHEETS_WEBHOOK_URL)');
    this.webhookUrl = webhookUrl;
    this.fetchImpl = fetchImpl;
  }

  async appendRow(row) {
    this.rows.push(row);
    try {
      await this.fetchImpl(this.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ columns: SHEET_COLUMNS, row }),
      });
    } catch (err) {
      // Never lose a booking because the sheet hiccuped — log and continue.
      console.error('[google-sheets row failed]', err.message);
    }
  }
}

/** Build the store selected by env settings. */
export async function createStore(settings = {}) {
  let store;
  if (settings.store === 'memory') store = new MemoryStore();
  else if (settings.store === 'sheets') {
    store = new GoogleSheetsStore({ webhookUrl: settings.googleSheetsWebhookUrl });
  } else {
    store = new FileSheetStore({ dataPath: settings.dataPath, sheetPath: settings.sheetPath });
  }
  return store.init();
}
