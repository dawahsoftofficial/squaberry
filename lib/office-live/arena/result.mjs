// A finished match, signed by the live service (which has no database) and handed to the site by whoever still has
// the page open: app/api/arena/result checks the signature, so nobody can make up a score.
import { createHmac, timingSafeEqual } from 'node:crypto';

const sign = (payload, secret) => createHmac('sha256', secret).update(`arena-result:${payload}`).digest('base64url');

/** `rows` as [user id, kills, deaths, longest spree, won]. */
export function signResult(result, secret) {
  if (!secret || secret.length < 32) throw new Error('ADMIN_SESSION_SECRET must be set to at least 32 characters.');
  const payload = Buffer.from(JSON.stringify(result)).toString('base64url'); return `${payload}.${sign(payload, secret)}`;
}

/** The result, or null when it was changed or is more than a day old. */
export function readResult(text, secret, now = Date.now()) {
  if (typeof text !== 'string' || text.length > 4000 || !secret || secret.length < 32) return null;
  const [payload, signature, extra] = text.split('.'); if (!payload || !signature || extra !== undefined) return null;
  const given = Buffer.from(signature), expected = Buffer.from(sign(payload, secret)); if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try { const result = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); return now - result.at < 86_400_000 ? result : null; } catch { return null; }
}
