// The page's side of a live match (the service's side is lib/office-live/arena/match.mjs). Your own player moves
// here at once, with the same rules, and is put right from what the service says: its answer for the last step it
// has seen, plus the steps still on their way. Everyone else is drawn a moment in the past, between two known
// places, and what happened to them waits for that moment too.
import { ACT, packStep, readOwn, STEP } from '@/lib/office-live/arena/data.mjs';
import { DROP, ORDER } from '@/lib/office-live/arena/guns.mjs';
import { barrels, doors } from '@/lib/office-live/arena/map.mjs';
import { castMap } from '@/lib/office-live/arena/physics.mjs';
import { fresh, Game, noInput, RESPAWN } from '@/lib/office-live/arena/rules.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const seconds = () => performance.now() / 1000;

/** Your own player's rules: pickups are left to the service, and rockets are only for show. */
class Mine extends Game {
  pickUp() {}
  hurt() {}
  hitBarrel() {}
  launch(r) { this.on('launch', { r }); }
  useDoor() {}
  hurtLocal() {}
  alarm() {}
}

export class Online {
  /** `send(message)`, `clog()`: bytes still waiting to go out; `tell(event, data)`: what the page should show; `read()`: the buttons now. */
  constructor({ send, clog, tell, read }) {
    Object.assign(this, { send, clog, tell, read, me: null, aim: { yaw: 0, pitch: 0 }, off: null, wobble: 0, view: 0, seq: 0, left: 0, sending: [], waiting: [], acts: [], later: [], quiet: false, before: { x: 0, y: 0, z: 0 }, slip: { x: 0, y: 0, z: 0 }, flying: new Map(), mine: [], on: false });
    this.game = new Mine((event, data) => { if (event === 'launch') { if (!this.quiet) this.mine.push({ ...data.r }); } else if (!this.quiet) this.tell(event, data); });
    this.game.state = 'none';
  }
  /** The service's clock, as near as we can tell. Every screen counts down to the same moment on it. */
  get now() { return seconds() + (this.off ?? 0); }
  player(id) { return this.game.players.find((p) => p.id === id); }
  clock(at) { const o = at - seconds(); if (this.off === null || Math.abs(o - this.off) > 2) { this.off = o; this.wobble = 0; this.view = at - 0.1; } this.wobble = Math.max(this.wobble * 0.99, Math.min(0.2, this.off - o)); this.off += o > this.off ? o - this.off : (o - this.off) * 0.01; }

