// The bots that fill empty places. They play by the same rules as people (same guns, ammo, stamina and speed):
// they only press the same "buttons", with an imperfect aim and a reaction time (LEVELS in data.mjs). A bot
// knows where you are only while you are in front of it and in plain sight, and then where it last saw you.
import { levelOf } from './data.mjs';
import { GUNS, lob } from './guns.mjs';
import { carried, eyes, rnd, tall } from './rules.mjs';
import { findPath, good, shorten } from './nav.mjs';
import { canSee, groundAt, isFree } from './physics.mjs';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, (a.y - b.y) * 1.5);
const bell = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;

export class Bot {
  constructor(game, p) { this.g = game; this.p = p; this.reset(); }
  reset() { Object.assign(this, { foe: null, seen: 0, lost: 9, last: null, path: [], goal: null, think: rnd(0, 0.2), plan: 0, look: 0, ex: 0, ey: 0, tx: 0, ty: 0, roll: 0, side: Math.random() < 0.5 ? 1 : -1, turn: 0, burst: 0, pause: 0, check: 0.8, cx: this.p.x, cz: this.p.z, stuck: 0, dodge: 0, grab: 0, hop: rnd(2, 6) }); }
  update(dt) {
    const { p, g } = this, i = p.input; Object.assign(i, { mx: 0, mz: 0, run: false, jump: false, crouch: false, fire: false, aim: false });
    if (!p.alive || g.state !== 'play') { if (!p.alive) this.reset(); return; }
    if ((this.think -= dt) <= 0) { this.think = rnd(0.1, 0.18); this.lookAround(); }
    const foe = this.foe; if (foe) { this.seen += dt; this.lost = 0; } else { this.seen = 0; this.lost += dt; }
    this.pickGun(foe); this.move(dt, foe); this.aimAt(dt, foe);
    const near = g.near(p); if (near && near.kind !== 'boots' && !g.useless(p, near) && (near.kind !== 'gun' || near === this.goal || GUNS[near.gun].rank > (this.dry ? -1 : GUNS[carried(p)].rank))) { if ((this.grab += dt) > 0.22) { g.pickUp(p); this.grab = 0; this.plan = 0; } } else this.grab = 0;
  }
  lookAround() {
    const { p, g } = this, lv = levelOf(g.level), eye = { x: p.x, y: p.y + eyes(p), z: p.z }; let best = null, score = 1e9;
    for (const q of g.players) {
      if (q === p || !q.alive) continue; const d = dist(p, q), off = Math.abs(wrap(Math.atan2(p.x - q.x, p.z - q.z) - p.yaw));
      if (off > lv.view || d > lv.sight) continue; const s = d - (q === this.foe ? 4 : 0); if (s >= score) continue;
      if (canSee(eye, { x: q.x, y: q.y + tall(q) * 0.6, z: q.z }) || canSee(eye, { x: q.x, y: q.y + tall(q) - 0.15, z: q.z })) { best = q; score = s; }
    }
    if (best !== this.foe) this.seen = 0; if (best) { this.last = { x: best.x, y: best.y, z: best.z }; this.look = 0; } this.foe = best;
    // Shot by someone it can't see: it has a look round, but nothing tells it where they are.
    if (p.lastHurt > (this.felt ?? -1)) { this.felt = p.lastHurt; if (!best && !(this.look > 0)) { this.look = 1.5; this.spin = Math.random() < 0.5 ? 1 : -1; } }
  }
  /** Nothing left to shoot with. */
  get dry() { const { p } = this, k = carried(p), a = p.guns[k]; return k === 'knife' || a.mag + a.spare === 0; }
  pickGun(foe) {
    const { p, g } = this, k = carried(p), a = p.guns[k], d = foe ? dist(p, foe) : 12, dry = this.dry;
    const want = dry || (foe && d < 2 && Math.random() < 0.04) || (p.gun === 'knife' && foe && d < 2.4) || (k === 'rocket' && foe && d < 5 && p.gun === 'knife') || (k === 'rocket' && foe && d < 4) ? 'knife' : k;
    if (want !== p.gun && p.cool <= 0 && !p.reload) g.swap(p, want); if (!foe && this.lost > 1.2 && p.gun === k && !dry && a.mag < GUNS[k].mag * 0.5) g.reload(p);
  }
  /** Decides where to go when nobody is in sight: patch up, find a better gun, or go looking for trouble. */
  choose() {
    const { p, g } = this; let best = null, top = 1.1; const mine = carried(p), a = p.guns[mine], strong = a.mag + a.spare > 0 ? GUNS[mine].rank : -1;
    for (const i of g.items) {
      if (i.kind === 'boots' || g.useless(p, i) || (i.kind === 'gun' && i.gun !== mine && (GUNS[i.gun].rank <= strong || (i.mag ?? 1) + (i.spare ?? 1) === 0))) continue; const d = dist(p, i) + 5; let s = 0;
      if (i.kind === 'health') s = (100 - p.hp) / d * 0.55; else if (i.kind === 'ammo') s = 6 / d; else s = i.gun === mine ? 5 / d : Math.max(0.4, GUNS[i.gun].rank - strong + 1) * 16 / d;
      s *= rnd(0.75, 1.25); if (s > top) { top = s; best = i; }
    }
    if (best) return best; if (this.last && this.lost < 6) { const l = this.last; this.last = null; return l; }
    let to = null; for (let n = 0; n < 6 && !(to && dist(p, to) > 14); n++) to = good[Math.floor(Math.random() * good.length)]; return to; // on patrol, to anywhere a fair way off
  }
  walk(dx, dz, run) { const { p } = this, l = Math.hypot(dx, dz) || 1, s = Math.sin(p.yaw), c = Math.cos(p.yaw); dx /= l; dz /= l; p.input.mx = c * dx - s * dz; p.input.mz = -s * dx - c * dz; p.input.run = run; }
  safe(dx, dz) { const { p } = this, x = p.x + dx, z = p.z + dz, y = groundAt(x, z, p.y + 0.45); return p.y - y < 1.2 && isFree(x, z, y, 0.4); }
  move(dt, foe) {
    const { p, g } = this, gun = GUNS[p.gun], d = foe ? dist(p, foe) : 0, weak = p.hp < 35 && this.goal?.kind === 'health';
    if ((this.dodge -= dt) > 0) { this.walk(Math.cos(this.angle), Math.sin(this.angle), false); return; }
    this.pinned -= dt; if (foe && !weak && !(this.pinned > 0) && d < Math.max(9, gun.best[1] * 1.15)) {
      // In a fight: circle, keep the gun's favourite distance, hop now and then.
      if ((this.turn -= dt) <= 0) { this.turn = rnd(0.5, 1.5); if (Math.random() < 0.55) this.side *= -1; if (p.hp < 40 && Math.random() < 0.5) { const h = g.items.filter((i) => i.kind === 'health').sort((a, b) => dist(p, a) - dist(p, b))[0]; if (h) { this.goal = h; this.path = findPath(p, h); this.plan = 4; } } }
      const x = (foe.x - p.x) / (d || 1), z = (foe.z - p.z) / (d || 1), push = d < gun.best[0] ? -0.9 : d > gun.best[1] * 0.8 ? 0.8 : 0; let wx = -z * this.side + x * push, wz = x * this.side + z * push; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
      if (!this.safe(wx * 0.9, wz * 0.9)) { this.side *= -1; wx = -z * this.side; wz = x * this.side; if (!this.safe(wx * 0.9, wz * 0.9)) { wx = 0; wz = 0; this.pinned = 0.9; this.plan = 0; } }
      if (wx || wz) this.walk(wx, wz, false); p.input.crouch = p.gun === 'sniper' && d > 16; if ((this.hop -= dt) <= 0) { this.hop = rnd(2.5, 7); p.input.jump = true; } this.path = []; this.check = 0.8; this.cx = p.x; this.cz = p.z; return;
    }
    this.plan -= dt; const lostItem = this.goal?.kind && !g.items.includes(this.goal);
    if (this.plan <= 0 || !this.path.length || lostItem) { // With only a knife, a gun comes before someone far away; and so does anything else if they can't be reached.
      this.goal = foe && !weak && !(this.dry && d > 7) ? foe : this.choose(); this.path = findPath(p, this.goal); if (this.goal === foe && !this.path.length && d > 3) { this.goal = this.choose(); this.path = findPath(p, this.goal); }
      shorten(p, this.path); this.plan = this.goal === foe ? 0.8 : rnd(3, 5); }
    let w = this.path[0] ?? (foe ? { x: foe.x, y: foe.y, z: foe.z } : null); if (!w) return;
    while (w && Math.hypot(w.x - p.x, w.z - p.z) < 0.4 && Math.abs(w.y - p.y) < 0.6) { this.path.shift(); shorten(p, this.path); w = this.path[0]; } if (!w) { this.plan = Math.min(this.plan, rnd(0.1, 0.4)); return; }
    const far = Math.hypot(w.x - p.x, w.z - p.z); this.tiring = this.tiring ? p.stam < 60 : p.stam < 18; this.walk(w.x - p.x, w.z - p.z, !foe && !this.tiring && this.path.length > 3);
    if (w.how === 'climb') this.cz = p.z + 1; else if (w.y > p.y + 0.4 && far < 1.4 && p.ground) p.input.jump = true;
    // Not getting anywhere? Hop aside and think again.
    if ((this.check -= dt) <= 0) { const moved = Math.hypot(p.x - this.cx, p.z - this.cz); this.cx = p.x; this.cz = p.z; this.check = 0.8; if (moved < 0.35) { this.stuck++; this.dodge = 0.35; this.angle = Math.random() * 6.28; p.input.jump = true; this.plan = 0; this.path = []; if (this.stuck > 2) { this.stuck = 0; this.goal = good[Math.floor(Math.random() * good.length)]; this.path = findPath(p, this.goal); shorten(p, this.path); this.plan = this.pinned = 3; } } else this.stuck = 0; }
  }
  aimAt(dt, foe) {
    const { p, g } = this, lv = levelOf(g.level), eye = p.y + eyes(p); let yaw, pitch = 0;
    if (!foe && this.look > 0) { this.look -= dt; p.yaw += this.spin * dt * 4.2; p.pitch *= 0.9; return; }
    if (!foe) {
      const w = this.path[Math.min(2, this.path.length - 1)], to = this.last && this.lost < 1.5 ? this.last : w; if (!to) return; yaw = Math.atan2(p.x - to.x, p.z - to.z); const d = Math.hypot(to.x - p.x, to.z - p.z); if (d > 1.5) pitch = Math.max(-0.5, Math.min(0.5, Math.atan2(to.y + 1.3 - eye, d)));
      p.yaw += wrap(yaw - p.yaw) * (1 - Math.exp(-dt * 6)); p.pitch += (pitch - p.pitch) * (1 - Math.exp(-dt * 5)); return;
    }
    const gun = GUNS[p.gun], flat = Math.hypot(foe.x - p.x, foe.z - p.z), lead = gun.rocket ? flat / gun.speed : 0.03, v = Math.hypot(foe.vx, foe.vz);
    const reach = p.gun === 'knife' && flat > 2.4; const x = foe.x + foe.vx * lead - p.x, z = foe.z + foe.vz * lead - p.z, y = foe.y + (gun.rocket && foe.ground ? 0.15 : tall(foe) * 0.62) - eye;
    if ((this.roll -= dt) <= 0) { this.roll = rnd(0.25, 0.5); const s = lv.error * (1 + 2.2 * Math.exp(-this.seen / 0.7)) * (1 + v * 0.07) * (p.gun === 'sniper' ? 0.7 : 1); this.tx = bell() * s; this.ty = bell() * s * 0.6; }
    const k = 1 - Math.exp(-dt * 7); this.ex += (this.tx - this.ex) * k; this.ey += (this.ty - this.ey) * k; yaw = Math.atan2(-x, -z) + this.ex; pitch = (gun.rocket ? lob(flat, y) ?? 0.7 : Math.atan2(y, flat)) + this.ey;
    const off = wrap(yaw - p.yaw), most = 6 * dt; p.yaw += Math.max(-most, Math.min(most, off * (1 - Math.exp(-dt * 12)))); p.pitch += (pitch - p.pitch) * (1 - Math.exp(-dt * 12));
    p.input.aim = p.gun === 'sniper' ? flat > 8 : flat > 12 && !gun.rocket;
    if (reach || (gun.reach && flat > gun.reach * 0.95)) return; if (this.seen < lv.react || Math.abs(off) > 0.05 + 0.35 / Math.max(1, flat) || flat > (gun.far ?? 40) * 1.1 || (gun.rocket && (flat < 5.5 || !p.guns.rocket.mag)) || (p.gun === 'sniper' && p.aim < 0.95 && flat > 8)) return;
    if (gun.auto) { if (this.burst > 0) { this.burst -= dt; p.input.fire = true; } else if ((this.pause -= dt) <= 0) { this.burst = rnd(0.35, 0.8); this.pause = rnd(0.25, 0.55); } } else if ((this.pause -= dt) <= 0) { p.input.fire = !p.held; this.pause = p.gun === 'pistol' ? rnd(0.24, 0.45) : rnd(0.1, 0.35); }
  }
}
