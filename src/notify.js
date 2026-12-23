/**
 * Email notifications: confirmation, owner alert, reminders, review
 * request, no-show recovery, waitlist offers.
 *
 * Honest by design: every notification is first stored as a record in
 * the booking store (admin-visible, never silently dropped). It is only
 * actually emailed when a provider is configured via env
 * (RESEND_API_KEY + NOTIFY_FROM). Scheduled records (reminders etc.)
 * are sent by runDueNotifications(), which your scheduler/cron calls —
 * see POST /api/reminders/run in src/server.js. Without provider env
 * that runner is a safe no-op report; nothing is claimed sent.
 */

import { randomUUID } from 'node:crypto';

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Config-driven signature (text + html share the same facts). */
export function signatureLines(config) {
  const sig = config.emailSignature || {};
  return [
    sig.name ? `${sig.name}${sig.title ? ` | ${sig.title}` : ''}, ${config.businessName}` : config.businessName,
    config.tagline || '',
    [
      sig.phone ? `Call/Text: ${sig.phone}` : '',
      config.whatsappNumber ? `WhatsApp: +${String(config.whatsappNumber).replace(/\D/g, '')}` : '',
    ].filter(Boolean).join(' · '),
    [
      config.contactEmail || '',
      config.website || config.bookingUrl || '',
    ].filter(Boolean).join(' · '),
  ].filter(Boolean);
}

/** Branded HTML email: header, body paragraphs, signature footer. */
export function emailHtml(config, subject, body) {
  const primary = config.brand?.primaryColor || '#111111';
  const accent = config.brand?.accentColor || '#d4af37';
  const paras = String(body).split(/\n{2,}/).map((p) =>
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1a1a1a">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const sig = signatureLines(config).map((l) => esc(l)).join('<br>');
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e5e5">
<tr><td style="background:${esc(primary)};padding:20px 28px">
<span style="color:${esc(accent)};font-size:20px;font-weight:bold;letter-spacing:1px">${esc(config.businessName)}</span>
${config.tagline ? `<div style="color:#bbbbbb;font-size:12px;margin-top:4px">${esc(config.tagline)}</div>` : ''}
</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:19px;color:#111111">${esc(subject)}</h1>
${paras}
</td></tr>
<tr><td style="padding:20px 28px;border-top:1px solid #eeeeee;background:#fafafa">
<div style="font-size:13px;color:#555555;line-height:1.7">${sig}</div>
</td></tr>
</table>
<div style="font-size:11px;color:#999999;margin-top:14px">${esc(config.businessName)}${config.location ? ` · ${esc(config.location)}` : ''}</div>
</td></tr></table></body></html>`;
}

/**
 * Send one email via Resend when env is configured.
 * Returns true only when the provider accepted it.
 */
export async function sendEmailNow(config, { to, subject, body }, env = process.env, fetchImpl = fetch) {
  const key = env.RESEND_API_KEY;
  const from = env.NOTIFY_FROM;
  if (!key || !from || !to) return false;
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from, to, subject,
        text: `${body}\n\n—\n${signatureLines(config).join('\n')}`,
        html: emailHtml(config, subject, body),
        ...(config.contactEmail ? { reply_to: config.contactEmail } : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Store a notification record; send immediately unless scheduled/follow-up.
 * kind: confirmation | alert | reminder-24h | reminder-2h | review |
 *       noshow | waitlist-offer | follow-up
 */
export async function queueNotification(store, config, {
  kind, to, subject, body, dueAt = null, reference = '',
}, env = process.env, fetchImpl = fetch) {
  const sent = (!dueAt && kind !== 'follow-up')
    ? await sendEmailNow(config, { to, subject, body }, env, fetchImpl)
    : false;
  const record = {
    id: randomUUID(),
    kind, to: to || '', subject, body, reference,
    dueAt: dueAt ? new Date(dueAt).toISOString() : null,
    status: sent ? 'sent' : 'queued',
    createdAt: new Date().toISOString(),
    sentAt: sent ? new Date().toISOString() : null,
  };
  if (store?.addNotification) await store.addNotification(record);
  return record;
}

/**
 * Scheduled drafts for one booking: reminders (config timings, default
 * 24h + 2h), post-visit review request, no-show recovery. Only future
 * due times are queued. `manageUrl` is the signed reschedule/cancel link.
 */
export function scheduledDrafts(config, booking, { manageUrl = '', label = '' } = {}) {
  const start = new Date(booking.start).getTime();
  const when = label || booking.start;
  const timings = config.reminders?.email?.timingsHours
    || config.reminders?.whatsapp?.timingsHours || [24, 2];
  const drafts = timings.map((h) => ({
    kind: `reminder-${h}h`,
    dueAt: start - h * 3600_000,
    subject: `Reminder: your ${booking.serviceName} at ${config.businessName} — ${when}`,
    body: `Hi ${booking.name || 'there'},\n\nFriendly reminder: your ${booking.serviceName} at ${config.businessName} is ${h >= 24 ? 'tomorrow' : `in about ${h} hours`} (${when}).` +
      (manageUrl ? `\nNeed to move or cancel? ${manageUrl}` : '\nNeed to move it? Just reply to this email.'),
  }));
  if (config.reviewUrl) {
    drafts.push({
      kind: 'review',
      dueAt: start + (config.reviewDelayHours ?? 2) * 3600_000,
      subject: `Thank you — how was your visit to ${config.businessName}?`,
      body: `Hi ${booking.name || 'there'},\n\nThank you for your time today. If the visit was useful, a short Google review helps other people find us: ${config.reviewUrl}\nNo pressure at all if not.`,
    });
  }
  drafts.push({
    kind: 'noshow',
    dueAt: start + (config.noshowDelayHours ?? 3) * 3600_000,
    subject: 'Sorry we missed you — shall we rebook?',
    body: `Hi ${booking.name || 'there'},\n\nSorry we missed each other at ${when}. Life happens — ` +
      (manageUrl ? `pick a new time here and we will be there: ${manageUrl}` : 'reply here with a better time and we will rebook you.'),
  });
  return drafts;
}

/** Queue all future scheduled drafts for a booking. */
export async function queueScheduled(store, config, booking, opts = {}, env = process.env, fetchImpl = fetch) {
  const nowMs = (opts.now ? new Date(opts.now) : new Date()).getTime();
  const queued = [];
  for (const d of scheduledDrafts(config, booking, opts)) {
    if (d.dueAt <= nowMs || !booking.email) continue;
    queued.push(await queueNotification(store, config, {
      ...d, to: booking.email, reference: booking.reference,
    }, env, fetchImpl));
  }
  return queued;
}

/**
 * Send every due queued notification. Safe no-op without provider env.
 * Call hourly from cron/scheduler (POST /api/reminders/run).
 */
export async function runDueNotifications(store, config, env = process.env, fetchImpl = fetch, now = new Date()) {
  const all = store?.listNotifications ? await store.listNotifications() : [];
  const due = all.filter((n) => n.status === 'queued' && n.dueAt
    && new Date(n.dueAt).getTime() <= now.getTime());
  if (!env.RESEND_API_KEY || !env.NOTIFY_FROM) {
    return { ok: true, due: due.length, sent: 0, note: 'No email provider configured (RESEND_API_KEY/NOTIFY_FROM) — records remain queued.' };
  }
  let sent = 0;
  for (const n of due) {
    if (n.to && await sendEmailNow(config, n, env, fetchImpl)) {
      await store.updateNotification(n.id, { status: 'sent', sentAt: now.toISOString() });
      sent += 1;
    }
  }
  return { ok: true, due: due.length, sent };
}
