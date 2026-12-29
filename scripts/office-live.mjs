// `npm run office`: the Squaberry Office's live service (WebSocket) on 127.0.0.1:${OFFICE_PORT:-4092}.
// nginx passes /admin/office/live to it (deploy/nginx-ploi.conf). It relays who is where, knocks and chat,
// passes voices on to the people who may hear them, and runs the games: laser tag and Office Arena. Everything is in memory: chat goes only to the people in the same room at that moment,
// or to the one person it's for, and is never stored or logged. Who someone is comes from a ticket the site signs (lib/office-live/ticket.mjs).
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
import { ArenaMatch } from '../lib/office-live/arena/match.mjs';
import { signResult } from '../lib/office-live/arena/result.mjs';
import { atDesk, cleanLook, isRoom, spaceAt, START } from '../lib/office-live/layout.mjs';
import { LaserGame } from '../lib/office-live/laser.mjs';
import { deskSigned, readTicket } from '../lib/office-live/ticket.mjs';
import { loudness } from '../lib/office-live/voice.mjs';

const secret = process.env.ADMIN_SESSION_SECRET ?? '';
if (secret.length < 32) { console.error('ADMIN_SESSION_SECRET must be set to at least 32 characters.'); process.exit(1); }
const port = Number(process.env.OFFICE_PORT || 4092);
const KNOCK_MS = 30_000, RESUME_MS = 60_000, MESSAGES_PER_SECOND = 60;

const people = new Map(); // id -> person, one connection each
const grants = new Map(); // room -> ids let in, until they leave
const knocks = new Map(); // room -> Map(visitor id -> timer)
const atDoor = new Map(); // room -> ids waiting for the owner to come back
const left = new Map(); // id -> where they were, so a dropped connection can carry on
const setOf = (map, key) => { if (!map.has(key)) map.set(key, new Set()); return map.get(key); };

const send = (person, message) => { if (person?.ws.readyState === 1) person.ws.send(JSON.stringify(message)); };
/** Everyone in the office. Guests are only in Office Arena, so they never hear about the office. */
const all = (message, except) => { const text = JSON.stringify(message); for (const p of people.values()) if (p !== except && !p.guest && p.ws.readyState === 1) p.ws.send(text); };
const card = (p) => ({ id: p.id, name: p.name, room: p.room, look: p.look, x: p.x, z: p.z, r: p.r, s: 0, k: p.k });
const ownerOf = (room) => [...people.values()].find((p) => p.room === room);
const round = (n) => Math.round(n * 100) / 100;

// --- Games -------------------------------------------------------------------------------------------
const arenaNow = () => ({ ...arena.status(), waiting: line.size }), games = () => ({ laser: laser.status(), arena: arenaNow() }), tellGames = () => { all({ t: 'games', ...games() }); for (const p of people.values()) if (p.guest) send(p, { t: 'games', arena: arenaNow() }); };
const laser = new LaserGame(
  (message) => { for (const f of laser.people) send(people.get(f.id), message); },
  tellGames,
);
const arena = new ArenaMatch((id, message) => send(people.get(id), message), seat, result); // Office Arena; `space: 'arena'` below is the Laser Yard
arena.build();
// Guests only play while somebody from the team is in the match. Until then, or while it's full, they wait in line, and go in by themselves in that order.
const line = new Map(), TEAM_AWAY_MS = 30_000; let seating = false, teamGone = null; // line: guest id -> what they asked to play
const teamIn = () => arena.people.some((p) => !p.guest);
/** Who has joined, or the phase, has changed: lets in whoever can go in, and tells everyone. */
function seat() {
  if (seating) return; seating = true;
  for (const [id, m] of line) { const p = people.get(id); if (!p) { line.delete(id); continue; } if (!teamIn() || !enterArena(p, m)) break; line.delete(id); p.inArena = true; }
  if (teamIn()) { clearTimeout(teamGone); teamGone = null; } else if (arena.people.length) teamGone ??= setTimeout(sendBack, TEAM_AWAY_MS); // time to come back after a reload
  seating = false; tellGames(); let place = 0; for (const id of line.keys()) send(people.get(id), { t: 'arena-wait', place: ++place, full: teamIn() });
}
/** The last of the team has left the match, so its guests go back in line. */
function sendBack() {
  teamGone = null; if (teamIn()) return; seating = true; for (const { id, look } of arena.people) { arena.leave(id); const p = people.get(id); if (p) { p.inArena = false; line.set(id, { look }); } } seating = false; seat();
}
const enterArena = (p, m) => arena.join(p.id, p.name, m.look, { bots: m.bots, level: m.level, map: m.map, minutes: m.minutes, guest: p.guest });
/** The team's part of a finished match, signed for the site to add to the all-time scores. */
function result(rows) {
  const team = rows.filter((r) => !r.bot && !r.guest).map((r) => [r.id, r.score, r.outs, r.best, r.id === rows[0].id && r.score > 0]);
  return team.length ? signResult({ id: randomUUID(), at: Date.now(), rows: team }, secret) : null;
}
let last = performance.now();
setInterval(() => {
  const now = performance.now(), real = (now - last) / 1000, dt = Math.min(0.1, real); last = now;
  arena.tick(real); laser.tick(dt);
  if (laser.running) for (const f of laser.people) { const p = people.get(f.id); if (p) Object.assign(p, { x: round(f.x), z: round(f.z), r: round(f.r), s: 0, space: 'arena', dirty: true }); }
}, 1000 / 30);

