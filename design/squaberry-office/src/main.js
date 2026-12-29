import * as THREE from 'three';
import { PEOPLE, SKINS, TOPS, HATS, MANNERS, GAMES, replyTo } from './data.js';
import { buildWorld, ARENA } from './world.js';
import { Avatar } from './avatar.js';
import { createGame } from './game.js';
import { sound, play } from './sound.js';
import sendIcon from 'lucide-static/icons/send.svg';

const $ = (id) => document.getElementById(id), body = document.body;
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) k === 'class' ? (n.className = v) : k === 'html' ? (n.innerHTML = v) : k.startsWith('on') ? n.addEventListener(k.slice(2), v) : v === true ? n.setAttribute(k, '') : v !== false && v != null && n.setAttribute(k, v); n.append(...kids.filter((k) => k != null)); return n; };
const motion = matchMedia('(prefers-reduced-motion: reduce)'), still = () => motion.matches;
const person = (id) => PEOPLE.find((p) => p.id === id);
const after = (ms, fn) => setTimeout(fn, ms);

// ---------- State ----------
const todos = Object.fromEntries(PEOPLE.map((p) => [p.id, p.todos.map((text, i) => ({ text, done: i === 0 && p.id !== 'ali' }))]));
const S = { mode: 'intro', me: null, name: '', look: null, here: 'outside', others: [], chats: {}, typing: {}, visit: null, visited: false, homeTime: 0, meeting: false, sitting: null, list: false, world: null };
const chat = (sp) => (S.chats[sp] ??= []);
const inRoom = (sp) => S.others.filter((n) => n.space === sp);
const subs = new Set(); const emit = () => subs.forEach((f) => f());
const say = (text) => { const t = el('div', { class: 'toast' }, text); $('toasts').append(t); after(3800, () => t.remove()); while ($('toasts').children.length > 2) $('toasts').firstChild.remove(); };
const placeName = (sp) => ({ hall: 'the corridor', outside: 'outside', meeting: 'the meeting room', arena: 'the Laser Yard', moving: 'on the way' })[sp] || `${person(sp).first}’s room`;
const title = (sp) => ({ hall: 'Corridor', outside: 'Outside', meeting: 'Meeting room', arena: 'Laser Yard' })[sp] || (sp === S.me?.id ? 'Your room' : `${person(sp).first}’s room`);

// ---------- Colleagues (simulated) ----------
const homeOf = (n) => { const s = W?.rooms[n.p.id].seat || {}; return { space: n.p.id, ...s, sit: true }; };
function moveNpc(n, dest, cb) {
  const token = (n.token = (n.token || 0) + 1), arrive = () => { if (n.token !== token) return; n.space = dest.space; n.path = null; n.cb = null; if (n.av && dest.x != null) { n.av.pos.set(dest.x, 0.05, dest.z); n.av.sitting = !!dest.sit; n.rot = dest.rot ?? n.rot; if (S.list) n.av.root.rotation.y = n.rot; } emit(); cb?.(); };
  if (!n.av || S.list || S.mode === 'game') { n.space = 'moving'; emit(); after(1100, arrive); return; }
  if (n.av.sitting && n.dest?.stand) n.av.pos.set(n.dest.stand.x, 0.05, n.dest.stand.z);
  n.av.sitting = false; n.av.wantArm = 0; n.space = 'moving'; n.dest = dest; const goal = dest.stand || dest;
  n.path = W.nav.path(n.av.pos.x, n.av.pos.z, goal.x, goal.z); n.cb = arrive; if (!n.path) arrive(); emit();
}
function bubble(who, text, ms = 3600) { const t = who.tag; if (!t) return; t.bub.textContent = text; clearTimeout(t.timer); t.timer = after(ms, () => { t.bub.textContent = ''; }); }

// ---------- Knocking ----------
const doorOf = (id) => W?.doors[id];
const setDoor = (n, state) => { n.door = state; emit(); };
function grant(n, words) {
  if (n.space !== n.p.id) return setDoor(n, 'none');
  const d = doorOf(n.p.id); if (d) d.permitted = true; bubble(n, words); play.pop(); n.words = words; setDoor(n, 'open');
  if (S.here !== 'hall') say(`${n.p.first}: ${words}`);
}
function knock(n) {
  setDoor(n, 'wait'); play.knock(); const d = doorOf(n.p.id); if (d) d.shake = 1;
  if (me?.av && !S.list) { me.av.wantArm = 1; after(700, () => { me.av.wantArm = 0; }); me.rot = d.into < 0 ? Math.PI : 0; }
  after(1300, () => {
    if (n.space !== n.p.id) return setDoor(n, 'none');
    if (n.manner !== 'busy' || n.freeNow) return grant(n, 'Come in!');
    n.words = 'On a call. One moment.'; bubble(n, n.words); play.pop(); setDoor(n, 'busy'); after(4200, () => { n.freeNow = true; grant(n, 'Done. Come in now.'); });
  });
}
function askBack(n) { n.words = 'On my way.'; setDoor(n, 'coming'); bubble(n, n.words); play.pop(); moveNpc(n, homeOf(n), () => { if (n.door === 'coming') grant(n, 'I’m here. Come in!'); }); }
function doorView(n) {
  const name = `${n.p.first}’s room`, go = () => enterRoom(n);
  switch (n.door) {
    case 'wait': return { key: 'wait', title: name, text: 'Knock, knock…', acts: [] };
    case 'busy': return { key: 'busy', title: name, text: `“${n.words}”`, acts: [] };
    case 'none': return { key: 'none', title: 'No answer', text: `${n.p.first} is in ${n.space === 'moving' ? 'the corridor' : placeName(n.space)}.`, acts: [[`Ask ${n.p.first} back`, () => askBack(n)]] };
    case 'coming': return { key: 'coming', title: name, text: `“${n.words}”`, acts: [] };
    case 'open': return { key: 'open' + n.words, title: name, text: `“${n.words}”`, acts: [['Go in', go]] };
    default: return { key: 'idle', title: name, text: 'The door is closed.', acts: [['Knock', () => knock(n)]] };
  }
}
function enterRoom(n) { if (S.list || !W) return moveMe(n.p.id); const v = W.rooms[n.p.id].visit; walkTo(v.x, v.z, () => { me.rot = v.rot; cam.turn = v.rot + Math.PI; }); }

