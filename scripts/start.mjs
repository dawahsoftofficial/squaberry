// `npm run start`: wait for the packages and a finished production build, then run `next start` on
// 127.0.0.1:${PORT:-3090}, and start it again if it crashes.
//
// On Ploi a deploy runs `npm ci` and `next build` in place, which removes node_modules and then .next while
// the site is running. The running server can crash at any point in that. If this process ended too,
// supervisor would restart it straight into the half-finished deploy, and after a few quick failures it
// gives up, so the site stays down (502) until someone restarts it. Staying alive here and waiting until
// both are in place means the site comes back by itself.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = '.next';
const required = ['BUILD_ID', 'required-server-files.json', 'prerender-manifest.json', 'routes-manifest.json'];
const next = join('node_modules', 'next', 'dist', 'bin', 'next');
const installed = join('node_modules', '.package-lock.json'); // npm writes this last, when every package is in place
const quietMs = 10_000; // the build must have stopped writing for this long
const steadyMs = 60_000; // running for this long counts as a good start
const giveUpMs = 15 * 60_000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function newestChange() {
  let newest = 0;
  for (const dir of [dist, join(dist, 'server')]) {
    for (const name of readdirSync(dir)) {
      try { newest = Math.max(newest, statSync(join(dir, name)).mtimeMs); } catch { /* removed mid-scan */ }
    }
  }
  return newest;
}

/** What is still missing, or null when the site can start. */
function missing() {
  if (!existsSync(installed) || !existsSync(next)) return 'the packages (npm ci)';
  try {
    if (required.every(file => existsSync(join(dist, file))) && Date.now() - newestChange() >= quietMs) return null;
  } catch { /* .next was removed mid-check */ }
  return `a finished build in ${dist} (npm run build)`;
}

let child = null;
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopping = true;
    if (child) child.kill(signal); else process.exit(0);
  });
}

function run() {
  return new Promise(resolve => {
    child = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', process.env.PORT || '3090'], { stdio: 'inherit' });
    child.on('error', error => { console.error(error.message); child = null; resolve(1); });
    child.on('exit', (code, signal) => { child = null; resolve(code ?? (signal ? 1 : 0)); });
  });
}

let troubleSince = Date.now(); // when it last stopped working
let waitingFor = null;
while (true) {
  const lacking = missing();
  if (lacking) {
    if (Date.now() - troubleSince > giveUpMs) {
      console.error(`Still waiting for ${lacking} after ${giveUpMs / 60_000} minutes.`);
      process.exit(1);
    }
    if (lacking !== waitingFor) console.log(`Waiting for ${lacking}…`);
    waitingFor = lacking;
    await sleep(2000);
    continue;
  }
  waitingFor = null;
  const started = Date.now();
  const code = await run();
  if (stopping) process.exit(code);
  if (Date.now() - started >= steadyMs) troubleSince = Date.now();
  if (Date.now() - troubleSince > giveUpMs) process.exit(code || 1);
  console.error(`The site stopped (code ${code}). Starting it again when it's ready.`);
  await sleep(3000);
}
