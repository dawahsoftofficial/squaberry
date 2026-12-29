// Office Arena's rules: people, guns, pickups, rockets, barrels and scores. The live service runs a whole Game (match.mjs)
// and decides everything. The page runs the same steps for its own player only, so moving and firing feel
// immediate, and then corrects itself from what the service says (engine/arena/online.js).
// `on(event, data)` says what happened. A bot has `bot: true`.
import { ACT, levelOf } from './data.mjs';
import { BLAST, DROP, GUNS, ORDER } from './guns.mjs';
import { Crowd, highOf } from './crowd.mjs';
import { barrels as drums, doors, items as spots, ladders, place, spawns } from './map.mjs';
import { GRAVITY, JUMP, LOW, TALL, canSee, castMap, castPerson, groundAt, hitNormal, isFree, moveBody, STEP } from './physics.mjs';

export const SPEED = { walk: 5, run: 7.8, crouch: 2.6 };
export const COST = { run: 17 }, REFILL = 24, RESPAWN = 3, REACH = 2, CLIMB = 3.4;
const LEFT = 26;     // dropped things lying about at once, before the oldest go
const CHAIN = 4.5;   // seconds between kills for a double, triple and so on
const BURN = 2.4;    // seconds you stay alight
export const rnd = (a, b) => a + Math.random() * (b - a);
const mix = (a, b, k) => a + (b - a) * k;
export const tall = (p) => mix(TALL, LOW, p.crouch), eyes = (p) => tall(p) - 0.17;
/** Which way to face when starting: towards the middle, or the nearest direction that isn't blocked close by. */
function openView(s) {
  const y = groundAt(s.x, s.z, 0.5) + 1.5; let best = 0, far = -1;
  for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) { const a = Math.atan2(s.x, s.z) + off, d = Math.min(...[-0.14, 0, 0.14].map((k) => castMap(s.x, y, s.z, -Math.sin(a + k), 0, -Math.cos(a + k), 9))); if (d > far + 0.1) { far = d; best = a; } if (d >= 8.9) break; }
  return best;
}
export const facing = (p) => { const c = Math.cos(p.pitch); return { x: -Math.sin(p.yaw) * c, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * c }; };
export const noInput = () => ({ mx: 0, mz: 0, run: false, jump: false, crouch: false, fire: false, aim: false, hold: false, act: 0 });
/** Repeatable dice for one step, so the page draws a shot going exactly where the service sends it. */
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const full = (k) => ({ mag: GUNS[k].mag, spare: GUNS[k].spare, wait: 0 });
/** The one gun someone carries besides the knife. */
export const carried = (p) => ORDER.find((k) => k !== 'knife' && p.guns[k]) ?? 'knife';
/** The ladder someone is close enough to hold. */
const ladderAt = (p) => ladders.find((l) => { const dx = p.x - l.x, dz = p.z - l.z, out = dx * l.nx + dz * l.nz; return out > -0.2 && out < 0.75 && Math.abs(dx * l.nz - dz * l.nx) < 0.5 && p.y >= l.y0 - 0.3 && p.y < l.y1 + 0.05; });
/** How a player starts: what everyone has before anything happened to them. */
export const fresh = () => ({ vx: 0, vy: 0, vz: 0, ground: true, landed: 0, air: 0, pitch: 0, crouch: 0, aim: 0, hp: 100, stam: 100, tired: false, rest: 0, running: false, climb: false, hop: false, boots: false, twice: false, grab: false, burn: 0, guns: { knife: full('knife'), pistol: full('pistol') }, gun: 'pistol', cool: 0.3, reload: 0, heat: 0, want: 0, held: false, safe: 1.6, lastFoe: null, input: noInput() });