// ---------- Someone knocks on your door ----------
function tickVisits(sec) {
  if (S.mode === 'intro' || S.mode === 'game') return;
  if (S.here !== S.me.id) { S.homeTime = 0; return; }
  S.homeTime += sec; if (S.homeTime < 9 || S.visited || S.visit) return;
  const n = S.others.find((o) => o.manner === 'welcome' && o.space === o.p.id); if (!n) return;
  S.visited = true; S.visit = { n, stage: 'coming' }; const d = W?.doors[S.me.id];
  moveNpc(n, { space: 'hall', ...(d ? { x: d.outer.x, z: d.outer.z - d.into * 0.25, rot: d.into < 0 ? Math.PI : 0 } : {}) }, () => {
    if (S.visit?.n !== n) return; S.visit.stage = 'knocking'; play.knock(); if (d) d.shake = 1; bubble(n, 'Knock, knock'); if (n.av) { n.av.wantArm = 1; after(800, () => { n.av.wantArm = 0; }); } emit();
  });
}
function answerVisit(yes) {
  const { n } = S.visit; if (!yes) { S.visit = null; bubble(n, 'No problem. Later!'); play.pop(); moveNpc(n, homeOf(n)); return emit(); }
  S.visit.stage = 'in'; emit(); const v = W?.rooms[S.me.id].visit || {}; moveNpc(n, { space: S.me.id, ...v }, () => greet(n, S.me.id, 'Salam! Quick one: what’s first today?'));
}
function endVisit() { const v = S.visit; if (!v) return; S.visit = null; moveNpc(v.n, homeOf(v.n)); emit(); }
const visitView = () => (S.visit?.stage === 'knocking' ? { key: 'visit', title: `${S.visit.n.p.first} is knocking`, text: 'Let them in?', acts: [['Come in', () => answerVisit(true)], ['Not now', () => answerVisit(false)]] } : null);

// ---------- Chat ----------
function post(sp, from, text) { chat(sp).push({ from, text }); if (from !== 'me') play.pop(); emit(); }
function greet(n, sp, text) { if (n.space !== sp || S.here !== sp) return; bubble(n, text); post(sp, n, text); }
function send(sp, text) {
  post(sp, 'me', text); if (me) bubble(me, text);
  const here = inRoom(sp); if (!here.length) return; const n = here[(S.turn = (S.turn || 0) + 1) % here.length];
  S.typing[sp] = n; emit();
  after(1000 + Math.random() * 700, () => {
    S.typing[sp] = null; if (n.space === sp) { const r = replyTo(text, n.p, todos[n.p.id].filter((t) => !t.done).map((t) => t.text)); bubble(n, r); post(sp, n, r); } else emit();
    if (S.visit?.n === n && /\b(bye|later|see you)\b/i.test(text)) after(1600, endVisit);
  });
}
function chatBox(sp) {
  const log = el('div', { class: 'log', role: 'log', 'aria-label': 'Chat', tabindex: '0' }), input = el('input', { type: 'text', maxlength: '160', placeholder: 'Say something', 'aria-label': 'Message' });
  const form = el('form', { onsubmit: (e) => { e.preventDefault(); const t = input.value.trim(); if (t) { input.value = ''; send(sp, t); } } }, input, el('button', { class: 'btn', 'aria-label': 'Send', html: sendIcon }));
  const box = el('div', { class: 'chat' }, log, form), quiet = el('p', { class: 'quiet' }), wrap = el('div', {}, box, quiet); let n = 0, typing = null;
  const update = () => {
    const here = inRoom(sp), open = here.length > 0 && S.here === sp; box.hidden = !open; quiet.hidden = open; quiet.textContent = S.here === sp ? 'Nobody else is here yet. Chat opens when someone joins you.' : '';
    const msgs = chat(sp), t = S.typing[sp]; if (n === msgs.length && typing === t) return; log.querySelector('.typing')?.remove();
    for (; n < msgs.length; n++) { const m = msgs[n]; log.append(m.from === 'me' ? el('p', { class: 'msg mine' }, m.text) : el('p', { class: 'msg' }, el('small', {}, m.from.p.first), m.text)); }
    if (t) log.append(el('p', { class: 'msg typing' }, `${t.p.first} is typing…`)); typing = t; log.scrollTop = log.scrollHeight;
  };
  update(); return { node: wrap, update };
}
function todoList(id) {
  const mine = id === S.me.id, rows = todos[id].map((t) => { const box = mine ? el('input', { type: 'checkbox', onchange: () => { t.done = box.checked; play.tick(); W?.boards[id].redraw(); emit(); if (todos[id].every((x) => x.done)) say('All done for today!'); } }) : el('em'); const text = el('span', {}, t.text); return { t, box, text, li: el('li', {}, el(mine ? 'label' : 'div', {}, box, text)) }; });
  const node = el('ul', { class: 'todo', 'aria-label': 'To-dos for today' }, ...rows.map((r) => r.li)), update = () => rows.forEach((r) => { if (mine) r.box.checked = r.t.done; r.text.className = r.t.done ? 'is-done' : ''; r.li.firstChild.classList.toggle('is-done', !mine && r.t.done); });
  update(); return { node, update };
}
const left = (id) => { const n = todos[id].filter((t) => !t.done).length; return n ? `${n} left today` : 'All done today'; };

// ---------- Meeting ----------
function callMeeting() {
  S.meeting = true; S.visit = null; say('Everyone is on the way'); let here = 0; const seats = W?.rooms.meeting.seats || [], order = [0, 2, 3, 1];
  S.others.forEach((n, i) => { const s = seats[n.manner === 'meeting' ? 1 : order[i]]; if (n.space === 'meeting') { here++; return; } n.door = null; const d = doorOf(n.p.id); if (d) d.permitted = false; moveNpc(n, { space: 'meeting', ...s, sit: true }, () => { if (++here === S.others.length && S.meeting) { say('Everyone is here'); greet(S.others[0], 'meeting', 'Right, who wants to start?'); } }); });
  emit();
}
function endMeeting() { if (!S.meeting) return; S.meeting = false; S.others.forEach((n) => { if (n.manner !== 'meeting') moveNpc(n, homeOf(n)); }); emit(); }

// ---------- Moving between rooms ----------
function arrived(sp, from) {
  S.here = sp; $('where').textContent = title(sp);
  const was = S.others.find((n) => n.p.id === from); if (was) { was.door = null; const d = doorOf(from); if (d) d.permitted = false; }
  if (from === S.me.id && S.visit) after(1200, endVisit); if (from === 'meeting') endMeeting();
  const n = S.others.find((o) => o.p.id === sp); if (n && n.space === sp && !chat(sp).length) after(700, () => greet(n, sp, ['Come in, have a seat.', 'Good timing! What’s up?', 'Hey! I was about to call you.', 'Thanks for waiting.'][S.others.indexOf(n)]));
  if (sp === 'meeting') { const m = inRoom('meeting')[0]; if (m && !chat(sp).length) after(700, () => greet(m, sp, 'I’m just setting up. Shall we call everyone in?')); }
  buildPanel(); emit();
}
/** Jump straight to a room (used by the list). */
function moveMe(sp) {
  const from = S.here; stand(); if (W) { const r = W.rooms[sp], p = sp === 'meeting' ? { x: 4, z: 3.4 } : sp === 'hall' ? { x: -2.5, z: 1 } : sp === S.me.id ? r.seat.stand : r.visit; me.av.pos.set(p.x, 0.05, p.z); me.rot = p.rot || 0; me.path = null; snapCam = true; }
  if (from !== sp) arrived(sp, from);
}

