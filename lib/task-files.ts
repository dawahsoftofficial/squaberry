// Which files can be attached to tasks, shared by the upload route and the board (no server-only code).

export const MAX_TASK_FILE_BYTES = 20 * 1024 * 1024;

/** Allowed extensions and the content type each is stored and served with. SVG is left out on purpose. */
export const taskFileTypes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', rtf: 'application/rtf',
  zip: 'application/zip', mp4: 'video/mp4', mov: 'video/quicktime',
};

export const taskFileAccept = Object.keys(taskFileTypes).map(ext => `.${ext}`).join(',');

export function taskFileExtension(name: string): string | null {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  return ext in taskFileTypes ? ext : null;
}

export const isImageType = (mime: string) => mime.startsWith('image/') && mime !== 'image/heic';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