  // ---------- Messages ----------
  message(m) {
    if (m.t === 'arena') this.all(m); else if (!this.on) return;
    else if (m.t === 'arena-who') this.who(m.players, m.bots, m.level); else if (m.t === 'arena-now') this.snapshot(m); else if (m.t === 'arena-over') this.over(m.rows, m.note);
    else if (m.t === 'arena-did') { this.clock(m.at); for (const e of m.e) if ([e.p, e.q, e.by].includes(this.me.id)) this.did(e, m.at); else this.later.push({ e, at: m.at }); }
  }
  /** `you` is set by the page before joining, and the page changes the map to `m.map` first. */
  all(m) {
    const { game } = this; this.on = true; this.clock(m.at); this.view = this.now - 0.1; this.later = []; this.waiting = []; this.acts = []; this.flying.clear(); this.mine = []; game.state = m.state; this.end = m.end; this.minutes = m.minutes; game.t = m.at; game.items = m.items; game.barrels = barrels.map((b, n) => { const gone = m.gone.includes(n); b.solid.off = gone; return { ...b, n, gone, lit: m.lit.includes(n) }; });
    this.tvOff = new Set(m.tvs); game.doors = doors.map((d, n) => { const open = (m.open ?? []).includes(n); d.solid.off = open; return { ...d, n, open }; }); game.crowd.layOut(); for (const n of m.down ?? []) { const f = game.crowd.list[n]; if (f) { f.down = 1; game.crowd.solid(f, true); } } this.locals(m.folk, m.at);
    this.who(m.players, m.bots, m.level, true); this.start(m.yaw); readOwn(this.me, m.me); this.tell('all', {});
  }
  /** The locals who walk about: number, place, way they face, speed, running (1), frozen (2) or not there (3). */
  locals(list, at) { for (const [n, x, y, z, yaw, speed, mode] of list ?? []) { const f = this.game.crowd.list[n]; if (f?.moves) (f.past ??= []).push({ at, x, y, z, yaw, speed, mode }); } }
  who(cards, bots, level, reset = false) {
    this.bots = bots; this.level = level; const { game } = this, was = game.players;
    game.players = cards.map((c, seat) => { const p = was.find((q) => q.id === c.id) ?? { id: c.id, past: [], ...fresh() }, isNew = !was.includes(p); Object.assign(p, { name: c.name, look: c.look, bot: c.bot, guest: c.guest, score: c.score, outs: c.outs, seat, me: c.id === this.you }); if (isNew || reset) Object.assign(p, fresh(), { alive: c.alive, x: c.x, y: c.y, z: c.z, yaw: c.yaw, gun: c.gun, past: [], wait: RESPAWN }); return p; });
    this.me = game.players.find((p) => p.me); this.tell('who', { fresh: reset });
  }
  start(yaw) { this.aim.yaw = yaw; this.aim.pitch = 0; this.waiting = []; Object.assign(this.before, { x: this.me.x, y: this.me.y, z: this.me.z }); Object.assign(this.slip, { x: 0, y: 0, z: 0 }); }
  snapshot(m) {
    const { game, me } = this; this.clock(m.at); this.end = m.end; if (game.state !== m.state) { game.state = m.state; this.tell('state', {}); }
    for (const [id, x, y, z, yaw, pitch, vx, vz, bits, crouch, aim, gun, load] of m.p) { const p = this.player(id); if (p && !p.me) p.past.push({ at: m.at, x, y, z, yaw, pitch, vx, vz, bits, crouch, aim, gun: ORDER[gun], load }); }
    for (const [n, x, y, z, vx, vy, vz, by] of m.r) if (by !== me.id) { const r = this.flying.get(n) ?? { n, from: m.at }; Object.assign(r, { x0: x, y0: y, z0: z, vx, vy, up: vy, vz, at: m.at }); this.flying.set(n, r); }
    this.locals(m.f, m.at); if (m.me && me.alive) this.settle(m);
  }
  /** Takes the service's word for where we were, then repeats the steps it hasn't seen yet. */
  settle({ n, me: own }) {
    const { game, me } = this, { x, y, z, gun } = me; this.waiting = this.waiting.filter((w) => w.n > n);
    readOwn(me, own); this.quiet = true; for (const w of this.waiting) this.step(w); this.quiet = false;
    const dx = me.x - x, dy = me.y - y, dz = me.z - z; for (const [k, d] of [['x', dx], ['y', dy], ['z', dz]]) { this.before[k] += d; this.slip[k] -= d; }
    if (Math.hypot(dx, dy, dz) > 4) Object.assign(this.slip, { x: 0, y: 0, z: 0 });
    this.worst = Math.max(this.worst ?? 0, Math.hypot(dx, dy, dz)); if (me.gun !== gun) this.tell('swap', { p: me }); game.past = null;
  }
  did(e, at) {
    const { game } = this, p = this.player(e.p), q = this.player(e.q), by = this.player(e.by) ?? { id: null, name: e.name ?? 'Someone' };
    if (e.e === 'spawn' && p) { Object.assign(p, fresh(), { x: e.x, y: e.y, z: e.z, yaw: e.yaw, alive: true, by: null, past: p.past.filter((s) => s.at >= at) }); if (p.me) this.start(e.yaw); this.tell('spawn', { p }); }
    else if (e.e === 'fire' && p) this.tell('fire', { p, gun: e.gun, f: { x: e.f[0], y: e.f[1], z: e.f[2] }, rays: e.r.map(([x, y, z, nx, ny, nz, what]) => ({ x, y, z, normal: { x: nx, y: ny, z: nz }, who: what === 1, sky: what === 2 })) });
    else if (e.e === 'boom') { this.flying.delete(e.n); if (by.me) this.mine.shift(); this.tell('boom', { r: e }); }
    else if (e.e === 'hurt' && q) this.tell('hurt', { q, by, dmg: e.dmg, head: e.head });
    else if (e.e === 'out' && q) { Object.assign(q, { alive: false, hp: 0, wait: RESPAWN, outs: e.outs, by, x: e.x, y: e.y, z: e.z }); if (by !== q) by.score = e.score; this.tell('out', { q, by, gun: e.gun, multi: e.multi, spree: e.spree, ended: e.ended }); }
    else if (e.e === 'lit' || e.e === 'burst') { const b = game.barrels[e.n]; if (!b) return; if (e.e === 'lit') b.lit = true; else { b.gone = true; b.solid.off = true; } this.tell(e.e, { b }); }
    else if ((e.e === 'reload' || e.e === 'jump' || e.e === 'land') && p) this.tell(e.e, { p, gun: e.gun, hard: e.hard, twice: e.twice });
    else if (e.e === 'folk') { const f = game.crowd.list[e.n]; if (!f) return; if (e.what === 'out') { f.down = 1; game.crowd.solid(f, true); } else if (e.what === 'up') game.crowd.back(f); this.tell('folk', { f, what: e.what, by }); }
    else if (e.e === 'tv') { this.tvOff.add(e.n); this.tell('tv', { n: e.n, by }); }
    else if (e.e === 'mend') { this.tvOff.clear(); this.tell('mend', {}); }
    else if (e.e === 'door') { const d = game.doors[e.n]; if (!d) return; d.open = d.solid.off = e.open; this.tell('door', { d }); }
    else if (e.e === 'drop') { game.items.push(e.i); this.tell('drop', { i: e.i }); }
    else { const i = game.items.find((o) => o.n === e.n); if (!i) return; if (e.e === 'pick' && p) this.tell('pick', { p, i }); if (e.e === 'gone') { game.items = game.items.filter((o) => o !== i); this.tell('gone', { i }); } }
  }
  over(rows, note) { for (const { e, at } of this.later.splice(0)) this.did(e, at); this.on = false; this.game.state = 'over'; this.tell('over', { rows: rows.map((r) => ({ ...r, me: r.id === this.you })), note }); }
  /** Left the match, or the connection dropped. */
  stop() { this.on = false; this.off = null; this.game.state = 'none'; this.game.players = []; this.game.items = []; this.game.crowd.list = []; this.me = null; this.sending = []; this.waiting = []; this.later = []; this.flying.clear(); this.mine = []; }