// ---------- Side panel ----------
let panelBits = [];
function buildPanel() {
  const sp = S.here, p = person(sp), show = S.mode === 'office' && !S.list && (p || sp === 'meeting'); $('panel').hidden = !show; panelBits = []; if (!show) return sheet();
  const b = $('panel-body'); b.textContent = ''; if (p) { const t = todoList(sp); panelBits.push(t); b.append(t.node); } const c = chatBox(sp); panelBits.push(c); b.append(c.node);
  setPanel(!narrow()); updatePanel();
}
function updatePanel() { if ($('panel').hidden) return; const sp = S.here, p = person(sp); $('panel-title').textContent = title(sp); const here = inRoom(sp).map((n) => n.p.first); $('panel-sub').textContent = p ? left(sp) : here.length ? `${here.join(', ')} ${here.length > 1 ? 'are' : 'is'} here` : 'Nobody is here'; panelBits.forEach((x) => x.update()); }
subs.add(updatePanel);
const narrow = () => innerWidth <= 760;
const sheet = () => body.classList.toggle('has-sheet', narrow() && !$('panel').hidden && !$('panel').classList.contains('is-shut'));
function setPanel(open) { $('panel').classList.toggle('is-shut', !open); $('panel-toggle').setAttribute('aria-expanded', open); sheet(); }
$('panel-toggle').onclick = () => { setPanel($('panel').classList.contains('is-shut')); updatePanel(); };

// ---------- Prompt card ----------
let promptKey = '', promptActs = [];
const looseMouse = () => { if (document.pointerLockElement) document.exitPointerLock(); };
function showPrompt(v) {
  const key = v ? v.title + v.key : ''; if (key === promptKey) return; promptKey = key; const p = $('prompt'); p.hidden = !v; promptActs = v?.acts || []; if (!v) return; const had = p.contains(document.activeElement);
  p.replaceChildren(el('div', {}, el('b', {}, v.title), v.text ? el('p', {}, v.text) : null), ...(v.acts.length ? [el('div', { class: 'acts' }, ...v.acts.map(([label, fn], i) => el('button', { type: 'button', class: 'btn' + (i ? ' ghost' : ''), onclick: fn }, i < 2 ? el('kbd', {}, i ? 'Q' : 'E') : null, label)))] : []));
  if (had) p.querySelector('button')?.focus();
}
const near = (a, r) => Math.hypot(a.x - me.av.pos.x, a.z - me.av.pos.z) < r;
function currentPrompt() {
  if (S.mode !== 'office' || S.list || $('games').open) return null; const v = S.here === S.me.id && visitView(); if (v) return v;
  if (S.sitting) return { key: 'sit', title: S.here === 'meeting' ? 'In the meeting' : 'At your desk', text: '', acts: [...(S.here === 'meeting' && !S.meeting ? [['Call everyone in', callMeeting]] : []), ['Stand up', stand]] };
  if (S.here === 'hall') {
    const n = S.others.map((o) => [o, W.doors[o.p.id]]).filter(([, d]) => near(d, 1.9)).sort((a, b) => Math.abs(a[1].x - me.av.pos.x) - Math.abs(b[1].x - me.av.pos.x))[0]; if (n) return doorView(n[0]);
    if (near(W.gamesDoor, 1.7)) return { key: 'g', title: 'Games', text: `${GAMES.reduce((t, g) => t + g.joined.length, 0)} people have joined.`, acts: [['Pick a game', openGames]] };
    if (near(W.coffee, 1.7) && !me.av.mug.visible) return { key: 'c', title: 'Coffee bar', text: 'Fresh pot.', acts: [['Take a cup', () => { me.av.mug.visible = true; play.tick(); say('Coffee in hand'); }]] };
  }
  if (S.here === S.me.id && near(W.rooms[S.me.id].seat, 2.1)) return { key: 'd', title: 'Your desk', text: left(S.me.id), acts: [['Sit down', () => sit(W.rooms[S.me.id].seat)]] };
  if (S.here === 'meeting' && near(W.rooms.meeting.spot, 3.6)) return { key: 'm' + S.meeting, title: 'Meeting table', text: '', acts: [S.meeting ? ['End the meeting', endMeeting] : ['Call everyone in', callMeeting], ['Take a seat', () => sit(W.rooms.meeting.seats.slice(4).sort((a, b) => Math.hypot(a.x - me.av.pos.x, a.z - me.av.pos.z) - Math.hypot(b.x - me.av.pos.x, b.z - me.av.pos.z))[0])]] };
  if (S.here === 'outside' && near(W.playPad, 1.9)) return { key: 'p', title: 'Laser Yard', text: 'Games start here.', acts: [['Pick a game', openGames]] };
  return null;
}
function sit(seat) { S.sitting = seat; me.path = null; me.av.pos.set(seat.x, 0.05, seat.z); me.av.sitting = true; me.rot = seat.rot; cam.yaw = S.fp ? seat.rot + Math.PI : cam.yaw; cam.look = -0.12; if (!narrow()) setPanel(true); }
function stand() { if (!S.sitting) return; me.av.pos.set(S.sitting.stand.x, 0.05, S.sitting.stand.z); me.av.sitting = false; S.sitting = null; }

