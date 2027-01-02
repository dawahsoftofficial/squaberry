// One Office Arena match for everyone who joined, run by the live service (scripts/office-live.mjs). People send
// only which buttons they press, step by step; where they are, hits, health, ammo, scores and the clock are worked
// out here. Nothing is saved. Shots are judged against what the shooter saw on their screen, up to LOOKBACK ago.
import { Bot } from './bots.mjs';
import { BOTS, COUNT, levelOf, LOOKS, MAX, MINUTES, packOwn, readStep, STEP, WAIT } from './data.mjs';
import { GUNS, ORDER } from './guns.mjs';
import { isMap, MAPS, useMap } from './map.mjs';
import { buildNav } from './nav.mjs';
import { Game, noInput } from './rules.mjs';

const SNAP = 0.05, LOOKBACK = 0.35, SPARE = 0.35, QUIET = 0.3, AWAY = 60; // seconds
const r2 = (n) => Math.round(n * 100) / 100, r3 = (n) => Math.round(n * 1000) / 1000, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class ArenaMatch {
  /** `send(id, message)` to one person; `changed()` when who has joined, or the phase, changes; `result(rows)` when a round ends, and what it returns goes to everyone with the result. */
  constructor(send, changed, result = () => null) {
    this.send = send; this.changed = changed; this.result = result; this.map = MAPS[0].id; this.minutes = 5; this.phase = 'idle'; this.end = 0; this.snap = 0; this.log = []; this.bots = new Map(); this.was = new Map(); this.seats = 0; this.built = false; this.level = 'medium'; this.want = 0; // `want`: how many bots people asked for
    this.game = new Game((event, data) => this[`on_${event}`]?.(data));
  }
  get people() { return this.game.players.filter((p) => !p.bot); }
  find(id) { return this.game.players.find((p) => p.id === id && !p.bot); }
  has(id) { return Boolean(this.find(id)); }
  status() { return { phase: this.phase, left: this.phase === 'idle' ? 0 : Math.max(0, Math.ceil(this.end - this.game.t - 1e-6)), open: this.phase === 'wait' && !this.end, ids: this.people.map((p) => p.id), names: this.people.map((p) => p.name), map: this.map, minutes: this.minutes, bots: this.want, level: this.level, max: MAX }; }
  /** Works out where bots can walk. Takes a moment, so the service does it as it starts. */
  build() { if (this.built) return; this.built = true; for (const m of [...MAPS].reverse()) { useMap(m.id); buildNav(); } this.game.layOut(); }
  use(map) { if (isMap(map)) this.map = map; useMap(this.map); buildNav(); this.game.layOut(); }

  /** What to play (`bots`, how good they are (`level`), `map`, `minutes`) is up to the first person in. Bots play only if someone asks for them, and are off again in the next match. */
  join(id, name, look, { bots = 0, level, map, minutes, guest = false } = {}) {
    if (this.has(id)) this.leave(id, true); // joining again, after a dropped connection or a page reload
    if (this.people.length >= MAX) return false;
    this.build(); const { game } = this;
    if (this.phase === 'idle') { this.phase = game.state = 'wait'; this.end = 0; this.want = this.count(bots); this.level = game.level = levelOf(level).id; this.minutes = MINUTES.includes(minutes) ? minutes : 5; this.was.clear(); this.use(map); }
    if (this.running && game.players.length >= MAX) { const bot = game.ranking().reverse().find((p) => p.bot); if (bot) this.drop(bot); }
    const p = game.add({ id, name, guest, look: LOOKS.some((l) => l.id === look) ? look : LOOKS[0].id, bot: false, seat: ++this.seats, budget: 0.1, heard: game.t, ...(this.running ? this.was.get(id) : null) });
    this.recount(); this.tellAll(p); this.tellWho(p); this.changed(); return true;
  }
  /** `back`: they're joining again straight away. Their score waits for them until the round ends. */
  leave(id, back = false) {
    const p = this.find(id); if (!p) return;
    this.was.set(id, { score: p.score, outs: p.outs, best: p.best, name: p.name, look: p.look, guest: p.guest }); this.drop(p); if (back) return;
    if (!this.people.length) this.stop(); else { if (this.running) this.fill(); this.recount(); this.tellWho(); }
    this.changed();
  }
  count(n) { return Number.isInteger(n) ? clamp(n, 0, MAX - 1) : 0; }
  /** Anyone in the match can change how many bots play and how good they are, at any moment. */
  /** From the menu: the people who were killed get up again, and broken screens work again. */
  revive(id) { if (this.find(id) && ['play', 'wait'].includes(this.game.state)) { this.game.crowd.revive(); this.game.mendTvs(); } }
  setBots(id, n, level) {
    const want = this.count(n), next = levelOf(level ?? this.level).id; if (!this.has(id) || (this.want === want && this.level === next)) return; this.want = want; this.level = this.game.level = next; if (this.running) this.fill();
    this.recount(); this.tellWho(); this.changed();
  }
  /** The countdown runs once there is someone to play against. Until then `end` is 0 and nobody is sent out for being away. */
  recount() {
    if (this.phase !== 'wait') return; const enough = this.want > 0 || this.people.length > 1;
    if (!enough) this.end = 0; else if (!this.end) { this.end = this.game.t + WAIT; for (const p of this.people) p.heard = this.game.t; }
  }
  get running() { return this.phase === 'count' || this.phase === 'play'; }
  stop() { const { game } = this; this.phase = 'idle'; game.state = 'wait'; for (const p of [...game.players]) this.drop(p); game.rockets = []; this.log = []; }
  drop(p) { this.bots.delete(p); this.game.remove(p); }
  fill() {
    const { game } = this, want = Math.min(this.want, MAX - this.people.length); while (this.bots.size > want) this.drop(game.ranking().reverse().find((p) => p.bot));
    while (this.bots.size < want) {
      const free = (list, used) => list.find((v) => !used.includes(v)), names = BOTS.filter((n) => !game.players.some((p) => p.name === n)), name = names[Math.floor(Math.random() * names.length)], look = free(LOOKS.map((l) => l.id), game.players.map((p) => p.look)) ?? LOOKS[this.seats % LOOKS.length].id;
      const p = game.add({ id: `b${++this.seats}`, name, look, bot: true, seat: this.seats }); this.bots.set(p, new Bot(game, p));
    }
  }
  start() {
    const { game } = this; for (const p of [...this.bots.keys()]) this.drop(p);
    game.layOut(); this.log = []; this.was.clear(); this.fill(); this.phase = game.state = 'count'; this.end = game.t + COUNT;
    for (const p of game.players) p.alive = false; for (const p of game.players) { p.score = p.outs = p.spree = p.best = 0; p.lastOut = undefined; game.spawn(p); }
    this.log = []; for (const p of this.people) this.tellAll(p); this.changed();
  }
  finish() {
    const { game } = this, of = ({ id, name, look, bot, guest, score, outs, best = 0 }) => ({ id, name, look, bot, guest: Boolean(guest), score, outs, best }), rows = game.ranking().map(of), people = this.people;
    const gone = [...this.was].filter(([id]) => !this.has(id)).map(([id, w]) => of({ id, bot: false, ...w })), note = this.result([...rows, ...gone]);
    this.flush(); game.state = 'over'; for (const p of people) this.send(p.id, { t: 'arena-over', rows, note }); this.stop(); this.changed();
  }

  // ---------- What people press ----------
  /** `n` is the number of the first step in `s`; `v` is the moment of the others that was on screen at the last one. */
  input(id, { n, v, s }) {
    const p = this.find(id), { game } = this; if (!p || !Number.isSafeInteger(n) || !Array.isArray(s) || s.length > 60) return;
    p.heard = game.t;
    s.forEach((step, k) => {
      const i = readStep(step); if (n + k <= p.seq || !i) return; p.seq = n + k;
      if (p.budget < STEP) return; p.budget -= STEP; // more steps than time has passed: they don't count
      p.input = i; if (p.alive) { p.yaw = i.yaw; p.pitch = i.pitch; }
      const at = Number.isFinite(v) ? clamp(v - (s.length - 1 - k) * STEP, game.t - LOOKBACK, game.t) : game.t; game.past = (q) => this.trail(q, at); game.drive(p, STEP); game.past = null;
    });
  }
  /** Where someone was a moment ago. */
  trail(q, at) {
    const l = q.steps ?? []; let k = l.length - 1; while (k > 0 && l[k].t > at) k--;
    const a = l[k], b = l[k + 1]; if (!a) return q; if (!b) return a; const m = clamp((at - a.t) / (b.t - a.t), 0, 1), of = (n) => a[n] + (b[n] - a[n]) * m;
    return { x: of('x'), y: of('y'), z: of('z'), crouch: of('crouch') };
  }

  // ---------- Time ----------
  tick(dt) {
    if (this.phase === 'idle') return; const { game } = this;
    for (let left = Math.min(dt, 1); left > 1e-6;) { const s = Math.min(left, STEP); for (const b of this.bots.values()) b.update(s); game.step(s); left -= s; }
    for (const p of this.people) {
      p.budget += dt * 1.02; if (game.t - p.heard < QUIET) { p.budget = Math.min(p.budget, SPARE); continue; }
      if (this.end && game.t - p.heard > AWAY) { this.send(p.id, { t: 'arena-out' }); this.leave(p.id); if (this.phase === 'idle') return; continue; }
      p.input = noInput(); for (; p.budget > STEP; p.budget -= STEP) game.drive(p, STEP); // nothing from them: they stand still, and fall if they were in the air
    }
    for (const q of [...game.players, ...game.crowd.movers]) { const l = (q.steps ??= []); l.push({ t: game.t, x: q.x, y: q.y, z: q.z, crouch: q.crouch }); while (l[0].t < game.t - 0.6) l.shift(); }
    if (this.end && game.t >= this.end) {
      if (this.phase === 'wait') return this.start();
      if (this.phase === 'play') return this.finish();
      this.phase = game.state = 'play'; this.end = game.t + this.minutes * 60; this.changed();
    }
    this.flush(); if ((this.snap -= dt) <= 0) { this.snap = Math.max(0, this.snap + SNAP); this.tellNow(); }
  }

  // ---------- What people are told ----------
  card(p) { return { id: p.id, name: p.name, look: p.look, bot: p.bot, guest: Boolean(p.guest), score: p.score, outs: p.outs, alive: p.alive, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r3(p.yaw), gun: p.gun }; }
  item(i) { return { n: i.n, kind: i.kind, gun: i.gun, x: r2(i.x), y: r3(i.y), z: r2(i.z), ...(i.mag === undefined ? null : { mag: i.mag, spare: Number.isFinite(i.spare) ? i.spare : undefined }) }; }
  /** Everything, for someone joining in or when a round starts. */
  tellAll(p) { const { game } = this; this.send(p.id, { t: 'arena', at: r3(game.t), state: game.state, end: r3(this.end), map: this.map, minutes: this.minutes, bots: this.want, level: this.level, players: game.players.map((q) => this.card(q)), items: game.items.map((i) => this.item(i)), lit: game.barrels.filter((b) => b.lit && !b.gone).map((b) => b.n), gone: game.barrels.filter((b) => b.gone).map((b) => b.n), down: game.crowd.list.filter((f) => f.down).map((f) => f.n), open: game.doors.filter((d) => d.open).map((d) => d.n), tvs: [...game.tvOff ?? []], folk: this.movers(), me: packOwn(p), yaw: p.yaw }); }
  /** The locals who move about: number, place, way they face, how fast, running or frozen. */
  movers() { return this.game.crowd.movers.map((f) => [f.n, r2(f.x), r2(f.y), r2(f.z), r2(f.yaw), r2(f.speed), f.mode === 'run' ? 1 : f.mode === 'still' ? 2 : 0]); }
  tellWho(but) { const players = this.game.players.map((q) => this.card(q)); for (const p of this.people) if (p !== but) this.send(p.id, { t: 'arena-who', bots: this.want, level: this.level, players }); }
  tellNow() {
    const { game } = this, at = r3(game.t), rockets = game.rockets.map((r) => [r.n, r2(r.x), r2(r.y), r2(r.z), r2(r.vx), r2(r.vy), r2(r.vz), r.p.id]);
    const p = game.players.filter((q) => q.alive).map((q) => [q.id, r2(q.x), r2(q.y), r2(q.z), r3(q.yaw), r3(q.pitch), r2(q.vx), r2(q.vz), (q.air > 0.12 ? 1 : 0) | (q.running ? 2 : 0) | (q.burn > 0 ? 4 : 0) | (q.boots ? 8 : 0), r2(q.crouch), r2(q.aim), ORDER.indexOf(q.gun), q.reload ? r2(1 - q.reload / GUNS[q.gun].reload) : 0]);
    const f = this.movers(); for (const q of this.people) this.send(q.id, { t: 'arena-now', at, state: game.state, end: r3(this.end), n: q.seq, me: q.alive ? packOwn(q) : null, p, r: rockets, f });
  }
  /** Things that happened, in order. `but` already knows, because their own page showed it. */
  flush() { if (!this.log.length) return; const at = r3(this.game.t), log = this.log; this.log = []; for (const p of this.people) { const e = log.filter((l) => l.but !== p.id).map((l) => l.e); if (e.length) this.send(p.id, { t: 'arena-did', at, e }); } }
  tell(e, but) { this.log.push({ e, but }); }
  on_spawn({ p }) { p.steps = []; this.tell({ e: 'spawn', p: p.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r3(p.yaw) }); }
  on_fire({ p, gun, rays, f }) { this.tell({ e: 'fire', p: p.id, gun, f: [r3(f.x), r3(f.y), r3(f.z)], r: rays.map((r) => [r2(r.x), r2(r.y), r2(r.z), r2(r.normal.x), r2(r.normal.y), r2(r.normal.z), r.who ? 1 : r.sky ? 2 : 0]) }, p.id); }
  on_folk({ f, what, by }) { this.tell({ e: 'folk', n: f.n, what, by: by?.id, name: by?.name }); }
  on_tv({ n, by }) { this.tell({ e: 'tv', n, by: by?.id, name: by?.name }); }
  on_mend() { this.tell({ e: 'mend' }); }
  on_door({ d }) { this.tell({ e: 'door', n: d.n, open: d.open }); }
  on_lit({ b }) { this.tell({ e: 'lit', n: b.n }); }
  on_burst({ b }) { this.tell({ e: 'burst', n: b.n }); }
  on_boom({ r }) { this.tell({ e: 'boom', n: r.n, by: r.p.id, x: r2(r.x), y: r2(r.y), z: r2(r.z) }); }
  on_hurt({ q, by, dmg, head }) { this.tell({ e: 'hurt', q: q.id, by: by.id, dmg: Math.round(dmg), head }); }
  on_out({ q, by, gun, multi, spree, ended }) { if (by !== q) by.best = Math.max(by.best ?? 0, by.spree); this.tell({ e: 'out', q: q.id, by: by.id, name: by.name, gun, multi, spree, ended, score: by.score, outs: q.outs, x: r2(q.x), y: r2(q.y), z: r2(q.z), yaw: r3(q.yaw) }); }
  on_reload({ p }) { this.tell({ e: 'reload', p: p.id, gun: p.gun }, p.id); }
  on_jump({ p, twice }) { this.tell({ e: 'jump', p: p.id, twice }, p.id); }
  on_land({ p, hard }) { this.tell({ e: 'land', p: p.id, hard: r2(hard) }, p.id); }
  on_pick({ p, i }) { this.tell({ e: 'pick', p: p.id, n: i.n, kind: i.kind, gun: i.gun }); }
  on_gone({ i }) { this.tell({ e: 'gone', n: i.n }); }
  on_drop({ i }) { this.tell({ e: 'drop', i: this.item(i) }); }
}