// --- Rooms -------------------------------------------------------------------------------------------
const mayEnter = (p, room) => p.room === room || p.space === room || grants.get(room)?.has(p.id);
function door(visitor, room, state, extra = {}) { send(visitor, { t: 'door', room, state, ...extra }); }
function dropKnock(room, id) { const waiting = knocks.get(room), timer = waiting?.get(id); if (timer === undefined) return false; clearTimeout(timer); waiting.delete(id); return true; }

function knock(visitor, room) {
  if (!isRoom(room) || visitor.room === room || visitor.space === room) return;
  const owner = ownerOf(room);
  if (!owner) return door(visitor, room, 'none', { where: 'away' });
  if (owner.space !== room) return door(visitor, room, 'none', { where: owner.space });
  if (!knocks.has(room)) knocks.set(room, new Map());
  if (knocks.get(room).has(visitor.id)) return;
  knocks.get(room).set(visitor.id, setTimeout(() => {
    if (!dropKnock(room, visitor.id)) return;
    door(people.get(visitor.id), room, 'none', { where: 'quiet' }); send(ownerOf(room), { t: 'knock-off', from: visitor.id });
  }, KNOCK_MS));
  door(visitor, room, 'wait'); send(owner, { t: 'knock', from: visitor.id });
}
function answer(owner, id, yes) {
  if (!owner.room || !dropKnock(owner.room, id)) return;
  const visitor = people.get(id); if (!visitor) return;
  if (yes) setOf(grants, owner.room).add(id);
  door(visitor, owner.room, yes ? 'open' : 'later');
}
function askBack(visitor, room) {
  const owner = isRoom(room) && ownerOf(room);
  if (!owner || owner === visitor || owner.space === room) return knock(visitor, room);
  setOf(atDoor, room).add(visitor.id); door(visitor, room, 'asked'); send(owner, { t: 'wanted', from: visitor.id });
}
/** The owner went out, left or changed rooms: nobody can answer, and people let in who aren't inside yet must knock again. */
function closeDoor(room, where) {
  const waiting = [...(knocks.get(room)?.keys() ?? [])]; for (const id of waiting) dropKnock(room, id);
  const invited = [...(grants.get(room) ?? [])].filter((id) => people.get(id)?.space !== room); for (const id of invited) grants.get(room).delete(id);
  for (const id of [...waiting, ...invited]) door(people.get(id), room, 'none', { where });
}

function changedSpace(p, from) {
  if (isRoom(from)) { grants.get(from)?.delete(p.id); if (p.room === from) closeDoor(from, p.space); }
  if (p.space !== p.room) return;
  for (const id of setOf(atDoor, p.room)) { const visitor = people.get(id); if (visitor) knock(visitor, p.room); }
  atDoor.delete(p.room);
}
function move(p, m) {
  if (laser.running && laser.has(p.id)) return;
  if (![m.x, m.z, m.r].every(Number.isFinite) || Math.abs(m.x) > 60 || Math.abs(m.z) > 60) return;
  const to = spaceAt(m.x, m.z);
  if ((isRoom(to) && !mayEnter(p, to)) || to === 'arena') return send(p, { t: 'back', x: p.x, z: p.z });
  const from = p.space;
  Object.assign(p, { x: round(m.x), z: round(m.z), r: round(m.r), s: Number.isFinite(m.s) ? round(Math.min(8, Math.max(0, m.s))) : 0, k: Number.isInteger(m.k) ? m.k & 15 : 0, space: to, dirty: true });
  if (from !== to) changedSpace(p, from);
}

