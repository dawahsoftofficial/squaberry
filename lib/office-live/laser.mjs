// Laser tag, two against two, run by the live service so everyone sees the same game. People move
// themselves and say where they fire; the bolts, hits, score, clock and the practice bots are worked out
// here. The page uses the same yard rules (confine, solidAt) to draw it.
import { ARENA, COVERS, RADIUS } from './layout.mjs';

export const SPEED = 4.6, RUN = 1.45, BOLT = 17, BOLT_LIFE = 1.6, OUT = 1.7, COOL = 0.34;
export const ROUND = 60, WAIT = 8, COUNT = 3.4, MAX = 4;
const RESULT = 45; // seconds the result stays before everyone goes back to the office

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const solidAt = (x, z, pad = 0.05) => COVERS.some((b) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);
export function clearShot(a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3);
  for (let i = 1; i < n; i++) if (solidAt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
  return true;
}
/** Keeps someone on their own side and out of the blocks. */
export function confine(p, team) {
  for (let pass = 0; pass < 2; pass++) for (const b of COVERS) {
    const nx = clamp(p.x, b.x0, b.x1), nz = clamp(p.z, b.z0, b.z1), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
    if (d >= RADIUS) continue;
    if (d > 1e-5) { p.x = nx + (dx / d) * RADIUS; p.z = nz + (dz / d) * RADIUS; } else p.x += team ? 0.5 : -0.5;
  }
  p.x = team ? clamp(p.x, ARENA.cx + 0.45, ARENA.x1 - 0.5) : clamp(p.x, ARENA.x0 + 0.5, ARENA.cx - 0.45);
  p.z = clamp(p.z, ARENA.z0 + 0.5, ARENA.z1 - 0.5);
  return p;
}

export class LaserGame {
  /** `emit(message)` goes to the players; `changed()` when who has joined, or the phase, changes. */
  constructor(emit, changed, random = Math.random) {
    this.emit = emit; this.changed = changed; this.random = random;
    this.fighters = []; this.bolts = []; this.phase = 'idle'; this.left = 0; this.score = [0, 0]; this.next = 1; this.snap = 0;
  }
  get people() { return this.fighters.filter((f) => !f.bot); }
  get running() { return this.phase === 'count' || this.phase === 'play' || this.phase === 'done'; }
  has(id) { return this.fighters.some((f) => f.id === id); }
  status() { return { phase: this.phase, left: Math.ceil(this.left), ids: this.people.map((f) => f.id), max: MAX }; }

  join(id, name) {
    if (this.has(id)) return true;
    if (this.people.length >= MAX) return false;
    const count = (team) => this.people.filter((f) => f.team === team).length, team = count(0) <= count(1) ? 0 : 1;
    const bot = this.fighters.find((f) => f.bot && f.team === team);
    if (bot) this.fighters.splice(this.fighters.indexOf(bot), 1);
    const slot = [0, 1].find((s) => !this.fighters.some((f) => f.team === team && f.slot === s));
    this.fighters.push(this.home({ id, name, team, slot, bot: false }));
    if (this.phase === 'idle') { this.phase = 'wait'; this.left = WAIT; }
    if (this.running) this.sendRoster(id);
    if (this.phase === 'wait' && this.people.length === MAX) this.start(); else this.changed();
    return true;
  }
  leave(id) {
    const at = this.fighters.findIndex((f) => f.id === id && !f.bot);
    if (at < 0) return;
    this.fighters.splice(at, 1);
    if (!this.people.length) this.stop(); else if (this.running) { this.fill(); this.sendRoster(); }
    this.changed();
  }
  again() { if (this.phase === 'done') this.start(); }
  stop() { this.phase = 'idle'; this.fighters = []; this.bolts = []; this.left = 0; }

  home(f) { Object.assign(f, { x: ARENA.cx + (f.team ? 1 : -1) * (9.6 - f.slot * 0.6), z: f.slot ? 2.6 : -2.6, r: f.team ? -Math.PI / 2 : Math.PI / 2, lift: 0, out: 0, cool: 0, wait: 0.8 + this.random(), goal: null, think: 0, seen: 0 }); return f; }
  fill() {
    for (const team of [0, 1]) for (const slot of [0, 1]) {
      if (this.fighters.some((f) => f.team === team && f.slot === slot)) continue;
      this.fighters.push(this.home({ id: `bot${team}${slot}`, name: 'Bot', team, slot, bot: true }));
    }
  }
  start() {
    this.fighters = this.fighters.filter((f) => !f.bot); this.fill();
    for (const f of this.fighters) this.home(f);
    this.bolts = []; this.score = [0, 0]; this.phase = 'count'; this.left = COUNT; this.sendRoster('all'); this.changed();
  }
  /** `reset`: whose position on screen should jump to the one sent ('all', or one person joining in). */
  sendRoster(reset = null) { this.emit({ t: 'laser-team', reset, team: this.fighters.map(({ id, name, team, bot, x, z, r }) => ({ id, name, team, bot, x, z, r })), score: this.score, phase: this.phase, left: this.left }); }

