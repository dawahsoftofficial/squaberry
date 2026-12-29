// Plays the sounds. `v` is volume 0..1, `pan` -1..1 (left to right). Loud ones also echo off the buildings. Each kind
// has its own volume (KINDS), set from the sound panel and remembered on this computer.
import { file } from './assets.js';

const CLIPS = 'ammo blast1 call-double call-triple call-quad call-monster call-spree call-rampage call-unstoppable call-legendary call-shutdown chip1 chip2 empty fall grab health hurt1 hurt2 hurt3 hurt4 land out1 out2 out3 pistol1 pistol2 reload-pistol reload-rocket reload-shotgun reload-smg reload-sniper rocket2 shotgun3 shotgun4 smg1 smg2 smg3 sniper1 sniper2 smash1 step1 step2 step3 step4 step5 step6 street thud1 thud2'.split(' ');

const clips = {}, last = {}; let ctx = null, main = null, echo = null, air = null;
/** What you can turn up and down, and how loud each starts. */
export const KINDS = [['all', 'Overall sound', 0.55], ['around', 'Street noise', 0.22], ['guns', 'Guns and explosions', 0.63], ['steps', 'Footsteps and reloading', 0.17], ['shouts', 'Shouts when hit', 0.5], ['calls', 'Kill calls and countdown', 0.34], ['people', 'Bazaar people, rickshaw songs and TV', 0.67]];
const bus = {}; let level = Object.fromEntries(KINDS.map(([k, , v]) => [k, v])); try { level = { ...level, ...JSON.parse(localStorage.getItem('sq-arena-sound') ?? '{}') }; } catch { /* start with the usual ones */ }
function quietPeople() { try { return localStorage.getItem('sq-arena-voices'); } catch { return null; } }
const whole = () => (sound.on ? 1.1 * level.all ** 1.5 : 0);
export const sound = {
  on: true, set(on) { this.on = on; if (main) main.gain.setTargetAtTime(whole(), ctx.currentTime, 0.02); },
  /** Whether the people of the bazaar (and its TV) make any sound. */
  voices: quietPeople() !== 'off', setVoices(on) { this.voices = on; try { localStorage.setItem('sq-arena-voices', on ? 'on' : 'off'); } catch { /* storage can be off */ } },
  level: (kind) => level[kind], setLevel(kind, v) { level[kind] = v; if (kind === 'all') this.set(this.on); if (bus[kind]) bus[kind].gain.setTargetAtTime(v ** 1.5 * 1.3, ctx.currentTime, 0.02); try { localStorage.setItem('sq-arena-sound', JSON.stringify(level)); } catch { /* storage can be off */ } },
};
/** Fetches every recording. This needs no click, only playing does. */
export async function loadSounds() { const c = new OfflineAudioContext(1, 1, 44100); await Promise.all(CLIPS.map(async (n) => { try { clips[n] = await c.decodeAudioData(await file(`sound/${n}.mp3`)); } catch (e) { console.warn('sound', n, e); } })); }
/** The bazaar's recordings, fetched only when that arena is played. A few at a time, so they don't hold up the rest. */
export async function loadVoices(names) { const c = new OfflineAudioContext(1, 1, 44100), todo = names.filter((n) => !clips[n]); await Promise.all([0, 1, 2, 3].map(async () => { for (let n; (n = todo.shift());) try { clips[n] = await c.decodeAudioData(await file(`sound/desi/${n}.mp3`)); } catch (e) { console.warn('sound', n, e); } })); }
/** Call from a click or key press: browsers keep pages quiet until then. */
export function wake() {
  try {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; } ctx = new AudioContext(); main = ctx.createGain(); main.gain.value = whole(); const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.16; main.connect(squash).connect(ctx.destination); for (const [k] of KINDS.slice(1)) { bus[k] = ctx.createGain(); bus[k].gain.value = level[k] ** 1.5 * 1.3; bus[k].connect(main); }
    // A street's echo: a few hard slaps from the walls, then a short tail.
    const n = ctx.sampleRate * 1.3 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 5.2) * 0.35; } for (const [t, g] of [[0.031, 0.8], [0.067, 0.6], [0.113, 0.5], [0.19, 0.32]]) { const at = (t + k * 0.007) * ctx.sampleRate | 0; for (let i = 0; i < 160; i++) d[at + i] += (Math.random() * 2 - 1) * g * (1 - i / 160); } }
    echo = ctx.createConvolver(); echo.buffer = b; const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2600; const back = ctx.createGain(); back.gain.value = 0.55; echo.connect(soft).connect(back).connect(bus.guns);
    // Fire, a rush of air, and the knife's soft swoosh: made here, from noise.
    const len = ctx.sampleRate * 2, roar = ctx.createBuffer(1, len, ctx.sampleRate), d = roar.getChannelData(0); let low = 0; for (let i = 0; i < len; i++) { low = low * 0.985 + (Math.random() * 2 - 1) * 0.1; d[i] = low * 1.5 + (Math.random() * 2 - 1) * 0.12 * (0.6 + 0.4 * Math.sin(i / 900)); } for (let i = 0; i < 2000; i++) d[i] = d[i] * i / 2000 + d[len - 2000 + i] * (1 - i / 2000); clips.roar = roar;
    const cut = ctx.createBuffer(1, ctx.sampleRate * 0.22 | 0, ctx.sampleRate), e = cut.getChannelData(0); let a = 0, b2 = 0; for (let i = 0; i < e.length; i++) { const t = i / e.length, f = 0.08 + 0.35 * Math.sin(Math.PI * t); a += f * ((Math.random() * 2 - 1) - a); b2 += 0.05 * (a - b2); e[i] = (a - b2) * Math.sin(Math.PI * t) ** 2 * 1.4; } clips.swish = cut;
    const air2 = ctx.createBuffer(1, ctx.sampleRate * 0.3 | 0, ctx.sampleRate), h = air2.getChannelData(0); let p = 0, q = 0, r = 0, top = 0; for (let i = 0; i < h.length; i++) { const t = i / h.length, f = (250 + 650 * Math.sin(Math.PI * t)) * 2 * Math.PI / ctx.sampleRate; p += f * ((Math.random() * 2 - 1) - p); q += f * (p - q); r += 0.012 * (q - r); h[i] = (q - r) * Math.sin(Math.PI * t) ** 2; top = Math.max(top, Math.abs(h[i])); } for (let i = 0; i < h.length; i++) h[i] *= 0.5 / top; clips.swoosh = air2;
  } catch { ctx = null; }
}
function run(name, { kind = 'steps', v = 1, pan = 0, rate = 1, wide = 0, room = 0, far = 0, at = 0 } = {}) {
  const b = clips[name]; if (!ctx || !sound.on || !b || v < 0.004) return null; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * wide); g.gain.value = v; let o = s;
  if (far > 0.05) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 18000 * (1 - far) ** 2.2 + 500; o.connect(f); o = f; } o.connect(g); if (pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(bus[kind]); } else g.connect(bus[kind]);
  if (room && kind === 'guns') { const r = ctx.createGain(); r.gain.value = room * level.guns ** 1.5; g.connect(r).connect(echo); } s.start(ctx.currentTime + at); return s;
}
const any = (n, k, from = 0) => { let i; do i = 1 + from + Math.floor(Math.random() * k); while (k > 1 && i === last[n]); last[n] = i; return n + i; }, often = (k, gap) => { const n = performance.now(); if (n - (last[`t-${k}`] ?? -1e9) < gap) return false; last[`t-${k}`] = n; return true; };
const beep = (f, d, v) => { if (!ctx || !sound.on) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(bus.calls); o.start(t); o.stop(t + d); };
const SHOTS = { pistol: [2, 0.8], smg: [3, 0.62], shotgun: [2, 1, 2], sniper: [2, 1], rocket: [1, 0.9, 1] }; const SAID = { 'Double kill': 'double', 'Triple kill': 'triple', 'Quad kill': 'quad', 'Monster kill': 'monster', 'Killing spree': 'spree', Rampage: 'rampage', Unstoppable: 'unstoppable', Legendary: 'legendary', 'Shut down': 'shutdown' }; let calling = null, foot = 0, loading = null, fire = 0, blaze = null;
export const play = {
  shot(gun, v = 1, pan = 0) { if (gun === 'knife') { run('swoosh', { kind: 'guns', v: 0.32 * v, pan, wide: 0.12 }); return; } if (gun === 'flame') { fire = Math.max(fire, v); return; } const [n, loud, from = 0] = SHOTS[gun]; if (v > 0.02 && often(gun + (v === 1), 40)) run(any(gun, n, from), { kind: 'guns', v: loud * v, pan, wide: 0.05, room: 0.3 + (1 - v) * 0.5, far: v === 1 ? 0 : (1 - v) * 0.75 }); },
  boom(v = 1, pan = 0) { run('blast1', { kind: 'guns', v, pan, wide: 0.08, room: 0.55, far: (1 - v) * 0.7 }); },
  /** The television, shot. */
  smash(v = 1, pan = 0) { run('smash1', { kind: 'guns', v: Math.max(0.15, v), pan, room: 0.2, far: (1 - v) * 0.6 }); },
  hit(head) { run(any('thud', 2), { kind: 'guns', v: head ? 0.75 : 0.5, rate: head ? 1.25 : 1, wide: 0.1 }); }, chip(v = 1, pan = 0) { if (often('chip', 45)) run(any('chip', 2), { kind: 'guns', v: 0.4 * v, pan, wide: 0.2, room: 0.1 }); },
  hurt(v = 1, pan = 0) { if (often('hurt' + (v === 1), 380)) run(any('hurt', 4), { kind: 'shouts', v: 0.6 * v, pan, wide: 0.08 }); }, out(v = 1, pan = 0) { run(any('out', 3), { kind: 'shouts', v: 0.7 * v, pan, wide: 0.1, room: 0.15 }); run('fall', { v: 0.7 * v, pan, at: 0.45, wide: 0.1 }); },
  pick(kind) { run(kind === 'gun' ? 'grab' : kind, { v: 0.8 }); }, swap() { run('grab', { v: 0.4, rate: 1.15 }); }, empty() { if (often('empty', 180)) run('empty', { v: 0.7 }); },
  reload(gun, v = 1, pan = 0) { const s = run(`reload-${gun}`, { v: 0.42 * v, pan }); if (v === 1) loading = s; }, stop() { try { loading?.stop(); } catch { /* already over */ } loading = null; },
  land(v = 1, pan = 0) { run('land', { v: 0.6 * v, pan, wide: 0.1 }); }, jump(v = 1, pan = 0) { run(any('step', 6), { v: 0.4 * v, pan, rate: 1.1 }); },
  step(v = 1, pan = 0, fast = false) { foot = (foot + 1) % 6; run(`step${foot + 1}`, { v: v * (fast ? 0.62 : 0.36), pan, rate: fast ? 1.06 : 0.97, wide: 0.1, room: 0.06 }); },
  /** Once a frame: the roar of any flamethrower in use, as loud as the nearest. `burning` is a barrel or fire near by, 0..1. */
  roar(burning = 0) { const v = Math.max(fire * 0.55, burning * 0.25); fire *= 0.86; if (fire < 0.03) fire = 0; if (!ctx || !clips.roar) return; if (v > 0.01 && !blaze) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = clips.roar; s.loop = true; g.gain.value = 0; s.connect(g).connect(bus.guns); s.start(); blaze = { s, g }; } if (!blaze) return; blaze.g.gain.setTargetAtTime(v, ctx.currentTime, 0.05); if (v < 0.01) { const b = blaze; blaze = null; b.s.stop(ctx.currentTime + 0.4); } },
  /** Jump boots going off: a springy blip and a rush of air. */
  boost(v = 1, pan = 0) { run('swish', { v: 0.8 * v, pan, rate: 0.7 }); beep(330, 0.09, 0.05 * v); setTimeout(() => beep(560, 0.12, 0.05 * v), 45); },
  /** A wooden door: the latch, then the creak or the thump. */
  door(open, v = 1, pan = 0) { run('grab', { v: 0.7 * v, pan, rate: 0.7 }); run(open ? 'swish' : 'land', { v: 0.7 * v, pan, rate: open ? 0.45 : 0.8, at: open ? 0.05 : 0.16 }); },
  /** Somebody speaking or singing. The answer can be moved about (`set`) while it plays, and says when it is `over`. */
  voice(name, v = 1, pan = 0, loop = false) {
    const b = clips[name]; if (!ctx || !sound.on || !sound.voices || !b) return null; const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = b; s.loop = loop; g.gain.value = v; p.pan.value = pan; s.connect(g).connect(p).connect(bus.people); s.start(); const h = { over: false, set(v2, pan2, slow = 0.06) { g.gain.setTargetAtTime(v2, ctx.currentTime, slow); p.pan.setTargetAtTime(pan2, ctx.currentTime, 0.06); }, stop() { if (h.over) return; h.over = true; g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); s.stop(ctx.currentTime + 0.15); } }; s.onended = () => { h.over = true; }; return h;
  },
  ready() { run('grab', { v: 0.7, rate: 0.9 }); },
  /** The last seconds: a tick each, sharper at the end. */
  tick(last) { beep(last ? 1180 : 900, 0.07, last ? 0.2 : 0.13); beep(last ? 590 : 450, 0.05, 0.08); },
  /** "Double kill" and the like: two rising notes, then a voice if the computer has one. */
  /** The announcer. One call at a time: a new one cuts the last one short. */
  call(words) { try { calling?.stop(); } catch { /* already over */ } calling = run(`call-${SAID[words]}`, { kind: 'calls', v: 1.1 }); },
  count(end) { beep(end ? 880 : 520, end ? 0.4 : 0.12, 0.09); },
  street(on) { if (on && !air && ctx && clips.street) { const g = ctx.createGain(), s = ctx.createBufferSource(); s.buffer = clips.street; s.loop = true; g.gain.value = 0.0001; g.gain.setTargetAtTime(0.42, ctx.currentTime, 0.8); s.connect(g).connect(bus.around); s.start(); air = { s, g }; } else if (!on && air) { const a = air; air = null; a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); a.s.stop(ctx.currentTime + 1); } },
};
