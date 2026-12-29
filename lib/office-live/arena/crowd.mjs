// The people who live in a place: sellers, the family, a beggar who follows you about. The live service moves them and
// decides who gets hit; pages only draw what it says (engine/arena/online.js, folk.js). Someone killed lies where they
// fell until the next match, or until a player brings everyone back from the menu. They never count towards anyone's score.
// The beggar and the little singer both walk up to people, so they take turns: one leaves, and once nobody can see him
// the other comes from round a corner. They keep to the streets: when you go indoors they wait outside. Nothing hurts a child: shots and blasts pass him by.
import { folk, place, rooms } from './map.mjs';
import { findPath, good, shorten } from './nav.mjs';
import { canSee, moveBody } from './physics.mjs';

const HP = 60, CLOSE = 1.7, SEES = 18, LOSES = 26, TURN = 60;
const calls = (f) => Boolean(f.beg || f.follow), apart = (q, f) => Math.hypot(q.x - f.x, q.z - f.z), sees = (q, f) => canSee({ x: q.x, y: q.y + 1.5, z: q.z }, { x: f.x, y: f.y + 1, z: f.z });
/** Inside a building, a shop or somebody's courtyard (`yards` in the map). */
const indoors = (q) => rooms.some((r) => q.y > r.y0 - 0.5 && q.y < r.y1 && q.x > r.x0 - 0.3 && q.x < r.x1 + 0.3 && q.z > r.z0 - 0.3 && q.z < r.z1 + 0.3) || (q.y < 3 && (place.yards ?? []).some(([x0, x1, z0, z1]) => q.x > x0 - 0.3 && q.x < x1 + 0.3 && q.z > z0 - 0.3 && q.z < z1 + 0.3));
let from = null, open = [];
/** The spots in the streets. */
const streets = () => { if (from !== good) { from = good; open = good.filter((n) => n.y < 0.3 && !indoors(n)); } return open; };
const anyStreet = () => { const l = streets(); return l[Math.floor(Math.random() * l.length)]; };
/** Where to go to be with somebody: right up to them, or as near as the street allows, leaving a doorway free. */
const reach = (q) => { if (!indoors(q)) return q; let best = null, near = 1e9; for (const n of streets()) { const d = apart(q, n); if (d < near && !rooms.some((r) => r.doors.some(([x, z]) => Math.hypot(x - n.x, z - n.z) < 1.5))) { near = d; best = n; } } return best ?? q; };
/** How tall each is where they are, for shots. */
const HIGH = { sit: 1.34, laugh: 1.34, rest: 0.95, mend: 1.2, mop: 1.3, beg: 1.5 };
export const highOf = (f) => HIGH[f.act] ?? 1.7;