// ---------- Games door ----------
let joining = null;
function openGames() { joining = null; keys.clear(); looseMouse(); renderGames(); if (!$('games').open) $('games').showModal(); }
function renderGames() {
  $('games-cards').replaceChildren(...GAMES.map((g) => {
    const who = g.joined.map((i) => S.others[i].p), mine = joining === g.id, count = who.length + (mine ? 1 : 0);
    return el('section', { class: 'game', style: `--c1:${g.c[0]};--c2:${g.c[1]}` }, el('h3', {}, g.name), el('p', {}, g.line),
      el('div', { class: 'who' }, ...(mine ? [el('i', { style: '--c:#fffffd', title: S.name }, S.name[0].toUpperCase())] : []), ...who.map((p) => el('i', { style: `--c:${p.accent}`, title: p.first }, p.first[0])), ...Array.from({ length: g.max - count }, () => el('i', { class: 'free' })), el('span', {}, `${count} of ${g.max} joined`)),
      g.href ? el('a', { class: 'btn', href: g.href, target: '_blank' }, 'Join') : g.soon ? el('button', { type: 'button', class: 'btn', disabled: true }, g.soon) : el('button', { type: 'button', class: 'btn', disabled: !!joining, onclick: () => join(g) }, mine ? (count === g.max ? 'Starting…' : 'Waiting for players…') : 'Join'));
  }));
}
function join(g) {
  joining = g.id; const base = [...g.joined], add = () => { if (joining !== g.id) { g.joined = base; return; } if (g.joined.length + 1 < g.max) { g.joined = [...g.joined, [0, 1, 2, 3].find((i) => !g.joined.includes(i))]; play.pop(); renderGames(); return after(850, add); } after(500, () => { const team = g.joined.map((i) => S.others[i]); g.joined = base; if (joining !== g.id) return; $('games').close(); startGame(team); }); };
  play.tick(); renderGames(); after(900, add);
}
$('games-close').onclick = () => $('games').close(); $('games').addEventListener('close', () => { joining = null; });

// ---------- Laser game ----------
let game = null, saved = null;
function startGame(team) {
  stand(); document.activeElement?.blur(); saved ??= { me: me.av.pos.clone(), others: S.others.map((n) => ({ pos: n.av.pos.clone(), rot: n.av.root.rotation.y, sit: n.av.sitting })), from: S.here }; S.team = team; S.mode = 'game'; body.classList.add('is-game'); me.path = null; keys.clear(); aim = null;
  const watch = S.others.find((n) => !team.includes(n)); if (watch) { watch.av.sitting = false; watch.av.pos.set(ARENA.cx, 0, ARENA.z1 + 0.9); watch.av.root.rotation.y = Math.PI; watch.av.wantArm = 1; }
  $('hud').hidden = false; $('result').hidden = true; $('fire').hidden = !body.classList.contains('is-touch'); $('feed').textContent = ''; $('t0').textContent = `You and ${team[0].p.first}`; $('t1').textContent = `${team[1].p.first} and ${team[2].p.first}`; setKeys(); buildPanel(); showPrompt(null); snapCam = true; game.start(me.av, team); say(body.classList.contains('is-touch') ? 'Stay on your side. Hold Fire.' : 'Stay on your side. Click or F to fire, Space to jump.');
}
function stopGame() {
  game.stop(); S.mode = 'office'; body.classList.remove('is-game'); $('hud').hidden = true; $('fire').hidden = true; S.others.forEach((n, i) => { const o = saved.others[i]; n.av.pos.copy(o.pos); n.av.root.rotation.y = n.rot = o.rot; n.av.sitting = o.sit; n.av.wantArm = 0; });
  me.av.pos.copy(saved.me); saved = null; snapCam = true; setKeys(); buildPanel(); emit();
}
const hud = { onHud(g, line) { $('s0').textContent = g.score[0]; $('s1').textContent = g.score[1]; $('clock').textContent = Math.ceil(g.left); if (line) $('feed').textContent = line; }, onCount(n) { $('count').textContent = n > 0 ? n : n === 0 ? 'Go!' : ''; if (n <= 0) after(700, () => { $('count').textContent = ''; }); },
  onEnd(g) { const [a, b] = g.score; $('result-title').textContent = a > b ? 'You win!' : a < b ? 'They win' : 'A draw'; $('result-text').textContent = `${a} to ${b}. ${a > b ? 'Nice shooting.' : 'One more go?'}`; looseMouse(); $('result').hidden = false; $('again').focus(); } };
$('quit').onclick = $('leave').onclick = stopGame; $('again').onclick = () => startGame(S.team);

// ---------- List view: the same office without 3D ----------
let cards = [];
function buildList() {
  const wrap = $('cards'); wrap.textContent = ''; cards = [];
  $('list-lead').textContent = W ? 'The same office without the 3D.' : 'This browser can’t show the 3D office, so here is the simple version.';
  for (const p of [S.me, ...S.others.map((n) => n.p), null]) {
    const sp = p ? p.id : 'meeting', n = S.others.find((o) => o.p === p), state = el('p', { class: 'state', role: 'status' }), acts = el('div', { class: 'acts' }), t = p && todoList(sp), c = chatBox(sp); let key = null;
    const card = el('section', { class: 'room', style: `--c:${p ? p.accent : '#8fb0ff'}` }, el('h3', {}, title(sp)), state, t?.node, c.node, acts); wrap.append(card);
    cards.push(() => {
      const here = S.here === sp; card.classList.toggle('is-here', here); t?.update(); c.update(); let v;
      if (here) { v = (p === S.me && visitView()) || { key: 'here', text: 'You are here.', acts: sp === 'meeting' ? [S.meeting ? ['End the meeting', endMeeting] : ['Call everyone in', callMeeting], ['Leave', () => moveMe('hall')]] : [['Leave', () => moveMe('hall')]] }; if (v.key === 'visit') v = { ...v, text: `${v.title}.` }; } else if (n) { v = doorView(n); if (v.key === 'none') v = { ...v, text: `No answer. ${v.text}` }; } else { const m = inRoom('meeting').map((o) => o.p.first); v = p ? { key: 'go', text: 'Your desk is ready.', acts: [['Go to your room', () => moveMe(sp)]] } : { key: 'go' + m, text: m.length ? `${m.join(', ')} ${m.length > 1 ? 'are' : 'is'} here. No need to knock.` : 'Empty. No need to knock.', acts: [['Go in', () => moveMe(sp)]] }; }
      const k = v.key + S.meeting; if (k === key) return; key = k; state.textContent = v.text; const had = card.contains(document.activeElement) && document.activeElement.closest('.acts'); acts.replaceChildren(...v.acts.map(([label, fn], i) => el('button', { type: 'button', class: 'btn small' + (i ? ' ghost' : ''), 'aria-label': `${label}${n || !p ? `, ${title(sp)}` : ''}`, onclick: fn }, label))); if (had) (acts.querySelector('button') || state).focus?.();
    });
  }
  cards.forEach((f) => f());
}
subs.add(() => S.list && cards.forEach((f) => f()));
function setList(on) {
  if (S.mode === 'game') return; looseMouse(); S.list = on; body.classList.toggle('is-list', on); $('list').hidden = !on; for (const b of document.querySelectorAll('.tools [data-act=list]')) b.setAttribute('aria-pressed', on); $('list-label').textContent = on ? '3D view' : 'List view'; $('stage').style.visibility = on ? 'hidden' : '';
  if (on) { buildList(); showPrompt(null); $('list').scrollTop = 0; } else { snapCam = true; for (const n of S.others) if (n.av) n.av.root.rotation.y = n.rot; } buildPanel();
}