// --- Voice -------------------------------------------------------------------------------------------
// Opus packets, passed on as they come and never kept. Each listener's copy says who is talking and how loud.
const hearers = (p) => [...people.values()].filter((o) => o.ears && o.ws.readyState === 1).map((o) => [o, loudness(p, o)]).filter(([, loud]) => loud > 0);
function speak(p, packet) {
  const now = Date.now(); if (now - (p.spokeAt ?? 0) > 1000) { p.spokeAt = now; p.spoke = 0; }
  if (!p.mic || ++p.spoke > 75 || packet.length < 2 || packet.length > 1200) return;
  for (const [other, loud] of hearers(p)) {
    if (other.ws.bufferedAmount > 24_000) continue; // a slow connection: skip rather than fall behind
    const copy = Buffer.allocUnsafe(packet.length + 5); copy.writeInt32BE(p.id, 0); copy.writeUInt8(Math.round(loud * 255), 4); packet.copy(copy, 5); other.ws.send(copy);
  }
}
/** Tells people with their mic on who can hear them. */
function tellHeard(p, force) { const ids = p.mic ? hearers(p).map(([o]) => o.id).sort((a, b) => a - b) : [], key = ids.join(); if (!force && key === p.heard) return; p.heard = key; send(p, { t: 'heard', ids }); }
setInterval(() => { for (const p of people.values()) if (p.mic) tellHeard(p); }, 250);

// --- Reception ---------------------------------------------------------------------------------------
// The receptionist's answers are worked out by the site (lib/reception.ts), which posts them here, signed. The
// people standing at the desk get them; nothing is kept. `visit` changes once the desk has been empty a while.
let visit = 1, deskUsed = false, deskSeen = 0;
const listening = () => [...people.values()].filter((p) => !p.inArena && p.ws.readyState === 1 && atDesk(p.x, p.z));
setInterval(() => { if (!deskUsed) return; const now = Date.now(); if (listening().length) deskSeen = now; else if (now - deskSeen > 60_000) { visit++; deskUsed = false; } }, 1000);
function deskNote(request, response) {
  const parts = []; let size = 0;
  request.on('data', (part) => { size += part.length; if (size > 200_000) request.destroy(); else parts.push(part); });
  request.on('error', () => {});
  request.on('end', () => {
    const body = Buffer.concat(parts).toString('utf8'), done = (status, reply) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(reply)); };
    if (!deskSigned(body, request.headers['x-desk-sign'], secret)) return done(403, {});
    let note; try { note = JSON.parse(body); } catch { return done(400, {}); }
    if (!note || Math.abs(Date.now() - note.at) > 30_000) return done(403, {});
    const near = listening(), by = people.get(note.by), here = note.by === null || near.includes(by), result = note.event && note.event.k !== 'said';
    if (note.event && (here || result)) {
      if (here) { deskUsed = true; deskSeen = Date.now(); }
      for (const p of new Set(result && by ? [...near, by] : near)) send(p, { t: 'desk', ...note.event }); // whoever asked still gets the answer after walking off
    }
    done(200, { here, visit, people: near.map(({ id, name }) => ({ id, name })) });
  });
}

