# Squaberry Drive: design

Status: **approved and built** (29 December 2026); how the code works is in `CLAUDE.md`. The mock-up is `drive-mockup.html`: one self-contained page with made-up data; nothing is uploaded or saved.

**Aim:** each project's notes, folders and files in one place in the admin, filed and named without anyone doing it by hand, and readable by Claude when it works on that project.

## How it worked before

Task attachments are private objects in the Spaces bucket (`<prefix>/private/tasks/<task id>/<uuid>.<ext>`), listed in `task_attachments` with their original name, and opened through `/admin/tasks/files/<id>`, which checks access and redirects to a five-minute signed link. Deleting an attachment, task or project deletes the objects at once.

## Decisions (recommended)

**Folders are a view, not a place in storage.** The database says which project, task or folder a file belongs to. Objects keep random names, so renaming or moving never copies anything, and a leaked name reveals nothing. New files go to `<prefix>/private/drive/<project id>/<uuid>.<ext>`.

    Project                      one per task project, made by itself
      notes and files            for the whole project
      Task                       appears with its first file or note
      Own folder                 made by hand (Brand, Contracts); can be locked

A child task's files sit in its card's folder and carry the child's own title. "No project" tasks have their own folder.

**Naming rule:** `project_task_original-name.ext`

- `IMG_2031.jpg` on "New menu page" for Hilltop Bakery is `hilltop-bakery_new-menu-page_img-2031.jpg`.
- Lower case, hyphens inside a part, underscores between parts. Project up to 24 characters, task 40, original 60, cut at a whole word. Letters of any language are kept.
- No task: `project_original-name.ext`. In an own folder, the folder takes the task's place.
- Same name twice in a project: the second gets `-2`. The same file twice (matched by its contents): not added again, and it says where the first one is.
- The name is worked out from the current project and task titles, so renaming or moving either renames the files. The original name is kept and searchable. Copies already downloaded keep their old name.
- A drive file downloaded and added again doesn't get its prefix twice.
- A file dropped on the project is matched against its open tasks' titles, and the drive offers the likely one; it never moves it unasked.

**Today's attachments show in the drive as they are.** The drive reads `task_attachments` beside its own table. No copy, no move, one set of files. The task popup and the drive show the same list.

**Notes** are Markdown in the database (`drive_notes`), edited in a simple editor (heading, bold, list, tick list), saved as you type, belonging to a project, task or folder. The last 20 versions are kept; if two people edit at once, the second is told rather than overwriting. Each project starts with a "Start here" note, which Claude is given first.

**How Claude reads a folder**

| | For | Against |
|---|---|---|
| **Read-only connection (MCP server). Recommended** | Always up to date; sees the whole project; one key each, switched off at once; nothing left on laptops | Needs building; connected once per person |
| Synced local folder | Works with no connection | Client files copied to every laptop; goes stale; deleting doesn't reach the copies; could be committed to a public repository |
| Only a passed task's files | Smallest | Misses the project's notes and rules; nothing outside a passed task |

- `POST /api/drive/mcp` on the admin site (HTTP, the transport Claude Code recommends; SSE is deprecated). Tools: list projects, open project (file list and "Start here"), read note, read file, search. There are no tools that write.
- Each person has their own key (stored only as a hash). It follows their login: switched off with it, limited to what their role opens. Connected for all their projects, outside any repository:
  `claude mcp add --transport http --scope user squaberry-drive https://squaberry.co.uk/api/drive/mcp --header "Authorization: Bearer <key>"`
- Text and notes come back as text, in pages (Claude Code cuts tool output at 25,000 tokens by default); images as images; PDFs and Office files as a five-minute link.
- File contents are marked as information, not instructions. That lowers the risk of a planted instruction but can't remove it, so Claude Code's own permission prompts should stay on for files from outside.
- Files can be hidden from Claude one by one; locked folders always are. What Claude opens is logged (who, what, when).
- Later, a passed task would hand Claude the project and task, and Claude would open that folder through this connection. The button is a separate piece of work.

**Who can do what:** a new `drive` section in `lib/team-roles.ts`.

| Role | Project folders | Locked folders | Empty the bin, Claude keys |
|---|---|---|---|
| Site admin, Administrator | yes | yes | everyone's |
| HR and Finance | yes | yes | own key |
| Developer | yes | no | own key |
| Presentations only | no | no | no |

This matches today: anyone who can open Tasks already sees every project's attachments. Clients with shared links never see the drive; `lib/task-share.ts` stays unchanged and sends no files or notes.

**Refused, with the reason shown:** env files, private keys (`.pem`, `.key`, `.pfx`, `id_rsa`…), password databases and credential files, on the server as well as the page. Text files and notes are also checked for things that look like keys or passwords, and ZIPs for such files inside. This catches the usual cases, not every secret.

**Types and size:** the same list as task attachments (no SVG), 20 MB each. Bigger files can come later: uploads pass through our server, and DigitalOcean limits signed-link uploads to about 8 MB.

**Deleting:** to a bin for 30 days, with Put back, then gone from storage. Deleting a task or project sends its files there too (today they go at once, so this changes the task code). Nothing is deleted without saying how many files go with it.

**Cost:** nothing extra for a long time. Spaces is $5 a month including 250 GiB, shared with the website's images; past that, $0.02 per GiB a month. A thousand 2 MB files is about 2 GB.

## How it was built

A file on a task stays an ordinary task attachment; only files that belong to no task have their own table. Still to do when it goes live: run `npm run db:migrate` before the new code starts, and paste the new `deploy/nginx-ploi.conf` into Ploi.

1. Tables (`drive_files`, `drive_folders`, `drive_notes` and versions, `drive_bin`, `drive_keys`) in `db/schema.sql` and `scripts/migrate.mjs`; naming, refusals and access in `lib/`.
2. The drive pages and notes; attachments listed in it; the bin.
3. The task popup's list.
4. The Claude connection and keys.
5. nginx: the 25 MB limit for the drive's upload route. Privacy policy: a paragraph under shared project pages.

## Sources checked, 29 December 2026

[Claude Code: MCP](https://code.claude.com/docs/en/mcp) · [Claude Code: permissions](https://code.claude.com/docs/en/permissions) · [Spaces pricing](https://docs.digitalocean.com/products/spaces/details/pricing/) · [Spaces limits](https://docs.digitalocean.com/products/spaces/details/limits/)
