'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_TASK_FILE_BYTES, taskFileExtension } from '@/lib/task-files';
import type { TaskAttachment } from '@/lib/tasks';

// Small building blocks shared by the task board, card and dialogs.

/** A modal <dialog> that closes on Escape and on any click outside its panel. */
export function Modal({ open, onClose, labelledBy, className, children }: { open: boolean; onClose: () => void; labelledBy: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`tk-modal${className ? ` ${className}` : ''}`}
      aria-labelledby={labelledBy}
      onClose={onClose}
      // The panel fills the dialog, so a press whose target is the dialog itself is on the backdrop.
      // Both the press and the release must be outside, so selecting text and letting go outside doesn't close it.
      onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={event => { if (pressedOutside.current && event.target === event.currentTarget) onClose(); pressedOutside.current = false; }}
    >
      {open && <div className="tk-modal-panel">{children}</div>}
    </dialog>
  );
}

/** Open/close state for a small menu that closes on Escape or a click anywhere else. */
export function useMenu<T extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return { open, setOpen, ref };
}

/** A textarea that grows with its text. */
export function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const resize = () => {
    const box = ref.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + 2}px`;
  };
  useEffect(resize);
  return <textarea {...props} ref={ref} onInput={event => { resize(); props.onInput?.(event); }} />;
}

export const initials = (name: string) => name.replace(/ \(client\)$/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');

function todayIso() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function dueLabel(due: string): { text: string; tone: string } {
  const today = todayIso();
  const tomorrow = new Date(`${today}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (due < today) return { text: 'Overdue', tone: 'is-overdue' };
  if (due === today) return { text: 'Today', tone: 'is-today' };
  if (due === tomorrow.toISOString().slice(0, 10)) return { text: 'Tomorrow', tone: '' };
  return { text: new Date(`${due}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), tone: '' };
}

export function timeAgo(value: string): string {
  const date = new Date(value);
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

/** Checks a file before uploading; returns a reason it can't be attached, or null. */
export function fileProblem(file: File): string | null {
  if (!file.size) return `${file.name} is empty.`;
  if (file.size > MAX_TASK_FILE_BYTES) return `${file.name} is over 20 MB.`;
  if (!taskFileExtension(file.name || 'pasted.png')) return `${file.name} can’t be attached. Images, PDFs, Word, Excel, PowerPoint, text, CSV, ZIP and video files work.`;
  return null;
}

/** Pasted images arrive as "image.png"; give them a clearer, unique name. */
export function namedFile(file: File): File {
  if (file.name && file.name !== 'image.png') return file;
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  return new File([file], `pasted-${stamp}.${file.type.split('/')[1] || 'png'}`, { type: file.type });
}

/** Uploads one file to a task, reporting progress (0–1). */
export function uploadTaskFile(taskId: number, file: File, onProgress: (share: number) => void): Promise<TaskAttachment> {
  return new Promise((resolve, reject) => {
    const body = new FormData();
    body.set('task', String(taskId));
    body.set('file', file);
    const request = new XMLHttpRequest();
    request.open('POST', '/admin/tasks/upload');
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => {
      let reply: { attachment?: TaskAttachment; error?: string } = {};
      try { reply = JSON.parse(request.responseText); } catch { /* not JSON */ }
      if (request.status === 200 && reply.attachment) resolve(reply.attachment);
      else reject(new Error(reply.error || (request.status === 413 ? 'Files can be up to 20 MB.' : 'The upload failed. Try again.')));
    };
    request.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    request.send(body);
  });
}

// Web addresses (http, https or www.) and email addresses in plain text, turned into links. Only
// http(s) and mailto links are made, so text can never produce a javascript: link. Trailing
// punctuation such as a full stop or closing bracket stays outside the link.
const linkPattern = /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gi;

function splitTrailing(raw: string): [string, string] {
  let url = raw;
  let tail = '';
  while (/[.,;:!?)\]}'"]$/.test(url)) {
    // Keep a closing bracket that pairs with one inside the address, e.g. wikipedia links.
    if (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) >= (url.match(/\)/g)?.length ?? 0)) break;
    tail = url.slice(-1) + tail;
    url = url.slice(0, -1);
  }
  return [url, tail];
}

export function Linkify({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(linkPattern)) {
    const start = match.index ?? 0;
    const [label, tail] = splitTrailing(match[0]);
    if (!label) continue;
    if (start > last) parts.push(text.slice(last, start));
    const isEmail = !/^(https?:\/\/|www\.)/i.test(label);
    const href = isEmail ? `mailto:${label}` : /^www\./i.test(label) ? `https://${label}` : label;
    parts.push(
      <a key={start} href={href} className="tk-text-link" target={isEmail ? undefined : '_blank'} rel="noopener noreferrer nofollow" draggable={false}
        onClick={event => event.stopPropagation()}>{label}</a>,
    );
    if (tail) parts.push(tail);
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/**
 * Tracks files being dragged over an element. Enter and leave events are counted (they also fire
 * for every child), and any drop or cancelled drag anywhere resets it, so the highlight can't stick.
 * With `stop`, a drop here isn't passed on to the elements around it.
 */
export function useFileDrag(onFiles: (files: File[]) => void, { stop = false }: { stop?: boolean } = {}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    if (!over) return;
    const reset = () => { depth.current = 0; setOver(false); };
    window.addEventListener('dragend', reset, true);
    window.addEventListener('drop', reset, true);
    return () => {
      window.removeEventListener('dragend', reset, true);
      window.removeEventListener('drop', reset, true);
    };
  }, [over]);
  const hasFiles = (event: React.DragEvent) => event.dataTransfer.types.includes('Files');
  return {
    over,
    props: {
      onDragEnter: (event: React.DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); depth.current += 1; setOver(true); },
      onDragOver: (event: React.DragEvent) => { if (hasFiles(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } },
      onDragLeave: (event: React.DragEvent) => { if (!hasFiles(event)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
      onDropCapture: () => { depth.current = 0; setOver(false); },
      onDrop: (event: React.DragEvent) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        if (stop) event.stopPropagation();
        onFiles([...event.dataTransfer.files]);
      },
    },
  };
}

/** Stops the browser opening a file that's dropped outside a drop area (it would leave the admin). */
export function usePreventFileNavigation() {
  useEffect(() => {
    const block = (event: DragEvent) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);
}
