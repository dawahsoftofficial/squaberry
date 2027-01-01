import { fieldTable } from './api-guide';
import { taskSchema } from './openapi';

// What someone gets when they open a project's import link (app/api/v1/task-import), and the words that go
// with the link when it's copied for an AI. The field table comes from lib/openapi.ts.

/** The message to paste into an AI thread: enough to start with, even if it can't open the link itself. */
export const importPrompt = (project: string, url: string) => `Please add the work we’ve finished on ${project} to the Squaberry task board, with the hours each task took.

Read the instructions first: curl -s ${url}
Then POST the tasks to that same address as JSON. The link is private to our team, so don’t publish it or save it in the code.`;

export function importGuide(project: string, url: string, sent: { id: string; title: string }[]): string {
  return `# Add tasks to “${project}”

This address belongs to one project on the Squaberry task board. Post finished work to it and each task appears on the board with the hours it took. The team makes the client’s report and bill from them, so they need to be right.

## Send them

\`\`\`bash
curl -X POST ${url} \\
  -H "Content-Type: application/json" \\
  -d '{
  "tasks": [
    {
      "id": "checkout-redesign",
      "title": "Redesigned the checkout page",
      "description": "One page instead of three, with Apple Pay and Google Pay.",
      "hours": 6.5,
      "started_on": "2026-12-28",
      "completed_on": "2026-12-30"
    }
  ]
}'
\`\`\`

There is no key: the address is the secret. Keep it out of git, public pages and logs. Send 1 to 200 tasks at a time. Long lists are easier from a file: \`-d @tasks.json\`.

${fieldTable(taskSchema)}

## How to write them

- One task for each piece of work a client would recognise, not one for each commit or file. Join small fixes that belong together.
- Write for the client: what they got, in plain English. No code names, file names, passwords, keys or private remarks.
- **Hours have to be honest.** Use a record if there is one: a time log, or the times of commits and messages. If you work them out, add \`"hours_estimated": true\` so a person checks them. If you can’t tell, leave \`hours\` out and say so. Never make them up.
- Use the day the work was finished for \`completed_on\`.
- Only send work on ${project}.

## Good to know

- Sending an \`id\` again updates that task, so repeats are safe. A field left out keeps its old value, and \`null\` clears it.
- Nothing can be deleted here. Ask the team to remove a task from the board.
- The answer is \`{ "added": 1, "updated": 0, "problems": [] }\`. A task with a mistake is skipped and listed in \`problems\` with the reason; fix it and send it again.
- When you’ve finished, tell the person you’re working with how many tasks were added, the total hours, and which hours are estimates.

## Already sent

${sent.length ? `${sent.map(task => `- \`${task.id}\`: ${task.title}`).join('\n')}\n\nUse the same \`id\` to change one of these. Don’t add them again under a new one.` : 'Nothing yet.'}
`;
}
