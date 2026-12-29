// One Office Arena match for everyone who joined, run by the live service (scripts/office-live.mjs). People send
// only which buttons they press, step by step; where they are, hits, health, ammo, scores and the clock are worked
// out here. Nothing is saved. Shots are judged against what the shooter saw on their screen, up to LOOKBACK ago.
import { Bot } from './bots.mjs';
import { BOTS, COUNT, FILL, LOOKS, MAX, packOwn, readStep, ROUND, STEP, WAIT } from './data.mjs';
import { GUNS, ORDER } from './guns.mjs';
import { useMap } from './map.mjs';
import { buildNav } from './nav.mjs';
import { Game, noInput } from './rules.mjs';

const SNAP = 0.05, LOOKBACK = 0.35, SPARE = 0.35, QUIET = 0.3, AWAY = 60; // seconds
const r2 = (n) => Math.round(n * 100) / 100, r3 = (n) => Math.round(n * 1000) / 1000, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class ArenaMatch {
  /** `send(id, message)` to one person; `changed()` when who has joined, or the phase, changes. */
  constructor(send, changed) {
    this.send = send; this.changed = changed; this.phase = 'idle'; this.end = 0; this.snap = 0; this.log = []; this.bots = new Map(); this.was = new Map(); this.seats = 0; this.built = false; this.withBots = false;
    this.game = new Game((event, data) => this[`on_${event}`]?.(data));
  }
  get people() { return this.game.players.filter((p) => !p.bot); }
  find(id) { return this.game.players.find((p) => p.id === id && !p.bot); }
  has(id) { return Boolean(this.find(id)); }
  status() { return { phase: this.phase, left: this.phase === 'idle' ? 0 : Math.max(0, Math.ceil(this.end - this.game.t - 1e-6)), open: this.phase === 'wait' && !this.end, ids: this.people.map((p) => p.id), max: MAX }; }
  /** Works out where bots can walk. Takes a moment, so the service does it as it starts. */
  build() { if (this.built) return; this.built = true; useMap(); buildNav(); this.game.layOut(); }

  /** `bots` counts only for the first person in: bots play only if someone asks for them, and are off again in the next match. */
  join(id, name, look, bots = false) {
    if (this.has(id)) this.leave(id, true); // joining again, after a dropped connection or a page reload
    if (this.people.length >= MAX) return false;
    this.build(); const { game } = this;
    if (this.phase === 'idle') { this.phase = game.state = 'wait'; this.end = 0; this.withBots = bots; this.was.clear(); game.layOut(); }
    if (this.running && game.players.length >= FILL) { const bot = game.ranking().reverse().find((p) => p.bot); if (bot) this.drop(bot); }
    const p = game.add({ id, name, look: LOOKS.some((l) => l.id === look) ? look : LOOKS[0].id, bot: false, seat: ++this.seats, budget: 0.1, heard: game.t, ...(this.running ? this.was.get(id) : null) });
    this.recount(); this.tellAll(p); this.tellWho(p); this.changed(); return true;
  }
  /** `back`: they're joining again straight away. Their score waits for them until the round ends. */
  leave(id, back = false) {
    const p = this.find(id); if (!p) return;
    this.was.set(id, { score: p.score, outs: p.outs }); this.drop(p); if (back) return;
    if (!this.people.length) this.stop(); else { if (this.running) this.fill(); this.recount(); this.tellWho(); }
    this.changed();
  }
  /** Anyone in the match can bring bots in, or send them away, at any moment. */
  setBots(id, on) {
    if (!this.has(id) || this.withBots === on) return; this.withBots = on;
    if (this.running) { if (on) this.fill(); else for (const p of [...this.bots.keys()]) this.drop(p); }
    this.recount(); this.tellWho(); this.changed();
  }
  /** The countdown runs once there is someone to play against. Until then `end` is 0 and nobody is sent out for being away. */
  recount() {
    if (this.phase !== 'wait') return; const enough = this.withBots || this.people.length > 1;
    if (!enough) this.end = 0; else if (!this.end) { this.end = this.game.t + WAIT; for (const p of this.people) p.heard = this.game.t; }
  }
  get running() { return this.phase === 'count' || this.phase === 'play'; }
  stop() { const { game } = this; this.phase = 'idle'; game.state = 'wait'; for (const p of [...game.players]) this.drop(p); game.rockets = []; this.log = []; }
  drop(p) { this.bots.delete(p); this.game.remove(p); }
  fill() {
    const { game } = this; if (!this.withBots) return;
    while (game.players.length < FILL) {
      const free = (list, used) => list.find((v) => !used.includes(v)), name = free(BOTS, game.players.map((p) => p.name)), look = free(LOOKS.map((l) => l.id), game.players.map((p) => p.look)) ?? LOOKS[0].id;
      const p = game.add({ id: `b${++this.seats}`, name, look, bot: true, seat: this.seats }); this.bots.set(p, new Bot(game, p));
    }
  }
  start() {
    const { game } = this; for (const p of [...this.bots.keys()]) this.drop(p);
    game.layOut(); this.log = []; this.was.clear(); this.fill(); this.phase = game.state = 'count'; this.end = game.t + COUNT;
    for (const p of game.players) p.alive = false; for (const p of game.players) { p.score = p.outs = 0; game.spawn(p); }
    this.log = []; for (const p of this.people) this.tellAll(p); this.changed();
  }
  finish() {
    const { game } = this, rows = game.ranking().map(({ id, name, look, bot, score, outs }) => ({ id, name, look, bot, score, outs })), people = this.people;
    this.flush(); game.state = 'over'; for (const p of people) this.send(p.id, { t: 'arena-over', rows }); this.stop(); this.changed();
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
    for (const q of game.players) { const l = (q.steps ??= []); l.push({ t: game.t, x: q.x, y: q.y, z: q.z, crouch: q.crouch }); while (l[0].t < game.t - 0.6) l.shift(); }
    if (this.end && game.t >= this.end) {
      if (this.phase === 'wait') return this.start();
      if (this.phase === 'play') return this.finish();
      this.phase = game.state = 'play'; this.end = game.t + ROUND; this.changed();
    }
    this.flush(); if ((this.snap -= dt) <= 0) { this.snap = Math.max(0, this.snap + SNAP); this.tellNow(); }
  }

  // ---------- What people are told ----------
  card(p) { return { id: p.id, name: p.name, look: p.look, bot: p.bot, score: p.score, outs: p.outs, alive: p.alive, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r3(p.yaw), gun: p.gun }; }
  item(i) { return { n: i.n, kind: i.kind, gun: i.gun, x: r2(i.x), y: r3(i.y), z: r2(i.z), ready: i.ready, until: i.until ? r3(i.until) : 0 }; }
  /** Everything, for someone joining in or when a round starts. */
  tellAll(p) { const { game } = this; this.send(p.id, { t: 'arena', at: r3(game.t), state: game.state, end: r3(this.end), bots: this.withBots, players: game.players.map((q) => this.card(q)), items: game.items.map((i) => this.item(i)), me: packOwn(p), yaw: p.yaw }); }
  tellWho(but) { const players = this.game.players.map((q) => this.card(q)); for (const p of this.people) if (p !== but) this.send(p.id, { t: 'arena-who', bots: this.withBots, players }); }
  tellNow() {
    const { game } = this, at = r3(game.t), rockets = game.rockets.map((r) => [r.n, r2(r.x), r2(r.y), r2(r.z), r3(r.dx), r3(r.dy), r3(r.dz), r.p.id]);
    const p = game.players.filter((q) => q.alive).map((q) => [q.id, r2(q.x), r2(q.y), r2(q.z), r3(q.yaw), r3(q.pitch), r2(q.vx), r2(q.vz), (q.air > 0.12 ? 1 : 0) | (q.running ? 2 : 0), r2(q.crouch), r2(q.aim), ORDER.indexOf(q.gun), q.reload ? r2(1 - q.reload / GUNS[q.gun].reload) : 0]);
    for (const q of this.people) this.send(q.id, { t: 'arena-now', at, state: game.state, end: r3(this.end), n: q.seq, me: q.alive ? packOwn(q) : null, p, r: rockets });
  }
  /** Things that happened, in order. `but` already knows, because their own page showed it. */
  flush() { if (!this.log.length) return; const at = r3(this.game.t), log = this.log; this.log = []; for (const p of this.people) { const e = log.filter((l) => l.but !== p.id).map((l) => l.e); if (e.length) this.send(p.id, { t: 'arena-did', at, e }); } }
  tell(e, but) { this.log.push({ e, but }); }
  on_spawn({ p }) { p.steps = []; this.tell({ e: 'spawn', p: p.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r3(p.yaw) }); }
  on_fire({ p, gun, rays, f }) { this.tell({ e: 'fire', p: p.id, gun, f: [r3(f.x), r3(f.y), r3(f.z)], r: rays.map((r) => [r2(r.x), r2(r.y), r2(r.z), r2(r.normal.x), r2(r.normal.y), r2(r.normal.z), r.who ? 1 : r.sky ? 2 : 0]) }, p.id); }
  on_boom({ r }) { this.tell({ e: 'boom', n: r.n, by: r.p.id, x: r2(r.x), y: r2(r.y), z: r2(r.z) }); }
  on_hurt({ q, by, dmg, head }) { this.tell({ e: 'hurt', q: q.id, by: by.id, dmg: Math.round(dmg), head }); }
  on_out({ q, by, gun, left }) { this.tell({ e: 'out', q: q.id, by: by.id, name: by.name, gun, left, score: by.score, outs: q.outs, x: r2(q.x), y: r2(q.y), z: r2(q.z), yaw: r3(q.yaw) }); }
  on_reload({ p }) { this.tell({ e: 'reload', p: p.id, gun: p.gun }, p.id); }
  on_jump({ p }) { this.tell({ e: 'jump', p: p.id }, p.id); }
  on_land({ p, hard }) { this.tell({ e: 'land', p: p.id, hard: r2(hard) }, p.id); }
  on_pick({ p, i }) { this.tell({ e: 'pick', p: p.id, n: i.n, kind: i.kind, gun: i.gun }); }
  on_item({ i }) { this.tell({ e: 'item', n: i.n }); }
  on_gone({ i }) { this.tell({ e: 'gone', n: i.n }); }
  on_drop({ i }) { this.tell({ e: 'drop', i: this.item(i) }); }
}
