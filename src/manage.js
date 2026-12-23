/**
 * Signed reschedule/cancel links ("manage your booking").
 *
 * The confirmation email carries a link like
 *   https://your-server/booking/manage?token=…
 * The token is an HMAC of the booking reference, signed with
 * BOOKING_SECRET (env, server-side only). Without a secret, no link is
 * issued and tokens never verify — the chat reschedule/cancel flow
 * (with identity verification) remains available either way.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

function sign(reference, secret) {
  return createHmac('sha256', secret).update(String(reference)).digest('base64url');
}

/** Token for a booking reference, or null when no secret is configured. */
export function makeManageToken(reference, secret = process.env.BOOKING_SECRET) {
  if (!secret || !reference) return null;
  return `${reference}.${sign(reference, secret)}`;
}

/** Verify a token; returns the reference or null. */
export function verifyManageToken(token, secret = process.env.BOOKING_SECRET) {
  if (!secret || !token) return null;
  const [reference, sig] = String(token).split('.');
  if (!reference || !sig) return null;
  const expected = sign(reference, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return reference;
}

/** Full manage URL from config.manageBaseUrl, or '' when not configured. */
export function manageUrl(config, reference, secret = process.env.BOOKING_SECRET) {
  const token = makeManageToken(reference, secret);
  if (!token || !config.manageBaseUrl) return '';
  const base = String(config.manageBaseUrl).replace(/\/$/, '');
  return `${base}/booking/manage?token=${encodeURIComponent(token)}`;
}