export class Crowd {
  constructor(game) { this.g = game; this.list = []; }
  layOut() { this.list = folk.map((f, n) => { if (f.solid) f.solid.off = false; return { ...f, n, hx: f.x, hy: f.y ?? 0, hz: f.z, y: f.y ?? 0, yaw: f.turn, vx: 0, vy: 0, vz: 0, ground: true, crouch: 0, hp: HP, down: 0, mode: '', left: 0, calm: 0, path: [], plan: 0, stuck: 0, to: 0, speed: 0, moves: Boolean(f.walk || calls(f)), gone: false, leaving: false }; }); const both = this.list.filter(calls); this.out = both[0] ?? null; this.turn = TURN; for (const f of both.slice(1)) f.gone = true; }
  get movers() { return this.list.filter((f) => f.moves); }
  /** Those who can be hit right now. */
  get up() { return this.list.filter((f) => !f.down && !f.gone && !f.kid); }
  hurt(f, dmg, by) {
    if (f.down || !['play', 'wait'].includes(this.g.state)) return; f.hp -= dmg; const out = f.hp <= 0; if (out) { f.down = 1; f.speed = 0; f.path = []; this.solid(f, true); }
    this.g.on('folk', { f, what: out ? 'out' : 'hurt', by }); if (!out) this.fright(f);
  }
  /** Everyone who was killed is back where they belong, except where a player is standing. */
  revive() {
    for (const f of this.list) { if (!f.down || this.g.players.some((q) => q.alive && Math.hypot(q.x - f.hx, q.z - f.hz) < 0.75 && Math.abs(q.y - f.hy) < 1.6)) continue; this.back(f); f.gone = calls(f) && this.out !== f; this.g.on('folk', { f, what: 'up', by: null }); }
  }
  back(f) { Object.assign(f, { x: f.hx, y: f.hy, z: f.hz, yaw: f.turn, vx: 0, vy: 0, vz: 0, hp: HP, down: 0, mode: '', left: 0, calm: 3, path: [], plan: 0, stuck: 0, speed: 0, leaving: false, after: null, steps: [], past: null }); this.solid(f, false); }
  solid(f, off) { if (f.solid) f.solid.off = off; }
  /** Something loud at x, z. */
  alarm(x, z, far = 9) { for (const f of this.list) if (f.moves && !f.down && Math.hypot(f.x - x, f.z - z) < far) this.fright(f); }
  fright(f) {
    if (!f.moves || f.gone || f.mode || f.calm > 0) return;
    if (!f.beg) { f.mode = 'still'; f.left = 2.8; return; }
    // The bad leg is suddenly cured.
    let best = null, far = 0; for (let k = 0; k < 12; k++) { const n = anyStreet(), d = n ? apart(n, f) : 0; if (n && d > far && d < 26) { far = d; best = n; } }
    f.mode = 'run'; f.left = 5.5; f.path = best ? findPath(f, best, true, indoors) : []; this.g.on('folk', { f, what: 'run', by: null });
  }
  step(dt) {
    this.takeTurns(dt); for (const f of this.list) if (f.moves && !f.down && !f.gone) this.walk(f, dt);
  }
  /** One of those who walk up to people at a time. */
  takeTurns(dt) {
    const people = this.g.players.filter((q) => !q.bot && q.alive), f = this.out; if (!people.length || !this.list.some((q) => calls(q) && q !== f)) return; this.turn -= dt; if (this.turn > 0) return;
    if (f) {
      if (!this.list.some((q) => calls(q) && q !== f && !q.down)) { this.turn = 20; return; } // the other one is lying in the road
      if (!f.down && !f.leaving) { f.leaving = true; f.path = []; f.plan = 0; } const d = Math.min(...people.map((q) => apart(q, f)));
      if (f.down || d > 16 || (d > 7 && !people.some((q) => sees(q, f))) || this.turn < -25) { f.gone = !f.down; f.leaving = false; f.after = null; f.speed = 0; this.last = f; this.out = null; this.turn = 2; } return;
    }
    const next = this.list.find((q) => calls(q) && q !== this.last && !q.down) ?? this.last, who = people[Math.floor(Math.random() * people.length)]; let from = null, best = -99;
    for (let k = 0; k < 40 && streets().length; k++) { const n = anyStreet(), d = Math.min(...people.map((q) => apart(q, n))); if (d < 8 || apart(who, n) > 24) continue; const score = (people.some((q) => sees(q, n)) ? 0 : 30) - Math.abs(apart(who, n) - 14); if (score > best && findPath(n, reach(who), true, indoors).length) { best = score; from = n; } }
    if (!from) { this.turn = 3; return; } Object.assign(next, { x: from.x, y: from.y, z: from.z, vx: 0, vz: 0, vy: 0, yaw: Math.atan2(who.x - from.x, who.z - from.z), gone: false, leaving: false, mode: '', calm: 0, path: [], plan: 0, stuck: 0, after: who, steps: [] }); this.out = next; this.turn = TURN;
  }
  /** Somewhere far from everyone. */
  farOff(f) { const people = this.g.players.filter((q) => !q.bot && q.alive); let best = null, far = -1; for (let k = 0; k < 14 && streets().length; k++) { const n = anyStreet(), d = Math.min(30, ...people.map((q) => apart(q, n))) - apart(f, n) * 0.2; if (d > far) { far = d; best = n; } } return best; }
  walk(f, dt) {
    f.calm -= dt; f.plan -= dt; if (f.mode && (f.left -= dt) <= 0) { f.mode = ''; f.calm = calls(f) ? 14 : 5; f.path = []; f.plan = 0; }
    let speed = f.mode === 'run' ? 6.2 : f.leaving ? 3 : f.beg ? 2.3 : f.follow ? 2 : 1.35, face = null;
    if (f.mode === 'still') speed = 0;
    else if (!f.mode && f.leaving) { if (!f.path.length && f.plan <= 0) { f.plan = 1.5; const to = this.farOff(f); f.path = to ? findPath(f, to, true, indoors) : []; } }
    else if (!f.mode && calls(f)) {
      const near = (q) => Math.hypot(q.x - f.x, q.z - f.z) + Math.abs(q.y - f.y) * 3; let who = this.g.players.find((q) => q === f.after && q.alive && near(q) < LOSES);
      if (!who) { who = null; for (const q of this.g.players) if (!q.bot && q.alive && near(q) < SEES && (!who || near(q) < near(who))) who = q; } f.after = who;
      const goal = who ? reach(who) : { x: f.hx, y: 0, z: f.hz }, d = apart(goal, f); if (d < (goal === who ? CLOSE : 0.8)) { speed = 0; face = who; f.path = []; } else { if (who && d > 7) speed = 3; if (f.plan <= 0) { f.plan = 0.9; f.path = findPath(f, goal, true, indoors); } }
    } else if (!f.mode && !f.path.length && f.plan <= 0) { f.to = (f.to + 1) % f.walk.length; const [x, z] = f.walk[f.to]; f.plan = 1; f.path = findPath(f, { x, y: 0, z }, true); }
    if (speed && f.path.length > 1 && (f.look2 = (f.look2 ?? 0) - dt) <= 0) { f.look2 = 0.4; shorten(f, f.path, calls(f) ? indoors : null); }
    while (f.path.length && Math.hypot(f.path[0].x - f.x, f.path[0].z - f.z) < 0.3) f.path.shift();
    let go = speed && f.path[0], x = go ? go.x - f.x : 0, z = go ? go.z - f.z : 0, d = Math.hypot(x, z) || 1;
    // Somebody in the way: wait for them to move.
    if (go) { const q = this.g.players.find((o) => { const a = o.x - f.x, b = o.z - f.z, n = Math.hypot(a, b); return o.alive && n < 1 && Math.abs(o.y - f.y) < 1.5 && (a * x + b * z) / (n * d || 1) > 0.35; }); if (q) { go = null; x = z = 0; d = 1; face ??= q; f.vx = f.vz = 0; } }
    const k = 1 - Math.exp(-dt * 8); f.vx += ((go ? x / d * speed : 0) - f.vx) * k; f.vz += ((go ? z / d * speed : 0) - f.vz) * k;
    const px = f.x, pz = f.z; moveBody(f, dt, 1.6); f.speed = Math.hypot(f.x - px, f.z - pz) / dt; if (go && f.speed < speed * 0.25) { if ((f.stuck += dt) > 1.2) { f.stuck = 0; f.path = []; } } else f.stuck = 0;
    const want = face ? Math.atan2(face.x - f.x, face.z - f.z) : go ? Math.atan2(x, z) : f.yaw, turn = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)); f.yaw += turn * (1 - Math.exp(-dt * 7));
  }
}