  /** Where someone says they are. Too far for the time passed: put back where they were. */
  move(id, x, z, r, lift, now) {
    const f = this.people.find((p) => p.id === id);
    if (!f || f.out > 0 || this.phase !== 'play' || ![x, z, r, lift].every(Number.isFinite)) return;
    const gap = f.seen ? Math.min(1, (now - f.seen) / 1000) : 1, reach = SPEED * RUN * gap * 1.3 + 0.6;
    f.seen = now; f.r = r; f.lift = clamp(lift, 0, 1.2);
    if (Math.hypot(x - f.x, z - f.z) <= reach) { f.x = x; f.z = z; confine(f, f.team); }
  }
  fire(id, dx, dz) { const f = this.people.find((p) => p.id === id); if (f && Number.isFinite(dx) && Number.isFinite(dz)) this.shoot(f, dx, dz); }
  shoot(f, dx, dz) {
    const d = Math.hypot(dx, dz);
    if (this.phase !== 'play' || f.out > 0 || f.cool > 0.05 || d < 1e-6) return;
    dx /= d; dz /= d; f.cool = f.bot ? 0.5 : COOL; f.r = Math.atan2(dx, dz);
    const bolt = { n: this.next++, by: f.id, team: f.team, x: f.x + dx * 0.5, z: f.z + dz * 0.5, dx, dz, life: BOLT_LIFE };
    this.bolts.push(bolt);
    this.emit({ t: 'bolt', n: bolt.n, by: f.id, team: f.team, x: bolt.x, z: bolt.z, dx, dz });
  }
  foes(f) { return this.fighters.filter((o) => o.team !== f.team && o.out <= 0).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z)); }
  steerBot(f, dt) {
    f.wait -= dt; f.think -= dt;
    if (!f.goal || f.think < 0 || Math.hypot(f.goal.x - f.x, f.goal.z - f.z) < 0.4) { f.goal = { x: ARENA.cx + (f.team ? 1 : -1) * (1 + this.random() * 9), z: ARENA.z0 + 1 + this.random() * 12 }; f.think = 1.4 + this.random() * 1.6; }
    const dx = f.goal.x - f.x, dz = f.goal.z - f.z, d = Math.hypot(dx, dz) || 1;
    f.x += (dx / d) * 2.9 * dt; f.z += (dz / d) * 2.9 * dt; confine(f, f.team);
    if (f.cool <= 0) f.r = Math.atan2(dx, dz);
    if (f.wait > 0) return;
    const foes = this.foes(f), foe = foes[Math.floor(this.random() * 1.4)] ?? foes[0];
    if (foe && (clearShot(f, foe) || this.random() < 0.25)) { const a = Math.atan2(foe.x - f.x, foe.z - f.z) + (this.random() - 0.5) * 0.34; this.shoot(f, Math.sin(a), Math.cos(a)); }
    f.wait = 0.9 + this.random() * 1.1;
  }
  tick(dt) {
    if (this.phase === 'idle') return;
    this.left -= dt;
    if (this.left <= 0) {
      if (this.phase === 'wait') return this.start();
      if (this.phase === 'count') { this.phase = 'play'; this.left = ROUND; for (const f of this.fighters) f.seen = 0; } else if (this.phase === 'play') { this.phase = 'done'; this.left = RESULT; this.bolts = []; this.changed(); } else { this.emit({ t: 'laser-over' }); this.stop(); return this.changed(); }
    }
    if (this.phase === 'wait') return;
    if (this.phase === 'play') {
      for (const f of this.fighters) { f.cool -= dt; if (f.out > 0) { f.out -= dt; f.seen = 0; } else if (f.bot) this.steerBot(f, dt); }
      for (const b of this.bolts) this.fly(b, dt);
      this.bolts = this.bolts.filter((b) => b.life > 0);
    }
    if ((this.snap -= dt) <= 0) { this.snap = 0.05; this.emit({ t: 'laser', phase: this.phase, left: Math.max(0, this.left), score: this.score, f: this.fighters.map((f) => [f.id, +f.x.toFixed(2), +f.z.toFixed(2), +f.r.toFixed(2), +f.lift.toFixed(2), f.out > 0 ? 1 : 0]) }); }
  }
  fly(b, dt) {
    const steps = Math.max(1, Math.ceil((BOLT * dt) / 0.25)); b.life -= dt;
    for (let s = 0; s < steps && b.life > 0; s++) {
      b.x += (b.dx * BOLT * dt) / steps; b.z += (b.dz * BOLT * dt) / steps;
      if (b.x < ARENA.x0 || b.x > ARENA.x1 || b.z < ARENA.z0 || b.z > ARENA.z1 || solidAt(b.x, b.z, 0)) { b.life = 0; return; }
      const hit = this.fighters.find((f) => f.team !== b.team && f.out <= 0 && f.lift < 0.62 && Math.hypot(f.x - b.x, f.z - b.z) < 0.46);
      if (!hit) continue;
      b.life = 0; hit.out = OUT; this.score[b.team]++;
      this.emit({ t: 'hit', n: b.n, by: b.by, to: hit.id, team: b.team, x: b.x, z: b.z, score: this.score });
    }
  }
}
