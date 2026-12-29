import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { isSecretFile, refusal, SECRET_TEXT_REASON, secretLine } from './drive-rules';
import { privateKey, putPrivateObject } from './spaces';
import { taskFileExtension, taskFileTypes } from './task-files';

// Checking and storing an uploaded file, for the drive and for task attachments alike. The type comes
// from an allowlist of extensions, never from what the browser claims.

export const cleanFileName = (name: string) => (name || 'pasted-image.png').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200) || 'file';

/** Names of the files inside a ZIP, from its central directory (nothing is unpacked). Null if it can't be read. */
function zipNames(zip: Buffer): string[] | null {
  let end = -1;
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 22 - 65535); at--) if (zip.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  if (end < 0) return null;
  const names: string[] = [];
  let at = zip.readUInt32LE(end + 16);
  while (at + 46 <= end && zip.readUInt32LE(at) === 0x02014b50) {
    const nameLength = zip.readUInt16LE(at + 28);
    names.push(zip.toString('utf8', at + 46, at + 46 + nameLength));
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return names.length === zip.readUInt16LE(end + 10) ? names : null;
}

/** Why this file is refused, or null. Looks inside text files and at the names in a ZIP. */
export function fileProblem(name: string, contents: Buffer): string | null {
  const basic = refusal(name, contents.length);
  if (basic) return basic;
  const ext = taskFileExtension(name);
  if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'rtf') {
    // Windows programs also save text as UTF-16.
    const line = secretLine(contents.toString(contents[0] === 0xff && contents[1] === 0xfe ? 'utf16le' : 'utf8'));
    if (line) return `It looks like there’s a password or key in it, on line ${line}. ${SECRET_TEXT_REASON}`;
  }
  if (ext === 'zip') {
    const names = zipNames(contents);
    if (!names) return 'That ZIP can’t be checked for passwords and keys, so it can’t be added. Try making it again.';
    const secret = names.find(isSecretFile);
    if (secret) return `It has ${secret.split('/').pop()} inside, which holds passwords or keys. Take that out and try again.`;
  }
  return null;
}

/** Stores a checked file privately under `folder`, and returns what to record about it. */
export async function storeFile(folder: string, name: string, contents: Buffer): Promise<{ name: string; key: string; mime: string; size: number }> {
  const ext = taskFileExtension(name)!;
  const key = privateKey(`${folder}/${randomUUID()}.${ext}`);
  await putPrivateObject(key, contents, taskFileTypes[ext]);
  return { name, key, mime: taskFileTypes[ext], size: contents.length };
}

export const fingerprint = (contents: Buffer) => createHash('sha256').update(contents).digest('hex');
