// `npm run start`: wait for a finished production build, then run `next start` on 127.0.0.1:${PORT:-3090}.
//
// On Ploi a deploy runs `next build` in place, which removes .next while the site is running. The old
// server then crashes, supervisor restarts it straight away, `next start` exits with "Could not find a
// production build", and after a few quick failures supervisor gives up, so the site stays down (502)
// until someone restarts it. Waiting here instead keeps the process alive until the new build is in
// place and has stopped changing, then the site comes back by itself.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = '.next';
const required = ['BUILD_ID', 'required-server-files.json', 'prerender-manifest.json', 'routes-manifest.json'];
const quietMs = 10_000; // the build must have stopped writing for this long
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

function buildReady() {
  try {
    if (!required.every(file => existsSync(join(dist, file)))) return false;
    return Date.now() - newestChange() >= quietMs;
  } catch {
    return false;
  }
}

const started = Date.now();
let waiting = false;
while (!buildReady()) {
  if (Date.now() - started > giveUpMs) {
    console.error(`No finished build in ${dist} after ${giveUpMs / 60_000} minutes. Run "npm run build".`);
    process.exit(1);
  }
  if (!waiting) {
    console.log(`Waiting for a finished build in ${dist}…`);
    waiting = true;
  }
  await sleep(2000);
}

const next = join('node_modules', 'next', 'dist', 'bin', 'next');
const child = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', process.env.PORT || '3090'], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
