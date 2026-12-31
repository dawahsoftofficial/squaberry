import PostalMime, { addressParser, type Attachment } from 'postal-mime';

// Reading a forwarded email: who really sent it, what it says and what's attached. Nothing here touches
// the database or the network. The email is outside text, so nothing in it is trusted: the checks on the
// sender read only what Zoho, the receiving server, wrote on top of the message.

type Header = { name: string; value: string };

/** The headers in order, each on one line. Takes the raw header block (or a whole message). */
export function readHeaders(raw: Buffer): Header[] {
  const text = raw.subarray(0, 512 * 1024).toString('latin1');
  const end = text.search(/\r?\n\r?\n/);
  const headers: Header[] = [];
  for (const line of (end < 0 ? text : text.slice(0, end)).split(/\r?\n/)) {
    if (/^[ \t]/.test(line)) { if (headers.length) headers[headers.length - 1].value += ` ${line.trim()}`; continue; }
    const colon = line.indexOf(':');
    if (colon > 0) headers.push({ name: line.slice(0, colon).trim().toLowerCase(), value: line.slice(colon + 1).trim() });
  }
  return headers;
}

export const header = (headers: Header[], name: string) => headers.find(item => item.name === name)?.value ?? '';

const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase();
const addressPattern = /[^\s<>"'(),;:[\]]+@[^\s<>"'(),;:[\]]+/g;

/** The one address in From. Null when there are several, or anything that two programs could read differently. */
export function fromAddress(headers: Header[]): string | null {
  const from = headers.filter(item => item.name === 'from');
  if (from.length !== 1) return null;
  const parsed = addressParser(from[0].value);
  const address = parsed.length === 1 && 'address' in parsed[0] ? parsed[0].address?.toLowerCase() : null;
  const seen = new Set((from[0].value.match(addressPattern) ?? []).map(item => item.toLowerCase()));
  return address && seen.size === 1 && seen.has(address) ? address : null;
}

/** Is the message to this address (or delivered to it)? The mailbox can have other mail in it. */
export function isTo(headers: Header[], address: string): boolean {
  return headers.some(item => ['to', 'cc', 'delivered-to', 'x-original-to'].includes(item.name) && (item.value.match(addressPattern) ?? []).some(found => found.toLowerCase() === address));
}

/**
 * Why the sender can't be believed, or null when Zoho confirmed that the mail comes from that address's domain.
 *
 * Servers add their headers on top, so only what's above the first Received line, the one where Zoho took the
 * mail in, is Zoho's own. A sender can write the same headers, but they end up below it. Zoho gives its verdict
 * in Authentication-Results, or on some mail only in ARC-Authentication-Results.
 */
export function senderProblem(headers: Header[], from: string): string | null {
  const taken = headers.findIndex(item => item.name === 'received');
  if (taken < 0 || !/\bby\s+mx\.zoho(mail)?\.[a-z.]+/i.test(headers[taken].value)) return 'It didn’t come in through Zoho’s mail server.';
  const above = headers.slice(0, taken);
  const verdict = above.find(item => item.name === 'authentication-results') ?? above.find(item => item.name === 'arc-authentication-results');
  if (!verdict) return 'Zoho put no sender check on it.';
  const unsure = 'Zoho’s sender check couldn’t be read.';
  // The envelope address in it is the sender's choice, and quotes would let it pass for part of the verdict.
  if (verdict.value.includes('"')) return unsure;
  const value = verdict.value.replace(/^i=\d+;\s*/, '').replace(/\barc=\w+\s*\([^()]*\)/gi, '');
  if (!/^mx\.zoho(mail)?\.(com|eu|in|jp|ca|sa|uk|ae|com\.au|com\.cn)\s*;/i.test(value)) return unsure;
  if ((value.match(/dmarc\s*=/gi) ?? []).length > 1) return unsure;
  const parts = value.replace(/\([^()]*\)/g, ' ').split(';').map(part => part.trim());

  const domain = domainOf(from);
  const dmarc = parts.find(part => /^dmarc\s*=/i.test(part))?.match(/^dmarc\s*=\s*(\w+)(?:\s+header\.from=<?([^\s<>]+)>?)?/i);
  if (dmarc && dmarc[1].toLowerCase() === 'pass') {
    const checked = (dmarc[2] ?? '').toLowerCase();
    return checked === domain || checked === from ? null : 'Zoho checked a different sender from the one it shows.';
  }
  if (dmarc && dmarc[1].toLowerCase() !== 'none') return 'It failed Zoho’s sender check, so it may be forged.';
  // The sender's domain has no DMARC policy: a signature by that same domain is as good.
  const signed = parts.some(part => {
    const dkim = part.match(/^dkim\s*=\s*pass\b.*?\bheader\.[id]=(\S+)/i);
    return dkim ? domainOf(dkim[1]) === domain : false;
  });
  return signed ? null : 'Zoho couldn’t confirm who sent it.';
}

/** An automatic reply, a mailing list or our own note: never answered or added, so mail can't go round in circles. */
export function isAutomatic(headers: Header[]): boolean {
  const auto = header(headers, 'auto-submitted').toLowerCase();
  return (auto !== '' && !auto.startsWith('no'))
    || /^(bulk|list|junk|auto_reply)/i.test(header(headers, 'precedence'))
    || headers.some(item => ['x-autoreply', 'x-autorespond', 'list-id', 'x-squaberry-tasks'].includes(item.name));
}

// --- What it says ----------------------------------------------------------------------------------

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', bull: '•', pound: '£', euro: '€', copy: '©', zwnj: '', shy: '' };
const decode = (text: string) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,8}));/gi, (whole, dec, hex, name) => {
  if (name) return named[name.toLowerCase()] ?? whole;
  const code = dec ? Number(dec) : parseInt(hex, 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
const breaks = new Set(['br', 'p', 'div', 'tr', 'table', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'hr', 'pre', 'section', 'article']);

/** HTML as plain text, in one pass from start to end (so no email can make it slow). Links keep their address. */
export function htmlToText(html: string): string {
  const low = html.toLowerCase();
  const out: string[] = [];
  let link = '';
  let linkText = '';
  const say = (text: string) => { out.push(text); if (link) linkText += text; };
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) { say(decode(html.slice(at)).replace(/\s+/g, ' ')); break; }
    if (open > at) say(decode(html.slice(at, open)).replace(/\s+/g, ' '));
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const close = html.indexOf('>', open);
    if (close < 0) break;
    const tag = html.slice(open + 1, Math.min(close, open + 3000));
    const name = tag.match(/^\/?([a-z\d]+)/i)?.[1].toLowerCase() ?? '';
    at = close + 1;
    if (['style', 'script', 'head', 'title'].includes(name) && tag[0] !== '/') {
      const end = low.indexOf(`</${name}`, at);
      if (end < 0) break;
      at = end;
    } else if (name === 'a') {
      if (/^https?:/i.test(link) && !linkText.includes(link.replace(/^https?:\/\//i, '').replace(/\/$/, ''))) out.push(` (${link})`);
      link = tag[0] === '/' ? '' : decode(tag.match(/\shref\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? '').slice(0, 500);
      linkText = '';
    } else if (breaks.has(name)) {
      out.push(name === 'li' && tag[0] !== '/' ? '\n- ' : '\n');
    } else if (name === 'td' || name === 'th') out.push(' ');
  }
  return tidy(out.join(''));
}

const tidy = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[\u200b\u200c\u200d\u2060\ufeff\u00ad]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export type EmailFile = { name: string; contents: Buffer };
export type ReadEmail = {
  subject: string;
  /** What the person wrote above the forwarded message, when the two can be told apart. */
  note: string;
  /** The forwarded message, or the whole email. */
  body: string;
  /** Who the forwarded message was from, and its subject, as written in it. */
  originalFrom: string;
  files: EmailFile[];
  /** Small pictures in the text left out as logos and icons. */
  smallPictures: number;
};

const forwardLine = /^[>*\s]*(?:-{3,} ?(?:forwarded|original) message ?-{3,}|={3,} ?forwarded message ?={3,}|begin forwarded message:?|_{20,})[*\s]*$/i;
const fromLine = /^[>*\s]*from:[*\s]*(\S.*)$/i;

/** Splits an email into the forwarder's own words and the forwarded message. */
export function splitForward(text: string): { note: string; forwarded: string; from: string } {
  const lines = text.split('\n');
  let at = lines.findIndex(line => forwardLine.test(line));
  // Outlook only leaves the old message's headers.
  const headed = lines.findIndex((line, index) => fromLine.test(line) && lines.slice(index + 1, index + 5).some(next => /^[>*\s]*(sent|date|to|subject):/i.test(next)));
  if (at < 0 || (headed >= 0 && headed < at)) at = headed;
  if (at < 0) return { note: '', forwarded: text, from: '' };
  const from = lines.slice(at, at + 8).map(line => line.match(fromLine)?.[1]).find(Boolean) ?? '';
  return { note: lines.slice(0, at).join('\n').trim(), forwarded: lines.slice(at).join('\n').trim(), from: from.replace(/[*\s]+$/, '').slice(0, 160) };
}

// Logos and social icons in signatures are small; a screenshot pasted into an email isn't.
const SMALL_PICTURE = 40 * 1024;
const extensions: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv' };
const bytes = (content: Attachment['content']) => (typeof content === 'string' ? Buffer.from(content) : content instanceof ArrayBuffer ? Buffer.from(content) : Buffer.from(content.buffer, content.byteOffset, content.byteLength));

export async function readEmail(raw: Buffer, depth = 0): Promise<ReadEmail> {
  const mail = await PostalMime.parse(raw, { maxNestingDepth: 50, maxPartCount: 500 });
  const plain = tidy(mail.text ?? '');
  const html = mail.html && (!plain || (plain.length < 200 && mail.html.length > 1000)) ? htmlToText(mail.html) : '';
  const text = html.length > plain.length ? html : plain;
  const files: EmailFile[] = [];
  const inside: string[] = [];
  let smallPictures = 0;
  for (const [index, part] of mail.attachments.entries()) {
    const contents = bytes(part.content);
    if (part.mimeType === 'message/rfc822' && depth < 2) {
      // Forwarded as an attachment: the email that matters is in here.
      const inner = await readEmail(contents, depth + 1);
      inside.push(`---------- Forwarded message ----------\nFrom: ${inner.originalFrom}\nSubject: ${inner.subject}\n\n${inner.body}`);
      files.push(...inner.files);
      smallPictures += inner.smallPictures;
      continue;
    }
    const isPicture = part.mimeType.startsWith('image/');
    if (isPicture && (part.related || part.disposition === 'inline') && contents.length < SMALL_PICTURE) { smallPictures += 1; continue; }
    files.push({ name: part.filename || `${isPicture ? 'picture' : 'file'}-${index + 1}${extensions[part.mimeType] ? `.${extensions[part.mimeType]}` : ''}`, contents });
  }
  const subject = (mail.subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (depth > 0) return { subject, note: '', body: text, originalFrom: mail.from && 'address' in mail.from ? `${mail.from.name ?? ''} <${mail.from.address ?? ''}>`.trim().slice(0, 160) : '', files, smallPictures };
  const { note, forwarded, from } = splitForward([text, ...inside].filter(Boolean).join('\n\n'));
  return { subject, note, body: forwarded, originalFrom: from, files, smallPictures };
}
