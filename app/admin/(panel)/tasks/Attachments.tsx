'use client';

import { useRef, useState } from 'react';
import { deleteAttachmentAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import { fileProblem, namedFile, timeAgo, uploadTaskFile } from './task-ui';
import { formatBytes, isImageType, taskFileAccept } from '@/lib/task-files';
import type { TaskAttachment } from '@/lib/tasks';

// A task's files: thumbnails for images, a tile for anything else, and a drop zone. Files can also be
// dropped anywhere on the task dialog or pasted (Ctrl+V); the dialog hands them to `upload` here.

type Upload = { key: string; name: string; progress: number; error?: string };

export function useUploads(taskId: number, onAdded: (attachment: TaskAttachment) => void) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  async function upload(files: File[]) {
    for (const raw of files) {
      const file = namedFile(raw);
      const key = `${file.name}-${Math.random()}`;
      const problem = fileProblem(file);
      setUploads(current => [...current, { key, name: file.name, progress: 0, error: problem ?? undefined }]);
      if (problem) continue;
      try {
        const attachment = await uploadTaskFile(taskId, file, progress => setUploads(current => current.map(item => (item.key === key ? { ...item, progress } : item))));
        onAdded(attachment);
        setUploads(current => current.filter(item => item.key !== key));
      } catch (error) {
        setUploads(current => current.map(item => (item.key === key ? { ...item, error: error instanceof Error ? error.message : 'The upload failed.' } : item)));
      }
    }
  }
  const dismiss = (key: string) => setUploads(current => current.filter(item => item.key !== key));
  return { uploads, upload, dismiss };
}

export function UploadList({ uploads, dismiss }: { uploads: Upload[]; dismiss: (key: string) => void }) {
  if (!uploads.length) return null;
  return (
    <ul className="tk-uploads" aria-live="polite">
      {uploads.map(item => (
        <li key={item.key} className={item.error ? 'is-error' : undefined}>
          <span className="tk-upload-name">{item.name}</span>
          {item.error ? (
            <>
              <span className="tk-upload-error">{item.error}</span>
              <button type="button" className="tk-icon-button" aria-label={`Dismiss ${item.name}`} onClick={() => dismiss(item.key)}><AdminIcon name="close" /></button>
            </>
          ) : (
            <span className="tk-progress" role="progressbar" aria-label={`Uploading ${item.name}`} aria-valuenow={Math.round(item.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${Math.max(4, item.progress * 100)}%` }} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DropZone({ onFiles, label = 'Drop files here, paste an image, or' }: { onFiles: (files: File[]) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`tk-dropzone${over ? ' is-over' : ''}`}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={event => { if (!event.dataTransfer.files.length) return; event.preventDefault(); event.stopPropagation(); setOver(false); onFiles([...event.dataTransfer.files]); }}
    >
      <AdminIcon name="upload" />
      <span>{label} <button type="button" className="tk-link-button" onClick={() => input.current?.click()}>browse</button></span>
      <small>Images, PDFs, Office files, CSV, ZIP · up to 20 MB each</small>
      <input ref={input} type="file" multiple accept={taskFileAccept} hidden onChange={event => { onFiles([...(event.target.files ?? [])]); event.target.value = ''; }} />
    </div>
  );
}

export default function Attachments({ attachments, onDeleted }: { attachments: TaskAttachment[]; onDeleted: (id: number) => void }) {
  const [confirming, setConfirming] = useState<number | null>(null);
  if (!attachments.length) return null;
  return (
    <ul className="tk-files">
      {attachments.map(file => {
        const image = isImageType(file.mime);
        const ext = file.name.split('.').pop()?.toUpperCase().slice(0, 4) ?? 'FILE';
        return (
          <li key={file.id}>
            <a className="tk-file-preview" href={`/admin/tasks/files/${file.id}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${file.name}`}>
              {image ? <img src={`/admin/tasks/files/${file.id}`} alt="" loading="lazy" /> : <span className="tk-file-ext"><AdminIcon name="file" />{ext}</span>}
            </a>
            <div className="tk-file-info">
              <a href={`/admin/tasks/files/${file.id}`} target="_blank" rel="noopener noreferrer" className="tk-file-name" title={file.name}>{file.name}</a>
              <small>{formatBytes(file.size)} · {file.uploaded_by} · {timeAgo(file.created_at)}</small>
            </div>
            <div className="tk-file-actions">
              <a className="tk-icon-button" href={`/admin/tasks/files/${file.id}?download=1`} aria-label={`Download ${file.name}`}><AdminIcon name="download" /></a>
              <button
                type="button"
                className={`tk-icon-button${confirming === file.id ? ' is-confirm' : ''}`}
                aria-label={confirming === file.id ? `Click again to delete ${file.name}` : `Delete ${file.name}`}
                title={confirming === file.id ? 'Click again to delete' : 'Delete'}
                onBlur={() => setConfirming(null)}
                onClick={() => {
                  if (confirming !== file.id) { setConfirming(file.id); return; }
                  onDeleted(file.id);
                  void deleteAttachmentAction(file.id);
                }}
              ><AdminIcon name="trash" /></button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