// ---------- Start screen ----------
const store = { get() { try { return JSON.parse(localStorage.getItem('sq-office') || 'null'); } catch { return null; } }, set(v) { try { localStorage.setItem('sq-office', JSON.stringify(v)); } catch { /* private window */ } } };
const old = store.get(), pick = { room: person(old?.room) ? old.room : 'shoaib', skin: +old?.skin || 0, top: +old?.top || 0, hat: HATS.some((h) => h.id === old?.hat) ? old.hat : 'hair' }; if (!old) pick.skin = 1;
$('name').value = String(old?.name || '').slice(0, 16);
function radios(id, key, items) { $(id).replaceChildren(...items.map(([v, label, color]) => el('label', { class: 'pick', style: color ? `--c:${color}` : null }, el('input', { type: 'radio', name: key, value: v, checked: String(pick[key]) === String(v), 'aria-label': label, onchange: () => { pick[key] = typeof pick[key] === 'number' ? +v : v; me?.av?.setLook(pick); } }), el('span', {}, color ? '' : label)))); }
radios('pick-room', 'room', PEOPLE.map((p) => [p.id, p.first])); radios('pick-skin', 'skin', SKINS.map((c, i) => [i, `Skin tone ${i + 1}`, c])); radios('pick-top', 'top', TOPS.map((t, i) => [i, t.name, t.hex])); radios('pick-hat', 'hat', HATS.map((h) => [h.id, h.name]));
$('name').oninput = () => { if (me?.tag) me.tag.name.textContent = $('name').value.trim() || 'You'; };
let asList = false;
function begin() {
  S.name = $('name').value.trim() || 'You'; S.look = { ...pick }; store.set({ name: S.name, ...pick });
  const again = S.me?.id === pick.room && S.others.length;
  if (!again) {
    S.others.forEach((n) => { n.av?.root.removeFromParent(); n.tag?.node.remove(); n.token++; }); S.me = person(pick.room); S.chats = {}; S.visit = null; S.visited = false; S.meeting = false; S.sitting = null; if (me?.av) me.av.sitting = false;
    S.others = PEOPLE.filter((p) => p !== S.me).map((p, i) => ({ p, manner: MANNERS[i], space: MANNERS[i] === 'meeting' ? 'meeting' : p.id, door: null, rot: 0, token: 0 }));
    if (W) for (const d of Object.values(W.doors)) d.permitted = d.person === S.me;
    if (W) for (const n of S.others) { n.av = new Avatar(n.p.look); scene.add(n.av.root); n.tag = makeTag(n.p.first, n.p.accent); const s = n.manner === 'meeting' ? { space: 'meeting', ...W.rooms.meeting.seats[1], sit: true } : homeOf(n); n.dest = s; n.av.pos.set(s.x, 0.05, s.z); n.av.sitting = true; n.av.sit = 1; n.rot = n.av.root.rotation.y = s.rot; }
    S.here = W ? W.spaceAt(me.av.pos.x, me.av.pos.z) : 'hall';
  }
  S.mode = 'office'; body.classList.remove('is-intro'); $('intro').hidden = true; if (me?.tag) me.tag.name.textContent = S.name; $('where').textContent = title(S.here); setKeys(); document.activeElement?.blur();
  if (!W || asList) setList(true); else { buildPanel(); if (!again) say(narrow() ? 'Tap the ground to walk there' : 'Walk up the path to the front door'); } asList = false;
}
$('intro').onsubmit = (e) => { e.preventDefault(); begin(); };
function openIntro() { if (S.mode !== 'office') return; if (S.list) setList(false); looseMouse(); stand(); S.mode = 'intro'; body.classList.add('is-intro'); $('intro').hidden = false; $('enter').textContent = 'Save and carry on'; showPrompt(null); $('panel').hidden = true; sheet(); if (me) me.path = null; $('name').focus(); }
for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('click', () => {
  const a = b.dataset.act; if (a === 'sound') { sound.on = !sound.on; b.setAttribute('aria-pressed', sound.on); play.tick(); } if (a === 'look') openIntro(); if (a === 'view') setView(!S.fp);
  if (a === 'list') { if (S.mode === 'intro') { asList = true; if (!$('name').value.trim()) $('name').value = person(pick.room).first; begin(); } else if (W) setList(!S.list); }
});
const setKeys = () => { $('keys').textContent = S.fp ? (S.mode === 'game' ? 'Click to aim and fire, Shift to run, Space to jump' : 'Click to look around, Esc for the mouse, V for top view') : S.mode === 'game' ? 'WASD to move, click or F to fire, Shift to run, Space to jump' : 'WASD to walk, Shift to run, Space to jump, V for first person'; };

// ---------- 3D ----------
let W = null, me = null, scene, camera, renderer, snapCam = true, aim = null; const keys = new Set(), cam = { yaw: 0, tilt: 0, zoom: 1, pitch: 0.2, look: 0, dist: 7, x: 0, y: 1.4, z: 0, sx: 0, sy: 0 }, stick = { x: 0, y: 0, fire: false };
function makeTag(name, color, mine) { const b = el('b', { style: `--c:${color}` }, name), bub = el('span'), node = el('div', { class: 'tag' + (mine ? ' is-me' : '') }, bub, b); $('labels').append(node); return { node, name: b, bub }; }
function walkTo(x, z, cb) { if (S.sitting) stand(); const p = W.nav.path(me.av.pos.x, me.av.pos.z, x, z); if (!p) return; me.path = p; me.done = cb; me.stuck = 0; marker.position.set(p.at(-1).x, 0.07, p.at(-1).z); marker.visible = true; }
let marker;
/** Top view or first person. */
function setView(fp) { S.fp = fp; body.classList.toggle('is-fp', fp); document.querySelector('[data-act=view]').setAttribute('aria-pressed', fp); $('view-label').textContent = fp ? 'Top view' : 'First person'; if (fp) { cam.yaw = S.mode === 'game' ? -Math.PI / 2 : me.av.root.rotation.y + Math.PI; cam.look = 0; } else { looseMouse(); cam.yaw = 0; } snapCam = true; setKeys(); }
const doJump = () => { if (S.mode === 'intro' || S.list || $('games').open) return; if (S.sitting) stand(); if (me.av.jump()) play.jump(); };

