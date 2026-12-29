# Deploying squaberry.co.uk on Ploi

The site is a Next.js app: a Node.js server (kept running by a Ploi daemon) behind nginx, with a
DigitalOcean managed MySQL database. Paths below assume the site user `squaberry-dmitz` and the
repository at `/home/squaberry-dmitz/squaberry.co.uk`.

## 1. Node.js

Next.js 16 needs Node.js 20.9 or newer. Check with `node -v` on the server. If it's older,
install a newer version from Ploi (Server > Manage > NodeJS).

## 2. Environment variables

In Ploi, open Site > Environment and paste the variables from `.env.example` with real values.
Ploi saves them to `.env` in the site folder, which is gitignored and read by Next.js at build
and run time.

- `DB_*`: the DigitalOcean database details.
- `ADMIN_PASSWORD`: the admin panel password. Use a long random value.
- `ADMIN_SESSION_SECRET`: a different random value of at least 32 characters, for example the
  output of `openssl rand -base64 48`.
- `DB_CA_CERT_PATH` (recommended): download the CA certificate from the DigitalOcean database
  page, save it on the server (e.g. `/home/squaberry-dmitz/.squaberry/do-ca.crt`) and put its path
  here, so the database server's identity is verified as well as encrypted.

In DigitalOcean, add the server's IP address to the database's **Trusted sources**, or the app
can't connect.

## 3. Deploy script

Site > Deploy script:

```sh
cd /home/squaberry-dmitz/squaberry.co.uk
git fetch origin
git reset --hard origin/main
npm ci
npm run db:migrate || exit 1
npm run build
```

`npm run db:migrate` is safe to run on every deploy: it only creates missing tables and columns. It runs before the build, so new code never starts without its tables; if it fails, `|| exit 1` stops the deploy and the current version keeps running.

After each deploy, restart the daemon (step 4) so it serves the new build. Use the restart
button on Ploi's Daemons page, or add the restart command Ploi shows for that daemon to the end
of this script.

`npm ci` and `npm run build` replace `node_modules` and `.next` while the site is running, so it stops for
about a minute. `npm run start` (`scripts/start.mjs`) stays alive through that: it waits until the packages
and the build are both in place, then starts the site again, so supervisor never gives up on it.

## 4. Daemon

Server > Daemons > New daemon:

- Command: `npm run start`
- Directory: `/home/squaberry-dmitz/squaberry.co.uk`
- User: `squaberry-dmitz`
- Processes: 1

`npm run start` listens on 127.0.0.1:3090 (override with a `PORT` environment variable).

### The Squaberry Office's live service

`/admin/office` needs a second daemon, which passes positions, knocks, chat and games between browsers:

- Command: `env OFFICE_PORT=4092 node --env-file-if-exists=.env scripts/office-live.mjs`
- Directory, user and processes: as above (exactly 1 process: everyone has to be on the same one)

The server is shared: Ploi gives each site the next port from 3090 up, so 4092 keeps clear of them. To use
another port, change `OFFICE_PORT` and nginx together. The service reads
`ADMIN_SESSION_SECRET` from the same `.env`, never touches the database and saves nothing. Restart it after
a deploy that changes `scripts/office-live.mjs` or `lib/office-live/`; browsers reconnect by themselves.
Check it with `curl http://127.0.0.1:4092/health`. If it's down, the office still opens, but people can't
see each other.

## 5. nginx

The live settings are in Ploi, under Site > Manage > NGINX configuration. Don't paste
`deploy/nginx-ploi.conf` over them: Ploi keeps its own version there (its plain-HTTP `listen` lines are
switched off because SSL is on), and replacing it could take the site down. The file here is only an
example for setting the site up on a new server. To change something, edit that one line in Ploi, use its
test option, then reload nginx.

Every request is proxied to the daemon on port 3090, except `/admin/office/live`, which goes to the office's
live service on port 4092: add the `location = /admin/office/live` block from `deploy/nginx-ploi.conf` once. On the live server it is its own file, `office-live.conf`, in the "Server" group under Manage → NGINX configuration.
Task attachments, drive files (up to 20 MB) and
voice notes need nginx to accept large requests on `/admin/tasks/upload`, `/admin/tasks/transcribe`,
`/admin/drive/upload` and `/speak/<token>/add`. On 29 December 2026 the live server passed 60 MB to
`/admin/drive/upload` and 5 MB to `/admin/tasks/upload`, so nothing needed changing. If uploads start
failing with a 413 error, look at `client_max_body_size` there.

Task attachments and drive files are stored privately in the same Spaces bucket as the media, so
production's `.env` also needs `SPACES_ENDPOINT`, `SPACES_REGION`, `SPACES_BUCKET`, `SPACES_PREFIX`,
`SPACES_KEY` and `SPACES_SECRET`.

## 6. Check

- Visit the site and a service page.
- Send a test enquiry, then sign in at `/admin` and confirm it's there. Delete it afterwards.