// --- People ------------------------------------------------------------------------------------------
function applyTicket(p, ticket) {
  const before = p.room;
  p.exp = ticket.exp; p.name = String(ticket.name).slice(0, 80); p.look = cleanLook(ticket.look); p.room = isRoom(ticket.room) ? ticket.room : null;
  // The database gives each room to one person; a newer ticket wins over an older one still in use.
  if (p.room) for (const other of people.values()) if (other !== p && other.room === p.room) { other.room = null; all({ t: 'person', p: card(other) }); }
  if (before && before !== p.room) { closeDoor(before, 'away'); grants.delete(before); }
}
const GUESTS = 16;
/** Someone from outside with the link and password (lib/arena.ts): in Office Arena, and nowhere else. */
function arriveGuest(ws, ticket) {
  if ([...people.values()].filter((p) => p.guest && p.id !== ticket.id).length >= GUESTS) { ws.close(4003, 'Full'); return null; }
  const p = { id: ticket.id, ws, guest: true, exp: ticket.exp, name: String(ticket.name).slice(0, 40), look: null, room: null, x: START.x, z: START.z, r: 0, s: 0, k: 0, space: 'guest', inArena: false, dirty: false };
  people.set(p.id, p); send(p, { t: 'welcome', arena: arenaNow() }); return p;
}
function arrive(ws, ticket) {
  const old = people.get(ticket.id);
  if (old) { depart(old); old.ws.close(4001, 'Opened somewhere else'); }
  const was = left.get(ticket.id), p = { id: ticket.id, ws, x: START.x, z: START.z, r: 0, s: 0, k: 0, space: 'outside', room: null, dirty: false };
  if (was && was.until > Date.now()) { p.x = was.x; p.z = was.z; p.space = was.space; for (const room of was.grants) setOf(grants, room).add(p.id); }
  left.delete(p.id); applyTicket(p, ticket);
  if (isRoom(p.space) && !mayEnter(p, p.space)) Object.assign(p, { x: START.x, z: START.z, space: 'outside' });
  people.set(p.id, p);
  send(p, { t: 'welcome', x: p.x, z: p.z, people: [...people.values()].filter((o) => o !== p).map(card), ...games() });
  all({ t: 'person', p: card(p), arrived: true }, p);
  return p;
}
function depart(p) {
  if (people.get(p.id) !== p) return; if (p.guest) { people.delete(p.id); if (line.delete(p.id)) seat(); arena.leave(p.id); return; }
  const inGame = p.space === 'arena';
  left.set(p.id, { x: inGame ? START.x : p.x, z: inGame ? START.z : p.z, space: inGame ? 'outside' : p.space, grants: [...grants].filter(([, ids]) => ids.has(p.id)).map(([room]) => room), until: Date.now() + RESUME_MS });
  people.delete(p.id); laser.leave(p.id); arena.leave(p.id);
  for (const ids of grants.values()) ids.delete(p.id);
  for (const ids of atDoor.values()) ids.delete(p.id);
  for (const room of knocks.keys()) if (dropKnock(room, p.id)) send(ownerOf(room), { t: 'knock-off', from: p.id });
  if (p.room) closeDoor(p.room, 'away');
  all({ t: 'left', id: p.id });
}

/** A message someone typed, or null when it's empty or they're sending too many. */
function words(p, value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 500), now = Date.now(); if (!text) return null;
  p.said = (p.said ?? []).filter((time) => time > now - 10_000);
  if (p.said.length >= 12) { send(p, { t: 'slow' }); return null; }
  p.said.push(now); return text;
}

const handlers = {
  m: move,
  jump: (p) => all({ t: 'jump', id: p.id }, p),
  knock: (p, m) => knock(p, m.room),
  answer: (p, m) => answer(p, m.to, m.yes === true),
  askback: (p, m) => askBack(p, m.room),
  coming: (p, m) => { if (p.room && atDoor.get(p.room)?.has(m.to)) door(people.get(m.to), p.room, m.yes === true ? 'coming' : 'later'); if (p.room && m.yes !== true) atDoor.get(p.room)?.delete(m.to); },
  chat(p, m) {
    if (!isRoom(p.space) && p.space !== 'meeting') return;
    const text = words(p, m.text); if (!text) return;
    for (const other of people.values()) if (other.space === p.space) send(other, { t: 'chat', from: p.id, space: p.space, text });
  },
  /** A private message: to one person, wherever they are, and back to the sender. */
  dm(p, m) {
    if (!Number.isInteger(m.to) || m.to === p.id) return;
    const to = people.get(m.to); if (!to || to.guest) return send(p, { t: 'dm-off', to: m.to });
    const text = words(p, m.text); if (!text) return;
    send(to, { t: 'dm', from: p.id, text }); send(p, { t: 'dm', to: to.id, text });
  },
  meeting(p) { if (p.space !== 'meeting' || Date.now() - (p.called ?? 0) < 10_000) return; p.called = Date.now(); all({ t: 'called', from: p.id }, p); },
  voice(p, m) { p.ears = m.ears === true; if (!p.guest) p.inArena = m.arena === true; const was = p.mic; p.mic = m.mic === true; if (p.mic) tellHeard(p, !was); },
  todos: (p) => { if (Date.now() - (p.told ?? 0) > 500) { p.told = Date.now(); all({ t: 'todos' }, p); } },
  'laser-join': (p) => { arena.leave(p.id); if (!laser.join(p.id, p.name)) send(p, { t: 'full' }); },
  'laser-leave'(p) { if (!laser.has(p.id)) return; laser.leave(p.id); if (p.space === 'arena') Object.assign(p, { x: START.x, z: START.z, space: 'outside', dirty: true }); },
  'laser-again': (p) => { if (laser.has(p.id)) laser.again(); },
  gm: (p, m) => laser.move(p.id, m.x, m.z, m.r, m.l, Date.now()),
  gf: (p, m) => laser.fire(p.id, m.dx, m.dz),
  'arena-join'(p, m) {
    if (!p.guest) { handlers['laser-leave'](p); if (!enterArena(p, m)) send(p, { t: 'arena-full' }); return; }
    if (arena.has(p.id)) arena.leave(p.id); p.inArena = false; line.set(p.id, m); seat(); // asking again keeps their place
  },
  'arena-leave'(p) { if (line.delete(p.id)) seat(); arena.leave(p.id); },
  'arena-revive': (p) => arena.revive(p.id),
  'arena-bots': (p, m) => arena.setBots(p.id, m.n, m.level),
  ai: (p, m) => arena.input(p.id, m),
};