function init3d() {
  const canvas = $('view'); renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene(); const HZ = '#6d5a94'; scene.fog = new THREE.Fog(HZ, 38, 95); camera = new THREE.PerspectiveCamera(42, 1, 0.3, 260); scene.add(camera);
  const gun = new THREE.Group(), gm = (g, c, x, y, z) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })); m.position.set(x, y, z); gun.add(m); return m; }; gm(new THREE.BoxGeometry(0.07, 0.09, 0.34), '#fffffd', 0, 0, 0); gm(new THREE.BoxGeometry(0.03, 0.03, 0.2), '#8fb0ff', 0, 0.055, -0.06); gm(new THREE.SphereGeometry(0.06, 12, 10), '#d9a577', 0, -0.07, 0.1); gun.position.set(0.24, -0.2, -0.55); gun.visible = false; camera.add(gun);
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); for (const [s, k] of [[0, '#1d1a33'], [0.28, '#3a2f6b'], [0.42, '#7a5aa8'], [0.485, '#e08aa6'], [0.5, '#f5a878'], [0.503, HZ], [1, HZ]]) gr.addColorStop(s, k); g.fillStyle = gr; g.fillRect(0, 0, 4, 256); const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 32), new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, fog: false, toneMapped: false })); sky.position.x = 10; scene.add(sky);
  scene.add(new THREE.HemisphereLight('#e6dcff', '#6b5a7e', 1.9)); const sun = new THREE.DirectionalLight('#ffe3c8', 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3; scene.add(sun, sun.target);
  W = buildWorld(scene, PEOPLE, (id) => todos[id]); S.world = W;
  me = { av: new Avatar(pick), rot: 0, path: null, tag: makeTag($('name').value.trim() || 'You', '#fffffd', true), speed: 0 }; me.av.pos.set(W.start.x, 0.05, W.start.z); scene.add(me.av.root);
  marker = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 28), new THREE.MeshBasicMaterial({ color: '#c49bff', toneMapped: false })); marker.rotation.x = Math.PI / 2; marker.visible = false; scene.add(marker);
  for (const d of Object.values(W.doors)) d.onOpen = () => play.door();
  game = createGame({ scene, world: W, still, ...hud });

  // Pointer: drag to look, click or tap to walk, wheel or pinch to zoom
  const pts = new Map(), ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(); let drag = 0, pinch = 0;
  const ground = (e, h = 0) => { floor.constant = -h; ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera); return ray.ray.intersectPlane(floor, hit) ? { x: hit.x, z: hit.z } : null; };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); drag = 0; document.activeElement?.blur(); if (S.fp && e.pointerType === 'mouse' && S.mode !== 'intro') { if (document.pointerLockElement !== canvas) { drag = 99; Promise.resolve(canvas.requestPointerLock?.()).catch(() => {}); } else if (S.mode === 'game') stick.mouse = true; return; } if (S.mode === 'game' && e.pointerType === 'mouse') { aim = ground(e, 0.82); stick.mouse = true; } });
  canvas.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === canvas) { turn(e.movementX * 0.0024, e.movementY * 0.0024); return; } if (S.mode === 'game' && e.pointerType === 'mouse' && !S.fp) { aim = ground(e, 0.82); return; } const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.clientX, dy = e.clientY - p.clientY;
    if (S.fp && S.mode !== 'intro') { drag += Math.abs(dx) + Math.abs(dy); if (drag > 7) turn(dx * -0.006, dy * -0.006); pts.set(e.pointerId, e); return; } if (pts.size === 2) { pts.set(e.pointerId, e); const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) cam.zoom = clamp((cam.zoom * pinch) / d, 0.55, 1.7); pinch = d; drag = 99; return; }
    drag += Math.abs(dx) + Math.abs(dy); if (drag > 7 && S.mode === 'office') { cam.yaw -= dx * 0.006; cam.tilt = clamp(cam.tilt + dy * 0.004, -0.45, 0.4); } pts.set(e.pointerId, e);
  });
  const turn = (x, y) => { cam.turn = null; cam.yaw -= x; cam.look = clamp(cam.look - y, -1.25, 1.25); };
  const up = (e) => { if (pts.has(e.pointerId) && drag <= 7 && S.mode === 'office' && e.type === 'pointerup') { const g = ground(e); if (g) walkTo(g.x, g.z); } pts.delete(e.pointerId); pinch = 0; stick.mouse = false; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * (1 + e.deltaY * 0.0009), 0.55, 1.7); }, { passive: false }); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; if (S.mode === 'game') stopGame(); if (S.mode === 'office') setList(true); }); canvas.addEventListener('webglcontextrestored', () => { lost = false; });
  addEventListener('mouseup', () => { stick.mouse = false; });
  const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, quality)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; snapCam = true; }; addEventListener('resize', () => { size(); sheet(); }); let quality = 1.75, lost = false; size();

  // Joystick and fire button
  const joy = $('joy'), nub = joy.firstElementChild; const mv = (e) => { const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 46, y = (e.clientY - r.top - r.height / 2) / 46; const d = Math.hypot(x, y); stick.run = d > 1.22; if (d > 1) { x /= d; y /= d; } stick.x = x; stick.y = -y; nub.style.transform = `translate(${x * 36}px,${y * 36}px)`; };
  joy.addEventListener('pointerdown', (e) => { joy.setPointerCapture(e.pointerId); mv(e); }); joy.addEventListener('pointermove', (e) => { if (joy.hasPointerCapture(e.pointerId)) mv(e); }); const off = () => { stick.x = stick.y = 0; stick.run = false; nub.style.transform = ''; }; joy.addEventListener('pointerup', off); joy.addEventListener('pointercancel', off);
  $('jump').addEventListener('pointerdown', (e) => { e.preventDefault(); doJump(); }); $('jump').addEventListener('click', (e) => { if (!e.detail) doJump(); });
  const f = $('fire'); f.addEventListener('pointerdown', (e) => { f.setPointerCapture(e.pointerId); stick.fire = true; }); for (const t of ['pointerup', 'pointercancel']) f.addEventListener(t, () => { stick.fire = false; }); f.addEventListener('contextmenu', (e) => e.preventDefault());

  let last = performance.now(), slow = 0, frames = 0, spent = 0, promptT = 0; const v3 = new THREE.Vector3();
  function step(dt) {
    const p = me.av.pos; let ix = 0, iy = 0;
    if (S.mode !== 'intro' && !S.list && !$('games').open) { ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + stick.x; iy = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + stick.y; }
    const m = Math.hypot(ix, iy); if (m > 1) { ix /= m; iy /= m; } const run = keys.has('shift') || stick.run, yaw = S.mode === 'game' && !S.fp ? gameYaw() : cam.yaw, sn = Math.sin(yaw), cs = Math.cos(yaw); let vx = ix * cs - iy * sn, vz = -ix * sn - iy * cs;
    if (S.mode === 'game') game.update(dt, { x: vx, z: vz, run, fire: keys.has('f') || stick.fire || stick.mouse, aim: S.fp && !stick.fire ? { x: p.x - sn * 10, z: p.z - cs * 10 } : stick.mouse ? aim : null });
    else {
      const top = run ? 7 : 4.3; let speed = top * Math.min(1, m);
      if (m > 0.12) { if (S.sitting) stand(); me.path = null; } else if (me.path) {
        const t = me.path[0], dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.09) { me.path.shift(); vx = vz = speed = 0; if (!me.path.length) { me.path = null; me.done?.(); } } else { speed = Math.min(top, d / dt); vx = dx / d; vz = dz / d; }
      } else vx = vz = 0;
      if (!S.sitting && (vx || vz)) {
        const bx = p.x, bz = p.z; p.x += vx * speed * dt; p.z += vz * speed * dt; W.nav.resolve(p); me.rot = Math.atan2(vx, vz);
        const moved = Math.hypot(p.x - bx, p.z - bz) / dt; me.speed = moved; if (me.path && moved < 0.7 && (me.stuck += dt) > 0.35) me.path = null;
      } else me.speed = 0;
      if (S.fp && !S.sitting) { if (m > 0.12 || drag > 7) cam.turn = null; const to = me.path && me.speed > 0.3 ? me.rot + Math.PI : cam.turn; if (to != null) { let t = (to - cam.yaw) % (Math.PI * 2); if (t > Math.PI) t -= Math.PI * 2; if (t < -Math.PI) t += Math.PI * 2; cam.yaw += t * (1 - Math.exp(-dt * 6)); if (!me.path && Math.abs(t) < 0.01) cam.turn = null; } if (!me.path) me.rot = cam.yaw + Math.PI; } else cam.turn = null;
      if (!me.path) marker.visible = false; me.av.face(me.rot, dt); me.av.update(dt, me.speed, still());
      if (S.mode === 'office' && !S.list) { const sp = W.spaceAt(p.x, p.z); if (sp !== S.here) arrived(sp, S.here); }
    }
    if (S.mode === 'office' && !S.list) for (const b of W.berries) if (!b.got && Math.hypot(b.x - p.x, b.z - p.z) < 0.75 && Math.abs(b.y - me.av.lift - 0.8) < 0.95) collect(b);
    for (const n of S.others) {
      if (S.mode === 'game') { if (!S.team.includes(n)) n.av.update(dt, 0, still()); continue; } let sp = 0;
      if (n.path) { const t = n.path[0], q = n.av.pos, dx = t.x - q.x, dz = t.z - q.z, d = Math.hypot(dx, dz), s = 3.4 * dt; if (d <= s) { q.x = t.x; q.z = t.z; n.path.shift(); if (!n.path.length) n.cb?.(); } else { const waits = Object.values(W.doors).some((k) => k.open < 0.55 && Math.hypot(k.x - q.x, k.z - q.z) < 0.75 && k.want); if (!waits) { q.x += (dx / d) * s; q.z += (dz / d) * s; sp = 3.4; } n.rot = Math.atan2(dx, dz); } }
      n.av.face(n.rot, dt); n.av.update(dt, sp, still());
    }
    for (const [id, d] of Object.entries(W.doors)) {
      const dd = Math.hypot(p.x - d.x, p.z - d.z), n = S.others.find((o) => o.p.id === id), inIt = S.here === id, inWay = Math.abs(p.x - d.x) < 1 && Math.abs(p.z - d.z) < 0.6 && d.open > 0.3;
      d.want = S.mode === 'office' && (inWay || (dd < 1.7 && (d.permitted || inIt)) || S.others.some((o) => o.path && Math.hypot(o.av.pos.x - d.x, o.av.pos.z - d.z) < 0.95));
      d.lamp.material.color.set(!n || n.door === 'open' || d.permitted ? '#9fe6b8' : n.door === 'busy' || n.door === 'wait' ? '#ffb38a' : n.space === id ? '#b3a8ff' : '#77738a');
    }
  }
  function collect(b) {
    b.got = true; const n = W.berries.filter((x) => x.got).length, all = W.berries.length; play.berry(n); $('berries').hidden = false; $('berries').lastChild.textContent = `${n} of ${all}`;
    if (n === 1) say('A berry! Find them all'); if (n === all) { me.av.crown.visible = true; say('All the berries! Here is your crown'); }
  }
  const gameYaw = () => (innerWidth < innerHeight ? -Math.PI / 2 : 0);
  function frame() {
    requestAnimationFrame(frame); const now = performance.now(), real = (now - last) / 1000; last = now; if (document.hidden || lost) return; const dt = Math.min(real, 0.1); for (let r = dt; r > 1e-5; r -= 1 / 30) step(Math.min(r, 1 / 30)); if (S.list) return;
    const p = me.av.pos, tall = innerWidth < innerHeight, inG = S.mode === 'game', inB = p.x > -14 && p.x < 14 && p.z > -8.5 && p.z < 8.6, intro = S.mode === 'intro';
    const want = intro ? { pitch: 0.13, dist: tall ? 13 : 9.6, y: tall ? 1.5 : 1.75, x: p.x, z: p.z } : inG ? { pitch: 0.95, dist: tall ? 22 : 23, y: 0.4, x: tall ? p.x + 5 : ARENA.cx + (p.x - ARENA.cx) * 0.12, z: tall ? p.z * 0.75 : p.z * 0.2 } : { pitch: (inB ? 0.92 : 0.62) + cam.tilt, dist: (S.sitting ? (S.here === 'meeting' ? 12.5 : 10.5) : inB ? 13.4 : 15.5) * cam.zoom * (tall ? 1.35 : 1), y: 1, x: S.sitting && S.here === 'meeting' ? 8.4 : p.x, z: S.sitting ? (S.here === 'meeting' ? 5 : p.z + 1.2) : p.z };
    const pr = $('panel').getBoundingClientRect(), sx = intro && !tall && innerWidth > 760 ? 225 : !$('panel').hidden && !narrow() && !$('panel').classList.contains('is-shut') ? 180 : 0, sy = intro && narrow() ? $('intro').offsetHeight / 2 - 20 : body.classList.contains('has-sheet') ? pr.height / 2 : 0;
    const k = snapCam ? 1 : 1 - Math.exp(-dt * (still() ? 30 : 6)), kf = snapCam ? 1 : 1 - Math.exp(-dt * 11); cam.pitch += (want.pitch - cam.pitch) * k; cam.dist += (want.dist - cam.dist) * k; cam.y += (want.y - cam.y) * k; cam.x += (want.x - cam.x) * kf; cam.z += (want.z - cam.z) * kf; cam.sx += (sx - cam.sx) * k; cam.sy += (sy - cam.sy) * k; snapCam = false;
    const fp = !!S.fp && !intro; me.av.root.visible = !fp; gun.visible = fp && inG;
    for (const b of W.berries) { if (b.got && b.m.visible) { const s = b.m.scale.x - dt * 5; s <= 0.05 || still() ? (b.m.visible = false) : (b.m.scale.setScalar(s), (b.m.position.y += dt * 3)); } else if (!still()) { b.m.rotation.y = now * 0.0016 + b.x; b.m.position.y = b.y + Math.sin(now * 0.002 + b.z) * 0.06; } }
    const fov = fp ? (tall ? 78 : 66) : 42; if (camera.fov !== fov) { camera.fov = fov; camera.near = fp ? 0.06 : 0.3; }
    if (intro) me.rot = 0.25; const yaw = inG ? gameYaw() : intro ? 0 : cam.yaw; camera.position.set(cam.x + Math.sin(yaw) * Math.cos(cam.pitch) * cam.dist, cam.y + Math.sin(cam.pitch) * cam.dist, cam.z + Math.cos(yaw) * Math.cos(cam.pitch) * cam.dist); camera.lookAt(cam.x, cam.y, cam.z);
    if (fp) { const ey = me.av.lift + (S.sitting ? 1.22 : 1.38), cl = Math.cos(cam.look); camera.position.set(p.x, ey, p.z); camera.lookAt(p.x - Math.sin(cam.yaw) * cl, ey + Math.sin(cam.look), p.z - Math.cos(cam.yaw) * cl); }
    camera.setViewOffset(innerWidth, innerHeight, fp ? 0 : cam.sx, fp ? 0 : cam.sy, innerWidth, innerHeight); sun.target.position.set(cam.x, 0, cam.z - (intro ? 4 : 0)); sun.position.copy(sun.target.position).add(v3.set(-13, 20, 17));
    const fd = (q) => Math.hypot(q.x + 2.5, q.z - 8.5) < 2.4; W.update(dt, camera.position, p, S.mode !== 'intro' && (fd(p) || S.others.some((n) => n.path && fd(n.av.pos))), still(), inG, fp);
    if ((promptT -= dt) < 0) { promptT = 0.1; showPrompt(currentPrompt()); }
    renderer.render(scene, camera); camera.updateMatrixWorld();
    for (const n of [me, ...S.others]) { const q = n.av.pos, at = W.spaceAt(q.x, q.z), hide = fp ? n === me || (!inG && at !== W.spaceAt(p.x, p.z)) : n !== me && !inG && W.roofOn && at !== 'outside'; v3.set(q.x, q.y + n.av.lift + (n.av.sitting ? 1.75 : 1.85), q.z).project(camera); const off = hide || v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.1; n.tag.node.style.display = off ? 'none' : ''; if (!off) n.tag.node.style.transform = `translate(${((v3.x + 1) / 2) * innerWidth}px,${((1 - v3.y) / 2) * innerHeight}px) translate(-50%,-100%)`; }
    // Ease off on slower computers: fewer pixels first, then no shadows
    if (real < 0.5) { spent += real; if (++frames === 60) { if (spent / 60 > 0.027 && ++slow > 1) { slow = 0; if (quality > 1) { quality = Math.max(1, quality - 0.375); size(); snapCam = false; } else if (sun.castShadow) sun.castShadow = false; } frames = spent = 0; } }
    S.frames = (S.frames || 0) + 1;
  }
  requestAnimationFrame(frame);
}

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target.matches?.('#panel input')) return e.target.blur();
  if (e.key === 'Escape' && S.mode === 'game' && $('result').hidden) return stopGame(); if (e.target.matches?.('input:not([type=checkbox]),textarea') || e.ctrlKey || e.metaKey || e.altKey || S.list || S.mode === 'intro' || $('games').open) return; const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); } if (k === 'shift' || k === 'f') keys.add(k);
  if (k === ' ' && (e.target === body || !e.target.closest('button,input,a,[tabindex]'))) { e.preventDefault(); if (!e.repeat) doJump(); }
  if (k === 'v' && !e.repeat) setView(!S.fp); if (k === 'q' && !e.repeat && S.mode === 'office') promptActs[1]?.[1]();
  if (k === 'enter' && e.target === body && S.mode === 'office' && !$('panel').hidden) { const i = $('panel').querySelector('.chat:not([hidden]) input'); if (i) { e.preventDefault(); looseMouse(); setPanel(true); i.focus(); return; } }
  if ((k === 'e' || (k === 'enter' && e.target === body)) && !e.repeat && S.mode === 'office') promptActs[0]?.[1]();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); stick.x = stick.y = 0; stick.fire = stick.mouse = false; }); document.addEventListener('focusin', (e) => { if (e.target.matches('input:not([type=checkbox])')) keys.clear(); });