  // ---------- Every frame ----------
  frame(dt) {
    const { game } = this; game.t = this.now; if (!this.on) return;
    const want = game.t - clamp(0.09 + this.wobble, 0.1, 0.3); this.view += dt; this.view += Math.abs(want - this.view) > 0.5 ? want - this.view : (want - this.view) * (1 - Math.exp(-dt * 3));
    while (this.later.length && this.later[0].at <= this.view) { const { e, at } = this.later.shift(); this.did(e, at); }
    for (const p of game.players) { if (!p.alive) p.wait -= dt; else if (!p.me) this.place(p); }
    for (const f of game.crowd.list) if (f.past && !f.down) this.wander(f);
    for (this.left += Math.min(dt, 0.25); this.left >= STEP; this.left -= STEP) this.press();
    for (const k of ['x', 'y', 'z']) this.slip[k] *= Math.exp(-dt * 11);
    if (this.sending.length >= 2 && this.clog() < 3000) { const s = this.sending.splice(0, 50); this.send({ t: 'ai', n: this.seq - this.sending.length - s.length + 1, v: Math.round(this.view * 1000) / 1000, s: s.map((w) => packStep(w.i)) }); } else if (this.sending.length > 200) this.sending = [];
    for (const r of this.mine) { r.life -= dt; if (r.stuck) continue; r.vy -= DROP * dt; const v = Math.hypot(r.vx, r.vy, r.vz), go = v * dt, t = castMap(r.x, r.y, r.z, r.vx / v, r.vy / v, r.vz / v, go) / v; r.stuck = t < dt - 1e-6; r.x += r.vx * t; r.y += r.vy * t; r.z += r.vz * t; } this.mine = this.mine.filter((r) => r.life > 0);
    for (const r of this.flying.values()) { const t = this.view - r.at; r.x = r.x0 + r.vx * t; r.y = r.y0 + r.up * t - DROP * t * t / 2; r.vy = r.up - DROP * t; r.z = r.z0 + r.vz * t; if (this.view - r.at > 0.6) this.flying.delete(r.n); }
    game.rockets = [...this.mine.filter((r) => !r.stuck), ...[...this.flying.values()].filter((r) => this.view >= r.from)];
  }
  press() {
    const { me, aim } = this, i = { ...noInput(), ...this.read(), act: this.acts.shift() ?? 0 };
    i.mx = Math.round(i.mx * 100) / 100; i.mz = Math.round(i.mz * 100) / 100; i.yaw = Math.round(aim.yaw * 1e4) / 1e4; i.pitch = Math.round(aim.pitch * 1e4) / 1e4;
    const w = { n: ++this.seq, i }; this.sending.push(w); if (!me.alive) return; this.waiting.push(w); if (this.waiting.length > 240) this.waiting.shift();
    this.before.x = me.x; this.before.y = me.y; this.before.z = me.z; this.step(w);
  }
  step({ n, i }) { const { me } = this; me.seq = n; me.input = i; me.yaw = i.yaw; me.pitch = i.pitch; this.game.drive(me, STEP); }
  /** Someone else, between the two places they were known to be at. */
  place(p) {
    const l = p.past, at = this.view; while (l.length > 2 && l[1].at <= at) l.shift(); const a = l[0], b = l[1]; if (!a) return;
    let k = b ? clamp((at - a.at) / (b.at - a.at), 0, 1) : 0; const o = b ?? a, far = Math.hypot(o.x - a.x, o.z - a.z) > 3; if (far) k = 1; const on = b && at > b.at ? b : null, more = on ? Math.min(0.12, at - on.at) : 0;
    Object.assign(p, { x: mix(a.x, o.x, k) + (on ? on.vx * more : 0), y: mix(a.y, o.y, k), z: mix(a.z, o.z, k) + (on ? on.vz * more : 0), yaw: turn(a.yaw, o.yaw, k), pitch: mix(a.pitch, o.pitch, k), vx: mix(a.vx, o.vx, k), vz: mix(a.vz, o.vz, k), crouch: mix(a.crouch, o.crouch, k), aim: mix(a.aim, o.aim, k), gun: o.gun, load: o.load, air: o.bits & 1 ? 1 : 0, ground: !(o.bits & 1), running: Boolean(o.bits & 2), burn: o.bits & 4 ? 1 : 0, boots: Boolean(o.bits & 8) });
  }
  wander(f) { const l = f.past, at = this.view; while (l.length > 2 && l[1].at <= at) l.shift(); const a = l[0], b = l[1] ?? a; if (!a) return; const k = b === a || Math.hypot(b.x - a.x, b.z - a.z) > 3 ? 1 : clamp((at - a.at) / (b.at - a.at), 0, 1); Object.assign(f, { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k), yaw: turn(a.yaw, b.yaw, k), speed: mix(a.speed, b.speed, k), mode: b.mode, gone: b.mode === 3 }); }
  /** Where to draw yourself: between two steps, easing out any correction. */
  spot() { const { me, before: b, slip: s } = this, k = this.left / STEP; return { x: mix(b.x, me.x, k) + s.x, y: mix(b.y, me.y, k) + s.y, z: mix(b.z, me.z, k) + s.z }; }
  act(what) { if (this.on && this.me.alive && this.acts.length < 4) this.acts.push(what); }
  reload() { this.act(ACT.reload); }
  take() { this.act(ACT.take); }
  door() { this.act(ACT.door); }
  hold(gun) { if (this.me?.guns[gun]) this.act(ACT.gun + ORDER.indexOf(gun)); }
}
