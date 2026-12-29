// Synthesised sounds, so the page needs no audio files. `v` is volume 0..1, `pan` -1..1 (left to right).
let ctx = null, noise = null, last = {};
export const sound = { on: true };
const ac = () => {
  if (!sound.on) return null;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); return ctx; } catch { return null; }
};
const out = (c, vol, dur, at, pan) => { const g = c.createGain(), t = c.currentTime + at; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); if (pan) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(c.destination); } else g.connect(c.destination); return g; };
function tone(f0, f1, dur, type = 'sine', vol = 0.12, at = 0, pan = 0) { const c = ac(); if (!c || vol < 0.002) return; const t = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(out(c, vol, dur, at, pan)); o.start(t); o.stop(t + dur + 0.02); }
function hiss(dur, vol, f0, f1, at = 0, pan = 0) {
  const c = ac(); if (!c || vol < 0.002) return; if (!noise) { noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); s.connect(f).connect(out(c, vol, dur, at, pan)); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.02);
}
const often = (k, gap) => { const n = performance.now(); if (n - (last[k] ?? -1e9) < gap) return false; last[k] = n; return true; };
const shots = {
  pistol: (v, p) => { hiss(0.12, 0.3 * v, 3800, 500, 0, p); tone(420, 120, 0.09, 'triangle', 0.22 * v, 0, p); },
  shotgun: (v, p) => { hiss(0.3, 0.5 * v, 2600, 180, 0, p); tone(170, 50, 0.22, 'triangle', 0.4 * v, 0, p); },
  smg: (v, p) => { hiss(0.07, 0.2 * v, 4600, 900, 0, p); tone(300, 140, 0.05, 'square', 0.05 * v, 0, p); },
  sniper: (v, p) => { hiss(0.45, 0.42 * v, 7000, 220, 0, p); tone(900, 90, 0.22, 'sawtooth', 0.12 * v, 0, p); },
  rocket: (v, p) => { hiss(0.5, 0.35 * v, 900, 2400, 0, p); tone(120, 60, 0.3, 'triangle', 0.3 * v, 0, p); },
};
export const play = {
  shot(gun, v = 1, pan = 0) { if (v > 0.03 && often(gun + (v === 1), 45)) shots[gun](v, pan); },
  boom(v = 1, pan = 0) { hiss(0.8, 0.7 * v, 1400, 60, 0, pan); tone(110, 32, 0.6, 'sine', 0.55 * v, 0, pan); },
  hit(head) { tone(head ? 1300 : 900, head ? 1750 : 1050, 0.07, 'sine', 0.13); },
  hurt() { if (often('hurt', 90)) tone(210, 90, 0.16, 'triangle', 0.25); },
  knock() { tone(520, 780, 0.1, 'square', 0.05); tone(780, 1170, 0.16, 'square', 0.05, 0.09); },
  out() { tone(380, 80, 0.5, 'triangle', 0.22); },
  pop(v = 1, pan = 0) { tone(300, 900, 0.12, 'sine', 0.2 * v, 0, pan); hiss(0.1, 0.1 * v, 3000, 800, 0, pan); },
  pick() { tone(520, 760, 0.09, 'sine', 0.12); tone(760, 1140, 0.1, 'sine', 0.1, 0.07); },
  empty() { if (often('empty', 200)) tone(240, 200, 0.04, 'square', 0.05); },
  reload(done) { tone(done ? 520 : 300, done ? 700 : 260, 0.06, 'square', 0.045); },
  jump() { tone(240, 400, 0.12, 'sine', 0.05); }, land() { hiss(0.08, 0.1, 500, 120); },
  step() { hiss(0.045, 0.045, 700, 200); },
  count(end) { tone(end ? 880 : 440, end ? 880 : 440, end ? 0.3 : 0.12, 'sine', 0.12); },
};
