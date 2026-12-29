// Short-lived passes for the live service. The site checks the sign-in and signs who the person is; the
// live service only checks the signature, so it needs no database. The page fetches a new one every
// minute, so switching a login off (or changing its role) ends its connection within three minutes.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const TICKET_SECONDS = 180;

function sign(payload, secret) {
  if (!secret || secret.length < 32) throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  return createHmac('sha256', secret).update(`office-ticket:${payload}`).digest('base64url');
}

export function makeTicket(person, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ ...person, exp: Math.floor(now / 1000) + TICKET_SECONDS })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** Signs what the site tells the live service about the reception desk (lib/reception.ts). */
export function signDesk(body, secret) {
  if (!secret || secret.length < 32) throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  return createHmac('sha256', secret).update(`office-desk:${body}`).digest('base64url');
}
export function deskSigned(body, signature, secret) {
  const given = Buffer.from(String(signature ?? '')), expected = Buffer.from(signDesk(body, secret));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The person a ticket was made for, or null if it was changed or has run out. */
export function readTicket(ticket, secret, now = Date.now()) {
  if (typeof ticket !== 'string' || ticket.length > 1500) return null;
  const [payload, signature, extra] = ticket.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const given = Buffer.from(signature), expected = Buffer.from(sign(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const person = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isInteger(person.id) && person.exp * 1000 > now ? person : null;
  } catch {
    return null;
  }
}
