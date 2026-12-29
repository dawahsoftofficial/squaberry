// Tiny synthesised sounds, so the page needs no audio files.
let ctx = null;
export const sound = { on: true };
const ac = () => {
  if (!sound.on) return null;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); return ctx; } catch { return null; }
};
function tone(f0, f1, dur, type = 'sine', vol = 0.12, at = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
export const play = {
  knock() { for (const at of [0, 0.17, 0.34]) { tone(190, 90, 0.09, 'triangle', 0.35, at); } },
  door() { tone(240, 420, 0.22, 'sine', 0.05); },
  pop() { tone(520, 760, 0.09, 'sine', 0.08); },
  berry(n) { const f = 520 * 2 ** ((n % 8) / 12); tone(f, f * 1.5, 0.12, 'triangle', 0.14); tone(f * 1.5, f * 2, 0.16, 'triangle', 0.1, 0.08); },
  jump() { tone(260, 520, 0.13, 'sine', 0.06); },
  tick() { tone(660, 990, 0.12, 'sine', 0.08); },
  laser(mine) { tone(mine ? 1250 : 820, mine ? 260 : 190, 0.13, 'sawtooth', mine ? 0.05 : 0.025); },
  tag(good) { good ? (tone(520, 780, 0.1, 'square', 0.05), tone(780, 1170, 0.14, 'square', 0.05, 0.09)) : tone(300, 110, 0.28, 'square', 0.05); },
  count(last) { tone(last ? 880 : 440, last ? 880 : 440, last ? 0.3 : 0.12, 'sine', 0.1); },
};
