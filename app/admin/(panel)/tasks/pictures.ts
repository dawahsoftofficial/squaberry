import { namedFile } from './task-ui';

// Pictures dropped, pasted or picked for the AI manager. The originals are kept for the tasks; Claude
// gets smaller copies, so a message stays under the server's 1 MB limit for ordinary requests.

export type Picture = { key: number; file: File; url: string };

const readable = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
export const pictureAccept = readable.join(',');
const TOTAL_BYTES = 800 * 1024;
const LONGEST_SIDE = 1500;

/** Splits files into pictures that can be used and whether anything had to be left out. */
export function sortPictures(files: File[]): { good: File[]; left: number } {
  const good = files.filter(file => readable.includes(file.type) && file.size > 0 && file.size <= 20 * 1024 * 1024).map(namedFile);
  return { good, left: files.length - good.length };
}

async function shrink(file: File, limit: number): Promise<Blob> {
  const image = await createImageBitmap(file);
  let scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  let quality = 0.85;
  try {
    for (let attempt = 0; ; attempt += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff'; // JPEG has no transparency
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (!blob) throw new Error('The picture could not be read.');
      if (blob.size <= limit || attempt === 7) return blob;
      if (quality > 0.6) quality -= 0.15;
      else scale *= 0.75;
    }
  } finally {
    image.close();
  }
}

export const shrinkPictures = (pictures: Picture[]): Promise<Blob[]> => Promise.all(pictures.map(picture => shrink(picture.file, TOTAL_BYTES / pictures.length)));
