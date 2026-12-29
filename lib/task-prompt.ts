import type { Task, TaskAttachment, TaskComment } from './tasks';

// The prompt behind "Copy AI prompt": everything on a task, ready to paste into any AI. Put together
// from the card itself, so it's instant and costs nothing.

type Extras = { comments: Pick<TaskComment, 'author' | 'body'>[]; attachments: Pick<TaskAttachment, 'name'>[]; children?: { title: string; done: boolean }[] };

export function taskPrompt(task: Pick<Task, 'title' | 'notes' | 'due_date'>, projectName: string, { comments, attachments, children = [] }: Extras): string {
  const due = task.due_date ? new Date(`${task.due_date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return [
    [`Task: ${task.title}`, `Project: ${projectName}`, due && `Due: ${due}`].filter(Boolean).join('\n'),
    task.notes?.trim() && `Details:\n${task.notes.trim()}`,
    children.length > 0 && `Child tasks:\n${children.map(child => `- [${child.done ? 'done' : 'to do'}] ${child.title}`).join('\n')}`,
    comments.length > 0 && `Comments from the team:\n${comments.map(comment => `- ${comment.author}: ${comment.body.trim()}`).join('\n')}`,
    attachments.length > 0 && `Files on the task (ask me for any you need): ${attachments.map(file => file.name).join(', ')}`,
    'Please do this task. Look at what already exists first and match its style. Change only what the task needs, and ask me if something important is unclear. Finish with a short note on what you did and how you checked it.',
  ].filter(Boolean).join('\n\n');
}