const GUEST_MAY = new Set(['voice', 'arena-join', 'arena-leave', 'arena-bots', 'arena-revive', 'ai']);

// --- Connections -------------------------------------------------------------------------------------
const loopback = (host) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host);
/** Browsers say which site opened the connection; only our own may (any local port in development). */
function ownSite(request) {
  const host = request.headers.host ?? '', origin = request.headers.origin;
  if (!origin) return false;
  try { const from = new URL(origin).host; return from === host || (loopback(from) && loopback(host)); } catch { return false; }
}
const server = createServer((request, response) => { if (request.method === 'POST' && request.url === '/desk') return deskNote(request, response); response.writeHead(request.url === '/health' ? 200 : 404, { 'Content-Type': 'text/plain' }); response.end(request.url === '/health' ? 'ok' : 'Not found'); });
const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
server.on('upgrade', (request, socket, head) => {
  if (!ownSite(request)) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
  sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request));
});
sockets.on('connection', (ws) => {
  let person = null, count = 0, since = Date.now();
  ws.alive = true; ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  const hello = setTimeout(() => ws.close(4003, 'No ticket'), 8000);
  ws.on('message', (data, binary) => {
    const now = Date.now(); if (now - since > 1000) { since = now; count = 0; }
    if (binary && person) { if (people.get(person.id) === person) speak(person, data); return; }
    if (binary || ++count > MESSAGES_PER_SECOND * 2) return ws.close(1008, 'Too many messages');
    let m; try { m = JSON.parse(data.toString()); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' || m.t === 'renew') {
      const ticket = readTicket(m.ticket, secret);
      if (!ticket || (person && person.id !== ticket.id)) return ws.close(4003, 'Ticket not accepted');
      clearTimeout(hello);
      if (!person) { const old = ticket.guest && people.get(ticket.id); if (old) { depart(old); old.ws.close(4001, 'Opened somewhere else'); } person = ticket.guest ? arriveGuest(ws, ticket) : arrive(ws, ticket); } else if (person.guest) person.exp = ticket.exp; else if (people.get(person.id) === person) { const seen = JSON.stringify([person.name, person.room, person.look]); applyTicket(person, ticket); if (seen !== JSON.stringify([person.name, person.room, person.look])) all({ t: 'person', p: card(person) }); }
      return;
    }
    if (person && people.get(person.id) === person && Object.hasOwn(handlers, m.t) && (!person.guest || GUEST_MAY.has(m.t))) handlers[m.t](person, m);
  });
  ws.on('close', () => { clearTimeout(hello); if (person) depart(person); });
});
setInterval(() => {
  const moved = [...people.values()].filter((p) => p.dirty); if (!moved.length) return;
  for (const p of moved) p.dirty = false;
  all({ t: 'pos', p: moved.map((p) => [p.id, p.x, p.z, p.r, p.s, p.k]) });
}, 100);
setInterval(() => {
  const now = Date.now();
  for (const p of people.values()) if (p.exp * 1000 < now) p.ws.close(4003, 'Ticket ran out');
  for (const [id, was] of left) if (was.until < now) left.delete(id);
  for (const ws of sockets.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
}, 25_000);

server.on('error', (error) => { console.error(`The office live service could not start: ${error.message}`); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`Office live service on 127.0.0.1:${port}`));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { for (const ws of sockets.clients) ws.close(1012, 'Restarting'); server.close(); setTimeout(() => process.exit(0), 300); });
