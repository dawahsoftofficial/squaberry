// Plays the recorded sounds. `v` is volume 0..1, `pan` -1..1 (left to right). Loud ones also echo off the buildings.
import { file } from './assets.js';

const CLIPS = 'ammo boom1 boom2 chip1 chip2 empty fall grab health hurt1 hurt2 hurt3 hurt4 land out1 out2 out3 pistol1 pistol2 reload-pistol reload-rocket reload-shotgun reload-smg reload-sniper rocket1 shotgun1 shotgun2 smg1 smg2 smg3 sniper1 sniper2 step1 step2 step3 step4 step5 step6 street thud1 thud2'.split(' ');

const clips = {}, last = {}; let ctx = null, main = null, echo = null, air = null;
export const sound = { on: true, set(on) { this.on = on; if (main) main.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.02); } };
/** Fetches every recording. This needs no click, only playing does. */
export async function loadSounds() { const c = new OfflineAudioContext(1, 1, 44100); await Promise.all(CLIPS.map(async (n) => { try { clips[n] = await c.decodeAudioData(await file(`sound/${n}.mp3`)); } catch (e) { console.warn('sound', n, e); } })); }
/** Call from a click or key press: browsers keep pages quiet until then. */
export function wake() {
  try {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; } ctx = new AudioContext(); main = ctx.createGain(); main.gain.value = sound.on ? 0.9 : 0; const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.16; main.connect(squash).connect(ctx.destination);
    // A street's echo: a few hard slaps from the walls, then a short tail.
    const n = ctx.sampleRate * 1.3 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 5.2) * 0.35; } for (const [t, g] of [[0.031, 0.8], [0.067, 0.6], [0.113, 0.5], [0.19, 0.32]]) { const at = (t + k * 0.007) * ctx.sampleRate | 0; for (let i = 0; i < 160; i++) d[at + i] += (Math.random() * 2 - 1) * g * (1 - i / 160); } }
    echo = ctx.createConvolver(); echo.buffer = b; const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2600; const back = ctx.createGain(); back.gain.value = 0.55; echo.connect(soft).connect(back).connect(main);
  } catch { ctx = null; }
}
function run(name, { v = 1, pan = 0, rate = 1, wide = 0, room = 0, far = 0, at = 0 } = {}) {
  const b = clips[name]; if (!ctx || !sound.on || !b || v < 0.004) return null; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * wide); g.gain.value = v; let o = s;
  if (far > 0.05) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 18000 * (1 - far) ** 2.2 + 500; o.connect(f); o = f; } o.connect(g); if (pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(main); } else g.connect(main);
  if (room) { const r = ctx.createGain(); r.gain.value = room; g.connect(r).connect(echo); } s.start(ctx.currentTime + at); return s;
}
const any = (n, k) => { let i; do i = 1 + Math.floor(Math.random() * k); while (k > 1 && i === last[n]); last[n] = i; return n + i; }, often = (k, gap) => { const n = performance.now(); if (n - (last[`t-${k}`] ?? -1e9) < gap) return false; last[`t-${k}`] = n; return true; };
const beep = (f, d, v) => { if (!ctx || !sound.on) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(main); o.start(t); o.stop(t + d); };
const SHOTS = { pistol: [2, 0.8], smg: [3, 0.62], shotgun: [2, 0.95], sniper: [2, 1], rocket: [1, 0.9] }; let foot = 0, loading = null;
export const play = {
  shot(gun, v = 1, pan = 0) { const [n, loud] = SHOTS[gun]; if (v > 0.02 && often(gun + (v === 1), 40)) run(any(gun, n), { v: loud * v, pan, wide: 0.05, room: 0.3 + (1 - v) * 0.5, far: v === 1 ? 0 : (1 - v) * 0.75 }); },
  boom(v = 1, pan = 0) { run(any('boom', 2), { v, pan, wide: 0.08, room: 0.55, far: (1 - v) * 0.7 }); },
  hit(head) { run(any('thud', 2), { v: head ? 0.75 : 0.5, rate: head ? 1.25 : 1, wide: 0.1 }); }, chip(v = 1, pan = 0) { if (often('chip', 45)) run(any('chip', 2), { v: 0.4 * v, pan, wide: 0.2, room: 0.1 }); },
  hurt(v = 1, pan = 0) { if (often('hurt' + (v === 1), 380)) run(any('hurt', 4), { v: 0.6 * v, pan, wide: 0.08 }); }, out(v = 1, pan = 0) { run(any('out', 3), { v: 0.7 * v, pan, wide: 0.1, room: 0.15 }); run('fall', { v: 0.7 * v, pan, at: 0.45, wide: 0.1 }); },
  pick(kind) { run(kind === 'gun' ? 'grab' : kind, { v: 0.8 }); }, swap() { run('grab', { v: 0.4, rate: 1.15 }); }, empty() { if (often('empty', 180)) run('empty', { v: 0.7 }); },
  reload(gun, v = 1, pan = 0) { const s = run(`reload-${gun}`, { v: 0.42 * v, pan }); if (v === 1) loading = s; }, stop() { try { loading?.stop(); } catch { /* already over */ } loading = null; },
  land(v = 1, pan = 0) { run('land', { v: 0.6 * v, pan, wide: 0.1 }); }, jump(v = 1, pan = 0) { run(any('step', 6), { v: 0.4 * v, pan, rate: 1.1 }); },
  step(v = 1, pan = 0, fast = false) { foot = (foot + 1) % 6; run(`step${foot + 1}`, { v: v * (fast ? 0.62 : 0.36), pan, rate: fast ? 1.06 : 0.97, wide: 0.1, room: 0.06 }); },
  count(end) { beep(end ? 880 : 520, end ? 0.4 : 0.12, 0.09); },
  street(on) { if (on && !air && ctx && clips.street) { const g = ctx.createGain(), s = ctx.createBufferSource(); s.buffer = clips.street; s.loop = true; g.gain.value = 0.0001; g.gain.setTargetAtTime(0.42, ctx.currentTime, 0.8); s.connect(g).connect(main); s.start(); air = { s, g }; } else if (!on && air) { const a = air; air = null; a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); a.s.stop(ctx.currentTime + 1); } },
};
