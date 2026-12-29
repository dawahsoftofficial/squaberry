// The drive's naming rule and what it refuses, shared by the pages and the server (no server-only code).

import { MAX_TASK_FILE_BYTES, taskFileExtension } from './task-files';

/** Where something sits in a project: '' (the project itself), t<task id> or f<folder id>. */
export type Place = string;
export const isPlace = (value: unknown): value is Place => typeof value === 'string' && /^([tf][1-9]\d{0,9})?$/.test(value);

export const BIN_DAYS = 30;

// --- Names: project_task_original-name.ext ---------------------------------------------------------

/** Lower case, hyphens between words, cut at a whole word. Letters of any language are kept. */
export function slug(text: string, max: number): string {
  let out = text.normalize('NFC').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  if ([...out].length > max) {
    out = [...out].slice(0, max + 1).join('');
    out = out.includes('-') ? out.slice(0, out.lastIndexOf('-')) : [...out].slice(0, max).join('');
  }
  return out || 'file';
}

export type NameParts = { project: string; place: string; own: string };

/** The parts of a file's name. `copy` is 2 or more for the second and later files that would share one. */
export function nameParts(project: string, place: string, original: string, copy = 1): NameParts {
  const dot = original.lastIndexOf('.');
  const ext = original.slice(dot + 1).toLowerCase();
  const home = slug(project, 24);
  let stem = dot > 0 ? original.slice(0, dot) : original;
  // A file that was downloaded from the drive and added again isn't given its project and task twice.
  // Names made here have two or three parts, because a part never contains an underscore.
  const bits = stem.split('_');
  if (bits.length > 1 && bits[0] === home) stem = bits.length <= 3 ? bits[bits.length - 1] : bits.slice(1).join('_');
  return { project: home, place: place ? slug(place, 40) : '', own: `${slug(stem, 60)}${copy > 1 ? `-${copy}` : ''}.${ext}` };
}

export const joinName = (parts: NameParts) => [parts.project, parts.place, parts.own].filter(Boolean).join('_');

// --- Refusals ------------------------------------------------------------------------------------

const secretFiles = /\.env(?!\.(example|sample|template|dist)$)(\.[\w-]+)*$|\.(pem|key|p12|pfx|ppk|kdbx?|jks|keystore|ovpn)(\.txt)?$|^id_(rsa|dsa|ed25519|ecdsa)(\.|$)|(credentials|service[-_]?account|client[-_]?secret)[^/]*\.json$|^\.(npmrc|pgpass|netrc|htpasswd|git-credentials)$|^wp-config\.php$/i;

export const isSecretFile = (name: string) => secretFiles.test(name.split(/[\\/]/).pop() ?? '');

export const SECRET_REASON = 'This kind of file holds passwords and keys. Everyone on the project, and Claude, could read them here. Keep it on the server or in a password manager.';
export const SECRET_TEXT_REASON = 'Everyone on the project, and Claude, could read it here. Take it out and try again.';

const secretTexts = [
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b[srp]k_(live|test)_\w{8,}|\bwhsec_\w{8,}/, // Stripe
  /\bsk-[\w-]{20,}/, // Anthropic, OpenAI
  /\bAKIA[0-9A-Z]{16}\b|\bDO(O|P|R)?_?v1_[a-f0-9]{20,}|\bdop_v1_\w{20,}|\bAIza[\w-]{30,}/,
  /\bgh[opsur]_\w{20,}|\bgithub_pat_\w{20,}|\bxox[abpr]-[\w-]{10,}/,
  /\b[a-z][a-z0-9+]*:\/\/[^\s:/@]+:[^\s:/@]{4,}@/i, // user:password@ in an address
  // "password: hunter22": a value of six or more characters with a digit or symbol in it, so
  // "password: required" is fine.
  // No word boundary in front: DB_PASSWORD= and dbPassword: count too.
  /(password|passwd|pwd|passcode|secret([ _-]?key)?|api[ _-]?key|access[ _-]?key|(auth|access|_)[ _-]?token)["']?\s*[:=]\s*["']?(?!https?:)(?=\S*(\d|[^\w\s.,;:)'"]\S))\S{6,}/i,
];

/** The line (from 1) of the first thing that looks like a password or key, or 0. */
export function secretLine(text: string): number {
  let first = -1;
  for (const pattern of secretTexts) {
    const at = text.search(pattern);
    if (at >= 0 && (first < 0 || at < first)) first = at;
  }
  return first < 0 ? 0 : text.slice(0, first).split('\n').length;
}

/** Why a file can't be added, from its name and size, or null. The server also looks inside text files and ZIPs. */
export function refusal(name: string, size: number): string | null {
  if (isSecretFile(name)) return SECRET_REASON;
  if (!size) return 'That file is empty.';
  if (!taskFileExtension(name)) {
    const ext = name.includes('.') ? `.${name.split('.').pop()}` : 'that kind of';
    return `The drive takes images, PDFs, Office files, text, CSV, ZIP and video, not ${ext} files.`;
  }
  if (size > MAX_TASK_FILE_BYTES) return 'Files can be up to 20 MB. For bigger ones, put a link in a note.';
  return null;
}

/** Why a note can't be saved, or null. Its length is in bytes, because server actions take 100 kB at most. */
export function noteProblem(note: { title: string; body: string }): string | null {
  if (new TextEncoder().encode(note.body).length > 80_000) return 'This note is too long to save. Split it into two, or add it as a file.';
  return secretLine(note.title) || secretLine(note.body) ? 'Not saved: that looks like a password or key. Everyone on the project, and Claude, could read it here. Take it out and the note saves again.' : null;
}

/** The page that shows a place. */
export const placeHref = (projectId: number, place: Place) => `/admin/drive/${projectId}${place ? `?${place[0] === 't' ? 'task' : 'folder'}=${place.slice(1)}` : ''}`;