// After a mouse click, let go of the button, so Space jumps rather than pressing it again
addEventListener('click', (e) => { const t = document.activeElement; if (e.detail && S.mode !== 'intro' && !S.list && !$('games').open && $('result').hidden && t?.matches('button,input[type=checkbox]')) t.blur(); });
const touch = () => { if (!body.classList.contains('is-touch')) { body.classList.add('is-touch'); if (S.mode === 'game') $('fire').hidden = false; } }; if (matchMedia('(pointer: coarse)').matches) touch(); addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touch(); }, true);
setInterval(() => S.me && !document.hidden && tickVisits(1), 1000);

(async () => {
  try { await Promise.all([document.fonts.load('600 40px Fraunces'), document.fonts.load('600 40px Figtree')]); } catch { /* fall back to system fonts */ }
  const no3d = location.hash === '#no3d' || (() => { const c = document.createElement('canvas'); return !c.getContext('webgl2'); })();
  if (!no3d) { try { init3d(); } catch (e) { console.warn('3D is not available', e); W = null; me = null; } }
  if (!W) { body.classList.add('is-nogl'); $('stage').hidden = true; $('enter').textContent = 'Open the office'; $('intro-note').textContent = 'This browser can’t show 3D, so you’ll get a simple list of rooms.'; document.querySelector('.tools [data-act=list]').hidden = true; }
  body.classList.add('is-ready'); window.office = { S, get me() { return me; }, get W() { return W; }, get game() { return game; }, walkTo, cam, setView, get gl() { return renderer?.info.render; } };
})();
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
