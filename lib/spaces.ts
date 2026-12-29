import 'server-only';
import { createHash, createHmac } from 'node:crypto';

// DigitalOcean Spaces (the S3 API) for private files: task attachments and the drive's files. Objects are uploaded without a
// public ACL, so they are private; the admin hands out short-lived signed links to open them.
// Uses the same SPACES_* settings as scripts/upload-media.mjs.

function config() {
  const get = (name: string) => process.env[name]?.trim() ?? '';
  const endpoint = get('SPACES_ENDPOINT');
  const settings = {
    region: get('SPACES_REGION'),
    bucket: get('SPACES_BUCKET'),
    prefix: get('SPACES_PREFIX').replace(/^\/+|\/+$/g, ''),
    accessKey: get('SPACES_KEY'),
    secretKey: get('SPACES_SECRET'),
    host: '',
  };
  if (!endpoint || !settings.region || !settings.bucket || !settings.accessKey || !settings.secretKey) return null;
  settings.host = `${settings.bucket}.${new URL(endpoint).host}`;
  return settings;
}

export const spacesConfigured = () => config() !== null;

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const hmac = (key: Buffer | string, data: string) => createHmac('sha256', key).update(data).digest();
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encodeKey = (key: string) => key.split('/').map(encode).join('/');

function signingKey(secret: string, day: string, region: string) {
  return hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), 's3'), 'aws4_request');
}

/** Full object key for a private file: <prefix>/private/<path>. */
export function privateKey(path: string): string {
  const settings = config();
  const prefix = settings?.prefix ? `${settings.prefix}/` : '';
  return `${prefix}private/${path}`;
}

async function send(method: 'PUT' | 'DELETE', key: string, body: Buffer, headers: Record<string, string>): Promise<void> {
  const settings = config();
  if (!settings) throw new Error('Spaces is not configured (SPACES_* in the env file).');
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const all: Record<string, string> = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), host: settings.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(all).sort();
  const canonical = [method, `/${encodeKey(key)}`, '', ...names.map(name => `${name}:${all[name].trim()}`), '', names.join(';'), payloadHash].join('\n');
  const scope = `${day}/${settings.region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signature = createHmac('sha256', signingKey(settings.secretKey, day, settings.region)).update(toSign).digest('hex');
  const { host: _host, ...sendHeaders } = all;
  sendHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${settings.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
  const response = await fetch(`https://${settings.host}/${encodeKey(key)}`, { method, headers: sendHeaders, body: method === 'PUT' ? new Uint8Array(body) : undefined });
  if (!response.ok && !(method === 'DELETE' && response.status === 404)) {
    throw new Error(`Spaces ${method} failed: ${response.status} ${(await response.text()).slice(0, 200)}`);
  }
}

/** Uploads a private object. */
export async function putPrivateObject(key: string, body: Buffer, contentType: string): Promise<void> {
  await send('PUT', key, body, { 'content-type': contentType, 'cache-control': 'private, max-age=0' });
}

export async function deletePrivateObject(key: string): Promise<void> {
  await send('DELETE', key, Buffer.alloc(0), {});
}

/** Reads a private object back (Claude's connection to the drive shows it text and images). */
export async function getPrivateObject(key: string): Promise<Buffer> {
  const response = await fetch(signedObjectUrl(key, { seconds: 60, fileName: 'file', contentType: 'application/octet-stream', inline: false }));
  if (!response.ok) throw new Error(`Spaces GET failed: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** A signed GET link that works for `seconds` (inline for images and PDFs, a download otherwise). */
export function signedObjectUrl(key: string, options: { seconds?: number; fileName: string; contentType: string; inline: boolean }): string {
  const settings = config();
  if (!settings) throw new Error('Spaces is not configured (SPACES_* in the env file).');
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${settings.region}/s3/aws4_request`;
  const asciiName = options.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  const disposition = `${options.inline ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encode(options.fileName)}`;
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${settings.accessKey}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(options.seconds ?? 300),
    'X-Amz-SignedHeaders': 'host',
    'response-content-disposition': disposition,
    'response-content-type': options.contentType,
  };
  const canonicalQuery = Object.keys(query).sort().map(name => `${encode(name)}=${encode(query[name])}`).join('&');
  const canonical = ['GET', `/${encodeKey(key)}`, canonicalQuery, `host:${settings.host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signature = createHmac('sha256', signingKey(settings.secretKey, day, settings.region)).update(toSign).digest('hex');
  return `https://${settings.host}/${encodeKey(key)}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
