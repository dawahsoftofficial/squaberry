// Office Arena's rules: people, guns, pickups, rockets and scores. The live service runs a whole Game (match.mjs)
// and decides everything. The page runs the same steps for its own player only, so moving and firing feel
// immediate, and then corrects itself from what the service says (engine/arena/online.js).
// `on(event, data)` says what happened. A bot has `bot: true`.
import { ACT, BOT } from './data.mjs';
import { GUNS, ORDER } from './guns.mjs';
import { items as spots, spawns } from './map.mjs';
import { JUMP, LOW, TALL, canSee, castMap, castPerson, groundAt, hitNormal, moveBody } from './physics.mjs';

export const SPEED = { walk: 5, run: 7.8, crouch: 2.6 };
export const COST = { run: 17, jump: 13 }, REFILL = 24, RESPAWN = 3, REACH = 2;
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
/** How a player starts: what everyone has before anything happened to them. */
export const fresh = () => ({ vx: 0, vy: 0, vz: 0, ground: true, landed: 0, air: 0, pitch: 0, crouch: 0, aim: 0, hp: 100, stam: 100, tired: false, rest: 0, running: false, guns: { pistol: { mag: GUNS.pistol.mag, spare: Infinity } }, gun: 'pistol', cool: 0.3, reload: 0, heat: 0, want: 0, held: false, safe: 1.6, lastFoe: null, input: noInput() });