export class Game {
  /** `state`: 'wait' (walk around, no shooting), 'count' (stand still), 'play' or 'over'. */
  constructor(on) { this.on = on; this.players = []; this.items = []; this.rockets = []; this.barrels = []; this.state = 'wait'; this.t = 0; this.made = 0; this.past = null; this.crowd = new Crowd(this); this.doors = []; }
  /** Puts everything back where it starts. What's picked up during a round is gone until the next one. */
  layOut() { this.tvOff = new Set(); this.rockets = []; this.items = spots.map((s) => ({ ...s, y: s.y ?? groundAt(s.x, s.z, 0.5), n: ++this.made })); this.barrels = drums.map((b, n) => { b.solid.off = false; return { n, x: b.x, y: b.y, z: b.z, solid: b.solid, hp: 40, lit: 0, gone: false, by: null }; }); this.crowd.layOut(); this.doors = doors.map((d, n) => { d.solid.off = false; return { ...d, n, open: false }; }); }
  add(p) { Object.assign(p, { score: p.score ?? 0, outs: p.outs ?? 0, alive: false, seq: 0 }); this.players.push(p); this.spawn(p); return p; }
  remove(p) { if (p.alive && this.state === 'play') this.spill(p); p.alive = false; this.players = this.players.filter((q) => q !== p); }
  spawn(p) {
    const foes = this.players.filter((q) => q !== p && q.alive);
    const list = spawns.map((s) => ({ s, d: Math.min(40, ...foes.map((q) => Math.hypot(q.x - s.x, q.z - s.z) - (canSee({ x: s.x, y: 1.4, z: s.z }, { x: q.x, y: q.y + 1.4, z: q.z }) ? 9 : 0))) })).sort((a, b) => b.d - a.d);
    const { s } = list[Math.floor(Math.random() * Math.min(3, list.length))];
    Object.assign(p, fresh(), { x: s.x, z: s.z, y: groundAt(s.x, s.z, 0.5), yaw: openView(s), alive: true });
    this.on('spawn', { p });
  }
  /** Moves on everything that isn't a person pressing buttons: bots, rockets, pickups and people waiting to come back. */
  step(dt) {
    this.t += dt;
    for (const p of this.players) if (!p.alive) { p.wait -= dt; if (p.wait <= 0 && this.state !== 'over') this.spawn(p); } else if (p.bot) this.drive(p, dt);
    for (const p of this.players) if (p.alive && p.burn > 0) { const was = Math.ceil(p.burn * 4); p.burn -= dt; if (Math.ceil(p.burn * 4) < was) this.hurt(p, 2.5, p.burnBy ?? p, 'flame', false, true); }
    this.stepRockets(dt); this.crowd.step(dt); for (const d of this.doors) if (!d.open && this.players.some((p) => p.bot && p.alive && this.byDoor(p, d, 1.2))) this.openDoor(d, true);
    for (const b of this.barrels) if (b.lit > 0 && (b.lit -= dt) <= 0) { b.gone = true; b.solid.off = true; this.on('burst', { b }); this.explode({ x: b.x, y: b.y + 0.5, z: b.z }, BLAST.barrel, b.by, 'barrel'); }
  }
  /** One step of someone's own buttons (p.input): moving, aiming, reloading and firing. */
  drive(p, dt) {
    if (!p.alive) return;
    const go = this.state === 'play' || this.state === 'wait', i = go ? p.input : noInput(); // before the round starts you can try everything, but nobody gets hurt
    if (go && i.act) { if (i.act === ACT.reload) this.reload(p); else if (i.act === ACT.take) this.pickUp(p); else if (i.act === ACT.door) this.useDoor(p); else this.swap(p, ORDER[i.act - ACT.gun]); }
    if (!p.bot && go) this.walkOver(p);
    const g = GUNS[p.gun], slow = p.guns.rocket;
    if (slow?.wait > 0 && (slow.wait -= dt) <= 0) { slow.wait = 0; slow.mag = 1; this.on('loaded', { p }); }
    p.safe = Math.max(0, p.safe - (go ? dt : 0)); p.crouch += ((i.crouch ? 1 : 0) - p.crouch) * (1 - Math.exp(-dt * 14));
    // Walking and running. Running drains stamina, then it refills. Jumping never needs any.
    let mx = i.mx, mz = i.mz; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    const moving = l > 0.1, run = i.run && moving && mz > 0.2 && !p.tired && !i.crouch && !i.aim; p.running = run;
    if (run) { p.stam -= COST.run * dt; p.rest = 0.5; if (p.stam <= 0) { p.stam = 0; p.tired = true; } } else if ((p.rest -= dt) <= 0) p.stam = Math.min(100, p.stam + REFILL * dt);
    if (p.tired && p.stam > 25) p.tired = false;
    const top = (i.crouch && p.ground ? SPEED.crouch : run ? SPEED.run : SPEED.walk) * mix(1, 0.6, p.aim), s = Math.sin(p.yaw), c = Math.cos(p.yaw), k = 1 - Math.exp(-dt * (p.ground ? 12 : 3));
    const wx = c * mx - s * mz, wz = -s * mx - c * mz; p.vx += (wx * top - p.vx) * k; p.vz += (wz * top - p.vz) * k;
    p.air = p.ground ? 0 : p.air + dt;
    if (!this.climb(p, dt, wx, wz, i.jump && !p.hop) && i.jump && p.air < 0.1 && p.vy <= 0) { p.vy = JUMP; p.ground = false; p.air = 1; this.on('jump', { p }); }
    // Jump boots: once more, in the air, with a fresh press.
    else if (p.boots && !p.twice && !p.climb && i.jump && !p.hop && p.air > 0.05) { p.vy = JUMP * 1.12; p.twice = true; p.air = 1; this.on('jump', { p, twice: true }); }
    p.hop = i.jump;
    this.meet(p); moveBody(p, dt, tall(p)); if (p.ground || p.climb) p.twice = p.grab = false; else if (!p.grab && l > 0.1 && p.vy < 3) this.pullUp(p, wx, wz); if (p.landed > 4) this.on('land', { p, hard: p.landed });
    if (!Number.isFinite(p.x + p.y + p.z) || p.y < -1) { Object.assign(p, { x: spawns[0].x, y: 0, z: spawns[0].z, vx: 0, vy: 0, vz: 0 }); }
    // Aiming, reloading and firing.
    const sight = i.aim && !p.reload ? 1 : 0; p.aim += Math.sign(sight - p.aim) * Math.min(Math.abs(sight - p.aim), dt * (p.gun === 'sniper' ? 4.5 : 7));
    p.cool -= dt; p.heat = Math.max(0, p.heat - dt * 2.2); p.want -= dt;
    const a = p.guns[p.gun];
    if (p.reload > 0 && (p.reload -= dt) <= 0) { p.reload = 0; const n = Math.min(g.mag - a.mag, a.spare); a.mag += n; a.spare -= n; }
    if (i.fire && !p.held) p.want = 0.2; const pull = (i.fire && (g.auto || i.hold)) || p.want > 0; p.held = i.fire;
    if (go && pull && p.cool <= 0 && !p.reload) { if (a.mag > 0) this.fire(p); else if (a.spare > 0 && !g.rocket) this.reload(p); else { p.want = 0; p.cool = 0.3; this.on('empty', { p }); if (!p.bot && !g.rocket) this.swap(p, 'knife'); } }
    if (a.mag === 0 && a.spare > 0 && !p.reload && p.cool <= 0) this.reload(p);
  }
  /** Someone in your way stops you, instead of letting you slide around them. Only those who walk about need pushing off: the others are solid themselves (maps/bazaar.mjs). */
  meet(p) {
    const v = Math.hypot(p.vx, p.vz); if (v < 0.01) return;
    for (const f of this.crowd.list) {
      const x = f.x - p.x, z = f.z - p.z; if (f.down || f.gone || Math.abs(x) > 0.72 || Math.abs(z) > 0.72 || Math.abs(f.y - p.y) > 1) continue;
      const d = Math.hypot(x, z) || 1, into = (p.vx * x + p.vz * z) / d; if (into > v * 0.75) { p.vx = p.vz = 0; return; } if (f.moves && into > 0 && d < 0.68) { p.vx -= into * x / d; p.vz -= into * z / d; }
    }
  }
  /* Doors: anyone can open or shut one they stand by, unless somebody is in the way. */
  byDoor(p, d, far = 1.9) { return Math.abs(p.y - d.y) < 1 && Math.hypot(p.x - d.x, p.z - d.z) < far; }
  doorBy(p) { return this.doors.find((d) => this.byDoor(p, d)); }
  useDoor(p) { const d = this.doorBy(p); if (d) this.openDoor(d, !d.open); }
  openDoor(d, open) { if (!open && this.players.some((q) => q.alive && this.byDoor(q, d, 0.75))) return; d.open = open; d.solid.off = open; this.on('door', { d }); }
  /** Ladders: walk into one to climb, back to come down, jump to let go. True while holding on. */
  climb(p, dt, wx, wz, leap) {
    const l = ladderAt(p); if (!l) { p.climb = false; return false; } const into = -(wx * l.nx + wz * l.nz), looking = Math.sin(p.yaw) * l.nx + Math.cos(p.yaw) * l.nz;
    if (!p.climb) { if (into < 0.35) return false; p.climb = true; } else if (leap) { p.climb = false; p.vx = l.nx * 3.5; p.vz = l.nz * 3.5; p.vy = JUMP * 0.6; p.air = 1; this.on('jump', { p }); return true; } else if (into < -0.35 && (p.ground || looking < 0.2)) { p.climb = false; return false; }
    const up = into > 0.35 ? 1 : into < -0.35 ? -1 : 0, off = (p.x - l.x) * l.nz - (p.z - l.z) * l.nx; p.vy = up * CLIMB + GRAVITY * dt; const pull = (p.x - l.x) * l.nx + (p.z - l.z) * l.nz > 0.36 || p.y > l.y1 - 0.3 ? 1.8 : 0; p.vx = -l.nx * pull - l.nz * off * 5; p.vz = -l.nz * pull + l.nx * off * 5; p.ground = false; p.air = 0.2; return true;
  }
  /** Jumping at something just out of reach (a ledge, an awning, a wall) pulls you up onto it, once a jump. */
  pullUp(p, wx, wz) {
    const n = Math.hypot(wx, wz) || 1; let top = 0; for (const far of [0.6, 0.42, 0.26]) { const x = p.x + wx / n * far, z = p.z + wz / n * far, y = groundAt(x, z, p.y + 1.1, 0.18); if (y > p.y + 0.25 && isFree(x, z, y, 0.28, STEP, 1.5) && isFree(p.x, p.z, y, 0.28, STEP, 1.5)) { top = y; break; } } if (!top) return;
    p.vy = Math.max(p.vy, Math.sqrt(2 * GRAVITY * (top - p.y + 0.12))); p.grab = true; this.on('jump', { p });
  }
  reload(p) { const a = p.guns[p.gun], g = GUNS[p.gun]; if (p.reload || !g.reload || a.mag >= g.mag || a.spare <= 0) return; p.reload = g.reload; this.on('reload', { p }); }
  swap(p, key) { if (!p.alive || !Object.hasOwn(p.guns, key) || p.gun === key) return; p.gun = key; p.reload = 0; p.cool = key === 'knife' ? 0.15 : 0.32; p.heat = 0; p.aim = 0; p.want = 0; this.on('swap', { p }); }
  /** How far shots may stray right now, in radians. */
  spread(p) { const g = GUNS[p.gun], v = Math.min(1, Math.hypot(p.vx, p.vz) / SPEED.run); return (mix(g.spread, g.aimed, p.aim) + p.heat * 0.022) * (1 + v * 0.8 + (p.ground ? 0 : 0.8)) * mix(1, 0.7, p.crouch) + (p.gun === 'sniper' ? 0.012 * p.aim * (v + (p.ground ? 0 : 1)) : 0); }
  /** Where someone was when the shooter saw them (match.mjs fills in `past` for people). */
  seen(q) { return this.past ? this.past(q) : q; }
  fire(p) {
    const g = GUNS[p.gun], a = p.guns[p.gun], roll = p.bot ? Math.random : dice(p.seq); if (!g.melee) a.mag--; if (g.wait) a.wait = g.wait; p.cool = g.gap; p.want = 0; p.safe = 0; const wide = this.spread(p); if (g.auto) p.heat = Math.min(1, p.heat + 0.13);
    const o = { x: p.x, y: p.y + eyes(p), z: p.z }, f = facing(p), rays = [];
    const stray = () => { const r = wide * Math.sqrt(roll()), t = roll() * 6.283, yaw = p.yaw + Math.cos(t) * r / Math.max(0.3, Math.cos(p.pitch)), pitch = p.pitch + Math.sin(t) * r, c = Math.cos(pitch); return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c }; };
    if (g.rocket) this.launch({ p, x: o.x + f.x * 0.5, y: o.y + f.y * 0.5, z: o.z + f.z * 0.5, vx: f.x * g.speed, vy: f.y * g.speed, vz: f.z * g.speed, life: 7 });
    const hurt = new Map(), foes = this.players.filter((q) => q !== p && q.alive).map((q) => [q, this.seen(q)]), struck = new Map(), locals = this.crowd.up.map((f) => (f.moves ? { ...f, ...this.seen(f), of: f } : f));
    for (let n = 0; n < g.pellets; n++) {
      const d = stray(); let t = castMap(o.x, o.y, o.z, d.x, d.y, d.z, 90), who = null, head = false; const normal = { x: hitNormal.x, y: hitNormal.y, z: hitNormal.z }, solid = hitNormal.solid;
      for (const [q, at] of foes) { const h = castPerson(at, tall(at), o.x, o.y, o.z, d.x, d.y, d.z, t); if (h) { t = h.t; who = q; head = h.head; } }
      let local = null; for (const f of locals) { const h = castPerson(f, highOf(f), o.x, o.y, o.z, d.x, d.y, d.z, t); if (h) { t = h.t; local = f; head = h.head; who = null; } } if (local) struck.set(local, (struck.get(local) ?? 0) + g.dmg * (head ? 1.6 : 1));
      rays.push({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, normal, who: who ?? local, sky: t >= 90, target: who || local ? undefined : solid?.target }); if (!who && !local && solid?.barrel !== undefined) this.hitBarrel(solid.barrel, g.dmg, p); if (!who && !local) this.hitTv(rays[n], p);
      if (who) { const k = t <= g.near ? 1 : t >= g.far ? g.low : mix(1, g.low, (t - g.near) / (g.far - g.near)), h = hurt.get(who) ?? { dmg: 0, head: false }; h.dmg += g.dmg * k * (head ? 1.6 : 1); h.head ||= head; hurt.set(who, h); }
    }
    // Knife and flames: everyone close enough in front, not through walls.
    if (g.reach) {
      const wall = castMap(o.x, o.y, o.z, f.x, f.y, f.z, g.reach), normal = { ...hitNormal }, fat = g.flame ? 0.42 : 0.22; let who = null, near = wall; if (wall < g.reach && hitNormal.solid?.barrel !== undefined) this.hitBarrel(hitNormal.solid.barrel, g.flame ? 9 : 5, p);
      for (const [q, at] of foes) { const h = castPerson(at, tall(at), o.x, o.y, o.z, f.x, f.y, f.z, wall + 0.2, fat); if (!h || (g.melee && who && h.t > near)) continue; if (g.melee) hurt.clear(); who = q; near = h.t; const back = g.melee && Math.cos(q.yaw - p.yaw) > 0.55; hurt.set(q, { dmg: back ? g.behind : g.dmg * (h.t <= g.near ? 1 : mix(1, g.low, Math.min(1, (h.t - g.near) / (g.far - g.near)))), head: back }); }
      for (const l of locals) { const h = castPerson(l, highOf(l), o.x, o.y, o.z, f.x, f.y, f.z, wall + 0.2, fat); if (!h || (g.melee && who && h.t > near)) continue; if (g.melee) { hurt.clear(); struck.clear(); } who = l; near = h.t; struck.set(l, g.dmg); }
      rays.push({ x: o.x + f.x * near, y: o.y + f.y * near, z: o.z + f.z * near, normal, who, sky: !who && wall >= g.reach }); if (!who) this.hitTv(rays.at(-1), p);
    }
    this.on('fire', { p, gun: p.gun, rays, f });
    for (const [q, h] of hurt) this.hurt(q, h.dmg, p, p.gun, h.head); for (const [l, dmg] of struck) this.hurtLocal(l.of ?? l, dmg, p); if (!g.melee) this.alarm(p.x, p.z);
  }
  hurtLocal(f, dmg, by) { this.crowd.hurt(f, dmg, by); }
  alarm(x, z) { this.crowd.alarm(x, z); }
  launch(r) { r.n = ++this.made; this.rockets.push(r); }
  stepRockets(dt) {
    for (const r of this.rockets) {
      r.vy -= DROP * dt; const v = Math.hypot(r.vx, r.vy, r.vz), dx = r.vx / v, dy = r.vy / v, dz = r.vz / v, go = v * dt; let t = castMap(r.x, r.y, r.z, dx, dy, dz, go), hit = t < go, direct = null;
      for (const q of this.players) { if (q === r.p || !q.alive) continue; const h = castPerson(q, tall(q), r.x, r.y, r.z, dx, dy, dz, t, 0.12); if (h) { t = h.t; hit = true; direct = q; } }
      for (const f of this.crowd.up) { const h = castPerson(f, highOf(f), r.x, r.y, r.z, dx, dy, dz, t, 0.12); if (h) { t = h.t; hit = true; } }
      r.x += dx * t; r.y += dy * t; r.z += dz * t; r.life -= dt;
      if (hit || r.life <= 0 || r.y < -1) { r.dead = true; r.x -= dx * 0.1; r.y -= dy * 0.1; r.z -= dz * 0.1; this.on('boom', { r }); this.explode(r, BLAST.rocket, r.p, 'rocket', direct); }
    }
    this.rockets = this.rockets.filter((r) => !r.dead);
  }
  /** A shot on a television's glass breaks it until the match ends or somebody has it mended. `tvOff` holds the numbers of the
   *  broken ones in `place.tvs`. Only the service decides: on a page `tvOff` isn't set. */
  hitTv(at, by, near = 0) { if (!this.tvOff || !['play', 'wait'].includes(this.state)) return; for (const [n, t] of (place.tvs ?? []).entries()) { if (this.tvOff.has(n)) continue; const flat = t.side === 'n' || t.side === 's', side = Math.abs(flat ? at.x - t.x : at.z - t.z), deep = Math.abs(flat ? at.z - t.z : at.x - t.x); if (side < t.w / 2 + near && Math.abs(at.y - t.y) < t.h / 2 + near && deep < 0.14 + near) { this.tvOff.add(n); this.on('tv', { n, by }); } } }
  /** The broken screens work again. */
  mendTvs() { if (!this.tvOff?.size) return; this.tvOff.clear(); this.on('mend', {}); }
  /** Shots wear a barrel down; then it catches fire, and bursts a moment later. */
  hitBarrel(n, dmg, by) { const b = this.barrels[n]; if (!b || b.gone || b.lit) return; b.hp -= dmg; if (b.hp <= 0) this.light(b, by, rnd(0.9, 1.4)); }
  light(b, by, fuse) { b.lit = b.lit ? Math.min(b.lit, fuse) : fuse; b.by ??= by; this.on('lit', { b }); }
  explode(at, { splash, sure, dmg, low }, by, gun, direct = null) {
    this.alarm(at.x, at.z); this.hitTv(at, by, 1.2); for (const f of this.crowd.up) { const d = Math.hypot(f.x - at.x, Math.max(0, Math.abs(f.y + 0.7 - at.y) - 0.6), f.z - at.z); if (d < splash && canSee(at, { x: f.x, y: f.y + 0.8, z: f.z })) this.hurtLocal(f, d <= sure ? dmg : mix(dmg, low, (d - sure) / (splash - sure)), by); }
    for (const b of this.barrels) if (!b.gone && Math.hypot(b.x - at.x, b.y + 0.4 - at.y, b.z - at.z) < splash * 0.75) this.light(b, by, rnd(0.12, 0.4));
    for (const q of this.players) {
      if (!q.alive) continue; const h = tall(q), mid = q.y + h * 0.5, x = q.x - at.x, y = mid - at.y, z = q.z - at.z, d = Math.hypot(x, Math.max(0, Math.abs(y) - h * 0.4), z); if (d > splash) continue;
      if (q !== direct && ![0.5, 0.94, 0.12].some((k) => canSee(at, { x: q.x, y: q.y + h * k, z: q.z }))) continue; // something solid in between saves you
      const k = q === direct || d <= sure ? 1 : 1 - (d - sure) / (splash - sure), n = Math.max(0.6, Math.hypot(x, y, z)); q.vx += x / n * 9 * (0.3 + k * 0.7); q.vz += z / n * 9 * (0.3 + k * 0.7); q.vy = Math.max(q.vy, 0) + 2 + 4 * k; q.ground = false; q.climb = false; q.air = 1;
      this.hurt(q, k === 1 ? dmg : mix(low, dmg * 0.7, k), by ?? q, gun, false);
    }
  }
  /** Before the round only a bursting barrel hurts, and nothing counts. */
  hurt(q, dmg, by, gun, head, still = false) {
    if (!q.alive || q.safe > 0 || (this.state !== 'play' && !(this.state === 'wait' && gun === 'barrel'))) return; if (!q.bot && by.bot) dmg *= levelOf(this.level).hurt;
    if (gun === 'flame' && !still) { q.burn = BURN; q.burnBy = by; }
    q.hp -= dmg; if (by !== q) { q.lastFoe = by; q.lastHurt = this.t; } this.on('hurt', { q, by, dmg, head });
    if (q.hp <= 0) this.knockOut(q, by, gun);
  }
  knockOut(q, by, gun) {
    const ended = q.spree >= 3 ? q.spree : 0; q.hp = 0; q.alive = false; q.wait = RESPAWN; q.spree = 0; const counts = this.state === 'play'; if (counts) q.outs++;
    if (by !== q && counts) { by.score++; by.spree = by.alive ? (by.spree ?? 0) + 1 : 0; by.chain = this.t - (by.lastOut ?? -99) < CHAIN ? by.chain + 1 : 1; by.lastOut = this.t; }
    this.spill(q); this.on('out', { q, by, gun, multi: by === q || !counts ? 0 : by.chain, spree: by === q || !counts ? 0 : by.spree, ended });
  }
  /** Everything someone was carrying falls around them. */
  spill(q) {
    const k = carried(q), left = [k === 'knife' ? null : { kind: 'gun', gun: k, ...q.guns[k] }, { kind: 'ammo' }, { kind: 'health' }, q.boots ? { kind: 'boots' } : null].filter(Boolean), turn = q.yaw ?? 0;
    left.forEach((i, n) => { const a = turn + n * 6.283 / left.length, x = -Math.sin(a), z = -Math.cos(a), d = Math.max(0, Math.min(0.85, castMap(q.x, q.y + 0.5, q.z, x, 0, z, 1.2) - 0.35)); this.drop(i, q.x + x * d, q.z + z * d, q.y + 0.4); });
  }
  drop(i, x, z, from) {
    const it = { ...i, n: ++this.made, x, z, y: groundAt(x, z, from, 0.1), drop: true }; this.items.push(it); this.on('drop', { i: it });
    const lying = this.items.filter((o) => o.drop && o.gun !== 'rocket' && o.kind !== 'boots'); if (lying.length > LEFT) this.take(lying.find((o) => o.gun === 'pistol') ?? lying[0]);
  }
  take(i, p = null) { this.items = this.items.filter((o) => o !== i); this.on('gone', { i, p }); }
  /** The pickup someone could take from where they stand: close by, and rather the one they look at. */
  near(p) { let best = null, bd = REACH; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); for (const i of this.items) { if (Math.abs(i.y - p.y) > 1.3) continue; const x = i.x - p.x, z = i.z - p.z, d = Math.hypot(x, z); if (d > REACH) continue; const s = d > 0.05 ? d - 0.7 * (x * fx + z * fz) / d : d; if (s < bd) { bd = s; best = i; } } return best; }
  /** Why a pickup would be no use right now, or '' if it can be taken. */
  useless(p, i) {
    if (i.kind === 'health') return p.hp >= 100 ? 'Health is full' : ''; if (i.kind === 'boots') return p.boots ? 'You’re wearing some' : ''; const k = carried(p), a = p.guns[k], most = GUNS[k].mag * 4 + 2;
    if (i.kind === 'gun' && i.gun !== k) return ''; if (k === 'knife') return 'Find a gun first';
    if (a.spare === Infinity) return i.kind === 'gun' ? 'You already have one' : `The ${GUNS[k].name.toLowerCase()} never runs out`; return a.spare >= most ? 'Ammo is full' : '';
  }
  pickUp(p, stepping = false) {
    const i = this.near(p); if (!p.alive || !i || this.useless(p, i) || (this.state !== 'play' && this.state !== 'wait')) return; const k = carried(p), a = p.guns[k];
    if (i.kind === 'health') p.hp = Math.min(100, p.hp + 50);
    else if (i.kind === 'boots') p.boots = true;
    else if (i.kind === 'ammo' || i.gun === k) a.spare = Math.min(GUNS[k].mag * 4 + 2, a.spare + (i.kind === 'ammo' ? GUNS[k].mag : (i.mag ?? GUNS[k].mag) + (i.spare ?? GUNS[k].spare)));
    else { // one gun at a time: the old one stays behind
      if (stepping) return; delete p.guns[k]; const g = GUNS[i.gun]; p.guns[i.gun] = { mag: i.mag ?? g.mag, spare: i.spare ?? g.spare, wait: i.wait ?? 0 }; if (k !== 'knife') this.drop({ kind: 'gun', gun: k, ...a }, i.x, i.z, p.y + 0.4); p.gun = null; this.swap(p, i.gun);
    }
    this.on('pick', { p, i }); this.take(i, p);
  }
  /** Walking over health, ammo or jump boots you need takes them. Guns wait for you to choose. */
  walkOver(p) { const i = this.near(p); if (!i || Math.hypot(i.x - p.x, i.z - p.z) > 0.7 || (i.kind === 'gun' && i.gun !== carried(p))) return; this.pickUp(p, true); }
  ranking() { return [...this.players].sort((a, b) => b.score - a.score || a.outs - b.outs || (a.seat ?? 0) - (b.seat ?? 0)); }
}
