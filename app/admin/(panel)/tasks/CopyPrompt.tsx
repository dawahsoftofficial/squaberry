'use client';

import { useEffect, useState } from 'react';
import { getTaskDetailAction } from '../../tasks-actions';
import AdminIcon from '../AdminIcon';
import { taskPrompt } from '@/lib/task-prompt';
import type { Task } from '@/lib/tasks';

// Copies a prompt for the task (title, details, comments and file names) to paste into an AI.

async function build(task: Task, projectName: string, children?: { title: string; done: boolean }[]): Promise<string> {
  const extras = task.comment_count || task.attachment_count ? await getTaskDetailAction(task.id) : { comments: [], attachments: [] };
  return taskPrompt(task, projectName, { ...extras, children });
}

async function copy(text: Promise<string>) {
  // Handing over the promise keeps the copy tied to the click in Safari while the comments load.
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(value => new Blob([value], { type: 'text/plain' })) })]);
  } else await navigator.clipboard.writeText(await text);
}

export default function CopyPrompt({ task, projectName, childTasks, labelled = false }: { task: Task; projectName: string; childTasks?: { title: string; done: boolean }[]; labelled?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  const label = state === 'copied' ? 'Prompt copied' : state === 'failed' ? 'Couldn’t copy. Try again' : 'Copy AI prompt';
  return (
    <button
      type="button"
      className={labelled ? 'admin-button is-small tk-copy-prompt' : `tk-icon-button tk-copy-prompt${state === 'copied' ? ' is-copied' : ''}`}
      aria-label={labelled ? undefined : `${label}: “${task.title}”`}
      title={labelled ? undefined : label}
      onClick={() => copy(build(task, projectName, childTasks)).then(() => setState('copied'), () => setState('failed'))}
    >
      <AdminIcon name={state === 'copied' ? 'check' : 'copyPrompt'} />
      {labelled && ` ${label}`}
      <span className="visually-hidden" role="status">{state === 'idle' ? '' : label}</span>
    </button>
  );
}