export class Game {
  /** `state`: 'wait' (walk around, no shooting), 'count' (stand still), 'play' or 'over'. */
  constructor(on) { this.on = on; this.players = []; this.items = []; this.rockets = []; this.state = 'wait'; this.t = 0; this.made = 0; this.past = null; }
  /** Puts every pickup back and takes away what was dropped. */
  layOut() { this.rockets = []; this.items = spots.map((s) => ({ ...s, n: ++this.made, ready: true, back: 0 })); }
  add(p) { Object.assign(p, { score: p.score ?? 0, outs: p.outs ?? 0, alive: false, seq: 0 }); this.players.push(p); this.spawn(p); return p; }
  remove(p) { p.alive = false; this.players = this.players.filter((q) => q !== p); }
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
    this.stepRockets(dt);
    for (const i of this.items) { if (!i.ready && !i.gone && this.t > i.back) { i.ready = true; this.on('item', { i }); } if (i.until && this.t > i.until) i.gone = true; }
    if (this.items.some((i) => i.gone)) { for (const i of this.items) if (i.gone) this.on('gone', { i }); this.items = this.items.filter((i) => !i.gone); }
  }
  /** One step of someone's own buttons (p.input): moving, aiming, reloading and firing. */
  drive(p, dt) {
    if (!p.alive) return;
    const go = this.state === 'play', i = go || this.state === 'wait' ? p.input : noInput();
    if (go && i.act) { if (i.act === ACT.reload) this.reload(p); else if (i.act === ACT.take) this.pickUp(p); else this.swap(p, ORDER[i.act - ACT.gun]); }
    if (!p.bot && go) this.walkOver(p);
    const g = GUNS[p.gun];
    p.safe = Math.max(0, p.safe - (go ? dt : 0)); p.crouch += ((i.crouch ? 1 : 0) - p.crouch) * (1 - Math.exp(-dt * 14));
    // Walking and running. Stamina drains with running and jumping, then refills.
    let mx = i.mx, mz = i.mz; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    const moving = l > 0.1, run = i.run && moving && mz > 0.2 && !p.tired && !i.crouch && !i.aim; p.running = run;
    if (run) { p.stam -= COST.run * dt; p.rest = 0.5; if (p.stam <= 0) { p.stam = 0; p.tired = true; } } else if ((p.rest -= dt) <= 0) p.stam = Math.min(100, p.stam + REFILL * dt);
    if (p.tired && p.stam > 25) p.tired = false;
    const top = (i.crouch && p.ground ? SPEED.crouch : run ? SPEED.run : SPEED.walk) * mix(1, 0.6, p.aim), s = Math.sin(p.yaw), c = Math.cos(p.yaw), k = 1 - Math.exp(-dt * (p.ground ? 12 : 3));
    p.vx += ((c * mx - s * mz) * top - p.vx) * k; p.vz += ((-s * mx - c * mz) * top - p.vz) * k;
    p.air = p.ground ? 0 : p.air + dt;
    if (i.jump && p.air < 0.1 && p.vy <= 0 && p.stam >= COST.jump) { p.vy = JUMP; p.ground = false; p.air = 1; p.stam -= COST.jump; p.rest = 0.5; this.on('jump', { p }); }
    moveBody(p, dt, tall(p)); if (p.landed > 4) this.on('land', { p, hard: p.landed });
    if (!Number.isFinite(p.x + p.y + p.z) || p.y < -1) { Object.assign(p, { x: spawns[0].x, y: 0, z: spawns[0].z, vx: 0, vy: 0, vz: 0 }); }
    // Aiming, reloading and firing.
    const sight = i.aim && !p.reload ? 1 : 0; p.aim += Math.sign(sight - p.aim) * Math.min(Math.abs(sight - p.aim), dt * (p.gun === 'sniper' ? 4.5 : 7));
    p.cool -= dt; p.heat = Math.max(0, p.heat - dt * 2.2); p.want -= dt;
    const a = p.guns[p.gun];
    if (p.reload > 0 && (p.reload -= dt) <= 0) { p.reload = 0; const n = Math.min(g.mag - a.mag, a.spare); a.mag += n; a.spare -= n; }
    if (i.fire && !p.held) p.want = 0.2; const pull = (i.fire && (g.auto || i.hold)) || p.want > 0; p.held = i.fire;
    if (go && pull && p.cool <= 0 && !p.reload) { if (a.mag > 0) this.fire(p); else if (a.spare > 0) this.reload(p); else { p.want = 0; p.cool = 0.25; this.on('empty', { p }); if (!p.bot) this.swap(p, this.bestGun(p)); } }
    if (a.mag === 0 && a.spare > 0 && !p.reload && p.cool <= 0) this.reload(p);
  }
  bestGun(p) { return ORDER.filter((k) => p.guns[k] && p.guns[k].mag + p.guns[k].spare > 0).sort((a, b) => GUNS[b].rank - GUNS[a].rank)[0]; }
  reload(p) { const a = p.guns[p.gun], g = GUNS[p.gun]; if (p.reload || a.mag >= g.mag || a.spare <= 0) return; p.reload = g.reload; this.on('reload', { p }); }
  swap(p, key) { if (!p.alive || !Object.hasOwn(p.guns, key) || p.gun === key) return; p.gun = key; p.reload = 0; p.cool = 0.32; p.heat = 0; p.aim = 0; p.want = 0; this.on('swap', { p }); }
  /** How far shots may stray right now, in radians. */
  spread(p) { const g = GUNS[p.gun], v = Math.min(1, Math.hypot(p.vx, p.vz) / SPEED.run); return (mix(g.spread, g.aimed, p.aim) + p.heat * 0.022) * (1 + v * 0.8 + (p.ground ? 0 : 0.8)) * mix(1, 0.7, p.crouch) + (p.gun === 'sniper' ? 0.012 * p.aim * (v + (p.ground ? 0 : 1)) : 0); }
  /** Where someone was when the shooter saw them (match.mjs fills in `past` for people). */
  seen(q) { return this.past ? this.past(q) : q; }
  fire(p) {
    const g = GUNS[p.gun], a = p.guns[p.gun], roll = p.bot ? Math.random : dice(p.seq); a.mag--; p.cool = g.gap; p.want = 0; p.safe = 0; const wide = this.spread(p); if (g.auto) p.heat = Math.min(1, p.heat + 0.13);
    const o = { x: p.x, y: p.y + eyes(p), z: p.z }, f = facing(p), rays = [];
    const stray = () => { const r = wide * Math.sqrt(roll()), t = roll() * 6.283, yaw = p.yaw + Math.cos(t) * r / Math.max(0.3, Math.cos(p.pitch)), pitch = p.pitch + Math.sin(t) * r, c = Math.cos(pitch); return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c }; };
    if (g.splash) { const d = stray(); this.launch({ p, x: o.x + d.x * 0.5, y: o.y - 0.08 + d.y * 0.5, z: o.z + d.z * 0.5, dx: d.x, dy: d.y, dz: d.z, life: 3 }); }
    const hurt = new Map(), foes = this.players.filter((q) => q !== p && q.alive).map((q) => [q, this.seen(q)]);
    for (let n = 0; n < g.pellets; n++) {
      const d = stray(); let t = castMap(o.x, o.y, o.z, d.x, d.y, d.z, 90), who = null, head = false; const normal = { ...hitNormal };
      for (const [q, at] of foes) { const h = castPerson(at, tall(at), o.x, o.y, o.z, d.x, d.y, d.z, t); if (h) { t = h.t; who = q; head = h.head; } }
      rays.push({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, normal, who, sky: t >= 90 });
      if (who) { const k = t <= g.near ? 1 : t >= g.far ? g.low : mix(1, g.low, (t - g.near) / (g.far - g.near)), h = hurt.get(who) ?? { dmg: 0, head: false }; h.dmg += g.dmg * k * (head ? 1.6 : 1); h.head ||= head; hurt.set(who, h); }
    }
    this.on('fire', { p, gun: p.gun, rays, f });
    for (const [q, h] of hurt) this.hurt(q, h.dmg, p, p.gun, h.head);
  }
  launch(r) { r.n = ++this.made; this.rockets.push(r); }
  stepRockets(dt) {
    for (const r of this.rockets) {
      const go = GUNS.rocket.speed * dt; let t = castMap(r.x, r.y, r.z, r.dx, r.dy, r.dz, go), hit = t < go;
      for (const q of this.players) { if (q === r.p || !q.alive) continue; const h = castPerson(q, tall(q), r.x, r.y, r.z, r.dx, r.dy, r.dz, t, 0.12); if (h) { t = h.t; hit = true; r.hit = q; } }
      r.x += r.dx * t; r.y += r.dy * t; r.z += r.dz * t; r.life -= dt;
      if (hit || r.life <= 0) { r.dead = true; r.x -= r.dx * 0.08; r.y -= r.dy * 0.08; r.z -= r.dz * 0.08; this.explode(r); }
    }
    this.rockets = this.rockets.filter((r) => !r.dead);
  }
  explode(r) {
    const { splash, dmg } = GUNS.rocket; this.on('boom', { r });
    for (const q of this.players) {
      if (!q.alive) continue; const mid = q.y + tall(q) * 0.5, x = q.x - r.x, y = mid - r.y, z = q.z - r.z, d = Math.hypot(x, y, z); if (d > splash) continue;
      if (q !== r.hit && !canSee(r, { x: q.x, y: mid, z: q.z }) && !canSee(r, { x: q.x, y: q.y + tall(q) - 0.1, z: q.z })) continue;
      const k = q === r.hit ? 1 : 1 - (Math.max(0, d - 0.8) / splash) * 0.85, n = Math.max(0.6, d); q.vx += x / n * 9 * k; q.vz += z / n * 9 * k; q.vy = Math.max(q.vy, 0) + 6 * k; q.ground = false; q.air = 1;
      this.hurt(q, dmg * k * (q === r.p ? 0.4 : 1), r.p, 'rocket', false);
    }
  }
  hurt(q, dmg, by, gun, head) {
    if (!q.alive || q.safe > 0 || this.state !== 'play') return; if (!q.bot && by.bot) dmg *= BOT.hurt;
    q.hp -= dmg; if (by !== q) { q.lastFoe = by; q.lastHurt = this.t; } this.on('hurt', { q, by, dmg, head });
    if (q.hp <= 0) this.knockOut(q, by, gun);
  }
  knockOut(q, by, gun) {
    q.hp = 0; q.alive = false; q.outs++; q.wait = RESPAWN; if (by !== q) by.score++;
    // They always leave something better than the pistol: their best gun, or a surprise.
    const best = ORDER.filter((k) => q.guns[k] && GUNS[k].rank).sort((a, b) => GUNS[b].rank - GUNS[a].rank)[0] ?? (Math.random() < 0.5 ? 'shotgun' : 'smg');
    const y = groundAt(q.x, q.z, q.y + 0.3), i = { n: ++this.made, kind: 'gun', gun: best, x: q.x, y, z: q.z, ready: true, until: this.t + 22, drop: true }; this.items.push(i); this.on('drop', { i });
    this.on('out', { q, by, gun, left: best });
  }
  /** The pickup someone could take from where they stand. */
  near(p) { let best = null, bd = REACH; for (const i of this.items) { if (!i.ready || Math.abs(i.y - p.y) > 1.3) continue; const d = Math.hypot(i.x - p.x, i.z - p.z); if (d < bd) { bd = d; best = i; } } return best; }
  /** Why a pickup would be no use right now, or '' if it can be taken. */
  useless(p, i) {
    if (i.kind === 'health') return p.hp >= 100 ? 'Health is full' : '';
    const full = (k) => p.guns[k].spare >= GUNS[k].mag * 4 + 2;
    if (i.kind === 'gun') return p.guns[i.gun] && full(i.gun) ? 'Ammo is full' : '';
    const own = ORDER.filter((k) => k !== 'pistol' && p.guns[k]); return !own.length ? 'Find a bigger gun first' : own.every(full) ? 'Ammo is full' : '';
  }
  pickUp(p, stepping = false) {
    const i = this.near(p); if (!p.alive || !i || this.useless(p, i) || this.state !== 'play') return;
    const add = (k, n) => { p.guns[k].spare = Math.min(GUNS[k].mag * 4 + 2, p.guns[k].spare + n); };
    if (i.kind === 'health') p.hp = Math.min(100, p.hp + 50);
    else if (i.kind === 'ammo') { for (const k of ORDER) if (k !== 'pistol' && p.guns[k]) add(k, k === 'rocket' ? 2 : GUNS[k].mag); }
    else {
      const had = p.guns[i.gun]; if (had) add(i.gun, i.gun === 'rocket' ? 2 : GUNS[i.gun].mag); else p.guns[i.gun] = { mag: GUNS[i.gun].mag, spare: GUNS[i.gun].spare };
      if (p.bot ? GUNS[i.gun].rank >= GUNS[p.gun].rank : !(stepping && had)) this.swap(p, i.gun); // the gun you pick up is the gun you hold
    }
    if (i.drop) i.gone = true; i.ready = false; i.back = this.t + (i.every ?? 0); this.on('pick', { p, i });
  }
  /** Walking right over something useful takes it, without pressing anything. */
  walkOver(p) { const i = this.near(p); if (!i || Math.hypot(i.x - p.x, i.z - p.z) > 0.7 || (i.kind === 'gun' && p.guns[i.gun] && p.guns[i.gun].spare >= GUNS[i.gun].mag * 2)) return; this.pickUp(p, true); }
  ranking() { return [...this.players].sort((a, b) => b.score - a.score || a.outs - b.outs || (a.seat ?? 0) - (b.seat ?? 0)); }
}
