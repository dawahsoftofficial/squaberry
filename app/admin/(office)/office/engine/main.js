// The Squaberry Office in the browser: who is where, doors, chat, to-dos, games and the list view. The 3D
// view is in scene.js and only draws what's here. OfficeApp.tsx renders the page once; this fills it in.
// Rooms are r1 to r5; `S.here` is the part of the office you're in (see spaceAt in lib/office-live/layout.mjs).
import { atDesk, DEFAULT_LOOK, DESK, HALL, HATS, isRoom, MEETING, ROOMS, SKINS, spaceAt, START, TOPS } from '@/lib/office-live/layout.mjs';
import { createBoards } from './boards.js';
import { after, el, narrow } from './dom.js';
import { createLive } from './live.js';
import { createMap } from './map.js';
import { createPeople } from './people.js';
import { createReception, NAME as RECEPTIONIST } from './reception.js';
import { createScreen } from './screen.js';
import { play, sound } from './sound.js';
import { createVoice } from './voice.js';

const FLAGS = { sit: 1, crown: 2, mug: 4, arm: 8 };
const GAMES = [
  { id: 'laser', name: 'Laser Yard', line: 'Laser tag, two against two. One minute. Bots fill any empty places.', max: 4, c: ['#3d72f5', '#7c55f7'] },
  { id: 'arena', name: 'Office Arena', line: 'Everyone for themselves, in one of three arenas. Pick the length and how many bots, and invite guests from outside.', max: 8, c: ['#d4479c', '#f58a3d'] },
];

const nobody = (id) => ({ phase: 'idle', left: 0, ids: [], max: GAMES.find((g) => g.id === id).max, at: 0 });

export async function startOffice({ root, state, url, save, tick }) {
  const stopping = new AbortController(), { signal } = stopping, $ = (id) => root.querySelector(`#${id}`), cls = root.classList;
  const listen = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal, ...options });
  const S = {
    mode: 'intro', state, me: state.me, here: 'outside', spot: { ...START, r: 0 }, others: new Map(), doors: {}, asks: [], chat: [], stay: 0,
    sitting: null, list: false, fp: false, games: { laser: nobody('laser'), arena: nobody('arena') }, link: 'idle', welcomed: false, cameFrom: {}, pageTitle: document.title,
  };
  /** Shared with scene.js, which adds W (the building), me (your avatar) and the camera controls. */
  const O = { S, $, cls, listen, signal, W: null, me: null };

  // ---------- Small helpers ----------
  const subs = new Set(), emit = () => { for (const fn of subs) fn(); };
  function say(text) { const list = $('toasts'), toast = el('div', { class: 'toast' }, text); list.append(toast); after(3800, () => toast.remove()); while (list.children.length > 2) list.firstChild.remove(); }
  const looseMouse = () => { if (document.pointerLockElement) document.exitPointerLock(); };
  const playing = () => !signal.aborted && Boolean(O.W) && (S.mode === 'game' || (S.fp && S.mode === 'office' && !S.list && !boards.isOpen));
  const screen = createScreen({ listen, playing, onChange: (on) => { if (!on) { O.halt?.(); looseMouse(); } setKeys(); } });
  const first = (name) => { const words = name.trim().split(/\s+/); return words.length > 1 && /^(mu|mo)hamm?[ae]d$|^md\.?$|^abdul$/i.test(words[0]) ? words[1] : words[0]; };
  /** First name, or the whole name when two people share it. */
  function short(name) { if (name.endsWith(' (guest)')) return name; const all = new Set([S.me.name, ...S.state.rooms.flatMap((r) => r.owner?.name ?? []), ...[...S.others.values()].map((n) => n.name)]); const mine = first(name); return [...all].some((other) => other !== name && first(other) === mine) ? name : mine; }
  const ownerOf = (room) => S.state.rooms.find((r) => r.id === room)?.owner ?? null;
  const roomName = (room) => { const owner = ownerOf(room); return owner ? short(owner.name) : ''; };
  const dayOf = (room) => { const owner = ownerOf(room); return (owner && S.state.days[owner.id]) || { tasks: [], next: false }; };
  const title = (sp) => ({ hall: 'Corridor', outside: 'Outside', meeting: 'Meeting room', arena: 'Laser Yard' })[sp] ?? (sp === S.me.room ? 'Your room' : ownerOf(sp) ? `${roomName(sp)}’s room` : 'Free room');
  const whereabouts = (sp) => ({ hall: 'in the corridor', outside: 'outside', meeting: 'in the meeting room', arena: 'in the Laser Yard' })[sp] ?? (sp === S.me.room ? 'in your room' : `in ${title(sp)}`);
  const here = (sp) => [...S.others.values()].filter((n) => n.space === sp);
  const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
  const left = (room) => { const { tasks, next } = dayOf(room), open = tasks.filter((t) => !t.done).length; return !tasks.length ? 'Nothing due today' : next ? 'Nothing due today. Next up:' : open ? `${open} left today` : 'All done today'; };

  // ---------- The live service ----------
  const live = createLive({ url, state, onState: apply, onStatus: setLink, onMessage: (m) => handlers[m.t]?.(m), onBytes: (bytes) => voice.receive(bytes) });
  const namedAll = (ids, extra) => listed([...ids.map((id) => short(nameOf(id))), ...(extra ? [extra] : [])]);
  const reception = createReception({
    $, S, listen, short, say: (text) => say(text), pop: () => play.pop(), near: () => S.mode === 'office' && S.link === 'on' && atDesk(S.spot.x, S.spot.z), loud: () => sound.on, micOn: () => voice.on, talk: () => voice.toggle(),
    onSpeak: (on) => O.npc?.tag.node.classList.toggle('is-talking', on), bubble: (text) => O.bubble?.(O.npc, text),
    toggled(open) { cls.toggle('has-desk', open); sheet(); },
  });
  const voice = createVoice({
    ear: reception.ear, also: () => (reception.here ? RECEPTIONIST : ''),
    root, live, me: () => S.me.id, named: namedAll, say: (text) => say(text), inArena: () => S.mode === 'arena', near: () => S.mode !== 'arena' && (S.here === 'hall' || S.here === 'outside'), loud: () => sound.on,
    onTalk: (id, on) => (id === S.me.id ? O.me : S.others.get(id))?.tag?.node.classList.toggle('is-talking', on),
  });
  /** Where someone is, in words. */
  const where = (n) => { const at = S.games.arena.ids.includes(n.id) ? 'in Office Arena' : whereabouts(n.space); return at[0].toUpperCase() + at.slice(1); };
  const color = (n) => ROOMS.find((r) => r.id === n.room)?.accent ?? '#b3a8ff';
  const people = createPeople({
    $, S, live, listen, short, say: (text) => say(text), pop: () => play.pop(), online: () => [...S.others.values()], where,
    color,
    desk: { name: RECEPTIONIST, go: () => { people.close(); goToDesk(); } },
    toggled(open) { if (open) { O.keys?.clear(); looseMouse(); if (O.me) O.me.path = null; } cls.toggle('has-people', open); sheet(); },
  });
  const map = createMap({ $, S, root, listen, short, where, open: (id) => people.show(id) }); subs.add(map.draw);
  const boards = createBoards({
    $, listen, press: () => { if (entered) voice.press(); }, release: () => voice.release(),
    toggled(open) { cls.toggle('has-boards', open); if (open) { O.keys?.clear(); O.halt?.(); looseMouse(); screen.settle(); if (O.me) O.me.path = null; people.close(); } else { live.later(0); live.send({ t: 'todos' }); O.snap?.(); } refreshPrompt(); },
  });
  /** The task boards on the big screen, starting with the project of the first to-do in `room`. */
  const showBoards = (view = 'board', room = S.me.room) => { if (S.mode === 'office') boards.open(view, room ? dayOf(room).tasks[0]?.projectId : 0); };
  subs.add(people.update); subs.add(() => reception.draw());
  function setLink(link) {
    S.link = link; const box = $('link'); box.hidden = link === 'on' || link === 'idle';
    box.replaceChildren(...({
      connecting: ['Connecting…'], off: ['Not connected. Trying again…'],
      elsewhere: ['The office is open in another window. ', el('button', { type: 'button', onclick: () => live.connect() }, 'Use it here')],
      signin: ['You’ve been signed out. ', el('a', { href: '/admin/login' }, 'Sign in')],
    }[link] ?? []));
    if (link === 'elsewhere' || link === 'signin') { voice.quiet(); if (S.mode === 'arena') closeArena(); }
    emit();
  }
  function apply(next) {
    const before = S.state; S.state = next; S.me = next.me;
    for (const { id } of ROOMS) {
      const was = before.rooms.find((r) => r.id === id)?.owner, now = ownerOf(id), renamed = was?.id !== now?.id || was?.name !== now?.name;
      if (renamed) S.doors[id] = null;
      if (renamed || JSON.stringify(before.days[was?.id]) !== JSON.stringify(next.days[now?.id])) O.W?.refresh(id, renamed);
      if (renamed && S.here === id) buildPanel();
    }
    O.W?.team(S.me.room, next.team);
    if (S.mode === 'intro') renderRooms(); else if (S.list) buildList();
    $('where').textContent = title(S.here); emit();
  }
  const lookOf = (p) => ({ id: p.id, name: p.name, room: p.room, look: p.look, x: p.x, z: p.z, rot: p.r, speed: p.s, flags: p.k, space: spaceAt(p.x, p.z) });
  function addPerson(p) { const n = lookOf(p); S.others.set(n.id, n); O.dressPerson?.(n); return n; }
  function dropPerson(id) { const n = S.others.get(id); if (!n) return; O.undressPerson?.(n); voice.forget(id); S.others.delete(id); S.asks = S.asks.filter((a) => a.from !== id); if (n.room && S.doors[n.room]) S.doors[n.room] = null; }
  const nameOf = (id) => (id === S.me.id ? S.me.name : S.others.get(id)?.name ?? S.games.arena.names?.[S.games.arena.ids.indexOf(id)] ?? 'Someone');

  const handlers = {
    welcome(m) {
      for (const id of [...S.others.keys()]) dropPerson(id);
      m.people.forEach(addPerson); setGames(m); arena?.back();
      // After a page reload you carry on where you were; after a dropped connection, where you are now.
      if (!S.welcomed && Math.hypot(m.x - START.x, m.z - START.z) > 0.5) putMe(m.x, m.z, S.spot.r);
      if (!S.welcomed && S.here === 'outside' && !S.list) say(narrow() ? 'Tap the ground to walk there' : 'Walk up the path to the front door');
      S.welcomed = true; pulse(true); voice.tell(); voice.draw(); emit();
    },
    gone() { for (const id of [...S.others.keys()]) dropPerson(id); S.asks = []; for (const room of Object.keys(S.doors)) if (S.doors[room] !== 'open') S.doors[room] = null; if (S.mode === 'game') { stopGame(false); say('The connection dropped, so the game stopped.'); } setGames({ laser: nobody('laser'), arena: nobody('arena') }); arena?.gone(); voice.gone(); emit(); },
    heard(m) { voice.heard(m.ids); },
    person(m) {
      const old = S.others.get(m.p.id);
      if (old) { Object.assign(old, { name: m.p.name, room: m.p.room, look: m.p.look }); O.dressPerson?.(old); } else addPerson(m.p);
      if (m.arrived) say(`${short(m.p.name)} is in`);
      if ((m.p.room && ownerOf(m.p.room)?.id !== m.p.id) || S.state.rooms.some((r) => r.owner?.id === m.p.id && r.id !== m.p.room)) live.later();
      emit();
    },
    left(m) { dropPerson(m.id); emit(); },
    pos(m) {
      let moved = false;
      for (const [id, x, z, rot, speed, flags] of m.p) { const n = S.others.get(id); if (!n) continue; const space = spaceAt(x, z); moved ||= space !== n.space; Object.assign(n, { x, z, rot, speed, flags, space }); }
      if (moved) emit();
    },
    jump(m) { S.others.get(m.id)?.av?.jump(); },
    back(m) { putMe(m.x, m.z, S.spot.r); },
    door(m) {
      const was = S.doors[m.room]; S.doors[m.room] = m.state === 'none' ? (m.where === 'quiet' ? 'quiet' : null) : m.state;
      if (m.state === 'open') { play.pop(); say(`${roomName(m.room)}: Come in!`); O.bubble?.(S.others.get(ownerOf(m.room)?.id), 'Come in!'); }
      if (m.state === 'later') say(`${roomName(m.room)} can’t talk right now.`);
      if (m.state === 'coming') { play.pop(); say(`${roomName(m.room)} is on the way.`); }
      if (m.state === 'none' && was === 'open') say(`${roomName(m.room)} has gone out.`);
      if (m.state === 'later' || S.doors[m.room] === 'quiet') { const now = S.doors[m.room]; after(8000, () => { if (S.doors[m.room] === now) { S.doors[m.room] = null; emit(); } }); }
      emit();
    },
    knock(m) { ask('knock', m.from); play.knock(); const d = O.W?.doors[S.me.room]; if (d) d.shake = 1; O.bubble?.(S.others.get(m.from), 'Knock, knock'); },
    'knock-off'(m) { S.asks = S.asks.filter((a) => a.kind !== 'knock' || a.from !== m.from); emit(); },
    wanted(m) { ask('wanted', m.from); play.knock(); },
    called(m) { if (S.here === 'meeting' || S.mode === 'game' || S.mode === 'arena') return; const a = ask('called', m.from); play.pop(); after(60_000, () => dropAsk(a)); },
    chat(m) { if (m.space !== S.here) return; S.chat.push({ from: m.from, name: short(nameOf(m.from)), text: m.text }); if (m.from !== S.me.id) play.pop(); O.bubble?.(m.from === S.me.id ? O.me : S.others.get(m.from), m.text); emit(); },
    dm(m) { people.got(m); emit(); },
    desk(m) { reception.got(m); },
    'dm-off'(m) { people.missed(m.to); },
    slow() { say('That’s a lot of messages. Wait a few seconds.'); },
    todos() { live.later(); },
    games(m) { const was = S.games.arena; setGames(m); invite(was); if ((m.arena.waiting ?? 0) > (was.waiting ?? 0) && S.mode === 'office') say('A guest is on the wait list for Office Arena. They go in when one of us plays.'); },
    full() { say('That game is full.'); },
    'laser-team'(m) { onTeam(m); },
    laser(m) { if (S.mode === 'game') O.game.snapshot(m); },
    bolt(m) { if (S.mode === 'game') O.game.bolt(m); },
    hit(m) { if (S.mode === 'game') O.game.hit(m); },
    ...Object.fromEntries(['arena', 'arena-who', 'arena-now', 'arena-did', 'arena-over', 'arena-out', 'arena-full'].map((t) => [t, (m) => { if (arena) arena.message(m); else if (t === 'arena') live.send({ t: 'arena-leave' }); }])),
    'laser-over'() { if (S.mode === 'game') stopGame(false); },
  };

  /** Tells the others where you are, ten times a second while something changes. */
  let told = '';
  function pulse(force) {
    if (S.mode !== 'office' && !(S.mode === 'intro' && S.welcomed)) return;
    if (O.me && !S.list) Object.assign(S.spot, { x: O.me.av.pos.x, z: O.me.av.pos.z, r: O.me.av.root.rotation.y % (Math.PI * 2) });
    const av = O.me?.av, k = (S.sitting ? FLAGS.sit : 0) | (av?.crown.visible ? FLAGS.crown : 0) | (av?.mug.visible ? FLAGS.mug : 0) | (av?.wantArm ? FLAGS.arm : 0);
    const m = { t: 'm', x: +S.spot.x.toFixed(2), z: +S.spot.z.toFixed(2), r: +S.spot.r.toFixed(2), s: S.list || S.sitting ? 0 : +(O.me?.speed ?? 0).toFixed(1), k }, text = JSON.stringify(m);
    if ((force || text !== told) && live.on && live.send(m)) told = text;
  }
  const pulsing = setInterval(() => { pulse(); reception.look(); }, 100);

  // ---------- Moving between rooms ----------
  function arrived(sp, from) {
    S.here = sp; $('where').textContent = title(sp); S.chat = []; S.stay++;
    if (isRoom(from)) S.doors[from] = null;
    if (from === S.me.room) S.asks = S.asks.filter((a) => a.kind !== 'knock'); else if (sp === S.me.room) S.asks = S.asks.filter((a) => a.kind !== 'wanted');
    if (sp === 'meeting') S.asks = S.asks.filter((a) => a.kind !== 'called');
    buildPanel(); emit();
  }
  function putMe(x, z, r) {
    if (S.sitting) stand(); S.spot = { x, z, r }; if (O.me) { O.me.av.pos.set(x, 0.05, z); O.me.rot = r; O.me.path = null; O.snap(); }
    const sp = spaceAt(x, z); if (sp !== S.here) arrived(sp, S.here);
  }
  const roomSpot = (sp) => (sp === 'meeting' ? MEETING.visit : isRoom(sp) ? (sp === S.me.room ? { ...ROOMS.find((r) => r.id === sp).seat.stand, rot: 0 } : ROOMS.find((r) => r.id === sp).visit) : { ...HALL, rot: 0 });
  /** Walks there, or goes straight there in the list view. */
  function goTo(sp) {
    boards.close(); const to = roomSpot(sp); if (S.list || !O.W) { putMe(to.x, to.z, to.rot); return pulse(true); }
    O.walkTo(to.x, to.z, () => { if (isRoom(sp) && sp !== S.me.room) O.lookTo(to.rot); });
  }
  function goToDesk() { boards.close(); const to = DESK.visit; if (S.list || !O.W) { putMe(to.x, to.z, to.rot); pulse(true); reception.look(); reception.show(); } else O.walkTo(to.x, to.z, () => { O.lookTo(to.rot); reception.look(); reception.show(); }); }
  function sit(seat) { S.sitting = seat; O.me.path = null; O.me.av.pos.set(seat.x, 0.05, seat.z); O.me.av.sitting = true; O.me.rot = seat.rot; O.sat(seat); if (!narrow()) setPanel(true); if (S.here === S.me.room) after(700, () => { if (S.sitting === seat && !boards.isOpen) showBoards(); }); }
  function stand() { if (!S.sitting) return; O.me.av.pos.set(S.sitting.stand.x, 0.05, S.sitting.stand.z); O.me.av.sitting = false; S.sitting = null; }

  // ---------- Doors ----------
  function knock(room) {
    if (!live.send({ t: 'knock', room })) return say('You’re not connected yet.');
    S.doors[room] = 'wait'; play.knock(); const d = O.W?.doors[room]; if (d) d.shake = 1;
    if (O.me && !S.list) { O.me.av.wantArm = 1; after(700, () => { O.me.av.wantArm = 0; }); O.me.rot = d.into < 0 ? Math.PI : 0; } emit();
  }
  function doorView(room) {
    const owner = ownerOf(room), name = title(room), door = S.doors[room];
    if (!owner) return { key: 'free' + S.me.room, title: 'Free room', text: S.me.room ? 'Nobody has it yet.' : 'It could be yours.', acts: S.me.room ? [] : [['Make it yours', () => openIntro(room)]] };
    if (door === 'open') return { key: 'open', title: name, text: '“Come in!”', acts: [['Go in', () => goTo(room)]] };
    if (S.link !== 'on') return { key: 'off', title: name, text: 'You’re not connected.', acts: [] };
    const who = short(owner.name), n = S.others.get(owner.id);
    if (!n) return { key: 'away', title: name, text: `${who} isn’t in the office right now.`, acts: [] };
    if (door === 'wait') return { key: 'wait', title: name, text: 'Knock, knock…', acts: [] };
    if (door === 'later') return { key: 'later', title: name, text: `${who} can’t talk right now.`, acts: [] };
    if (door === 'quiet') return { key: 'quiet', title: name, text: 'No answer.', acts: [['Knock again', () => knock(room)]] };
    if (S.games.arena.ids.includes(owner.id)) return { key: 'arena', title: name, text: `${who} is playing Office Arena.`, acts: [] };
    if (n.space === room) return { key: 'in', title: name, text: `${who} is in.`, acts: [['Knock', () => knock(room)]] };
    if (door === 'coming') return { key: 'coming', title: name, text: `${who} is on the way.`, acts: [] };
    if (door === 'asked') return { key: 'asked', title: name, text: `${who} knows you’re here.`, acts: [] };
    return { key: n.space, title: name, text: `${who} is ${whereabouts(n.space)}.`, acts: [['Ask to meet', () => { if (live.send({ t: 'askback', room })) { S.doors[room] = 'asked'; emit(); } }]] };
  }

  // ---------- Things people ask you ----------
  function ask(kind, from) { S.asks = S.asks.filter((a) => a.kind !== kind || a.from !== from); const a = { kind, from }; S.asks.push(a); emit(); return a; }
  function dropAsk(a) { if (!S.asks.includes(a)) return; S.asks = S.asks.filter((other) => other !== a); emit(); }
  function askView() {
    const a = S.asks[0]; if (!a) return null; const who = short(nameOf(a.from)), key = `${a.kind}${a.from}`, answer = (message, go) => () => { live.send(message); dropAsk(a); go?.(); };
    if (a.kind === 'knock') return { key, title: `${who} is knocking`, text: 'Let them in?', acts: [['Come in', answer({ t: 'answer', to: a.from, yes: true })], ['Not now', answer({ t: 'answer', to: a.from, yes: false })]] };
    if (a.kind === 'wanted') return { key, title: `${who} is at your door`, text: 'Shall I say you’re coming?', acts: [['On my way', answer({ t: 'coming', to: a.from, yes: true }, () => goTo(S.me.room))], ['Not now', answer({ t: 'coming', to: a.from, yes: false })]] };
    return { key, title: `${who} is calling everyone in`, text: 'To the meeting room.', acts: [['Go there', () => { dropAsk(a); goTo('meeting'); }], ['Not now', () => dropAsk(a)]] };
  }
  subs.add(() => { const v = askView(); document.title = v?.title ?? people.news() ?? S.pageTitle; });
  function callMeeting() { if (!live.send({ t: 'meeting' })) return say('You’re not connected yet.'); say(S.others.size ? 'Everyone in the office has been asked.' : 'Nobody else is in the office.'); }

  // ---------- Chat: only while you're in the same room, and never saved ----------
  function chatBox(sp) {
    const log = el('div', { class: 'log', role: 'log', 'aria-label': 'Chat', tabindex: '0' }), input = el('input', { type: 'text', maxlength: '500', placeholder: 'Say something', 'aria-label': 'Message', autocomplete: 'off' });
    const button = el('button', { class: 'of-btn', 'aria-label': 'Send' }, $('send-icon').firstElementChild.cloneNode(true));
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return; if (live.send({ t: 'chat', text })) input.value = ''; else say('You’re not connected yet.'); } }, input, button);
    const box = el('div', { class: 'chat' }, log, form), quiet = el('p', { class: 'quiet' }), wrap = el('div', {}, box, quiet); let shown = 0, stay = -1;
    const update = () => {
      const open = S.here === sp && (here(sp).length > 0 || S.chat.length > 0); box.hidden = !open; quiet.hidden = open; quiet.textContent = S.here === sp ? 'Nobody else is here yet. Chat opens when someone joins you.' : '';
      if (S.here !== sp) return; if (stay !== S.stay) { stay = S.stay; shown = 0; log.textContent = ''; } if (shown === S.chat.length) return;
      for (; shown < S.chat.length; shown++) { const m = S.chat[shown]; log.append(m.from === S.me.id ? el('p', { class: 'msg mine' }, m.text) : el('p', { class: 'msg' }, el('small', {}, m.name), m.text)); }
      log.scrollTop = log.scrollHeight;
    };
    update(); return { node: wrap, update };
  }

  // ---------- To-dos, from the task boards ----------
  async function tickTask(room, id, done) {
    const find = () => dayOf(room).tasks.find((t) => t.id === id), set = (value) => { const t = find(); if (t) t.done = value; O.W?.refresh(room); emit(); };
    set(done); play.tick(); const result = await tick(id, done, S.cameFrom[id]).catch(() => ({ error: 'That couldn’t be saved. Try again in a moment.' })); if (signal.aborted) return;
    if (result.error) { set(!done); return say(result.error); }
    if (done) S.cameFrom[id] = result.from; live.send({ t: 'todos' });
    if (done && dayOf(room).tasks.every((t) => t.done)) say('All done for today!');
  }
  function todoList(room) {
    const node = el('ul', { class: 'todo', 'aria-label': 'To-dos for today' }), mine = room === S.me.room; let key = null, rows = [];
    const update = () => {
      const { tasks } = dayOf(room), now = JSON.stringify(tasks.map((t) => [t.id, t.title, t.project, t.late]));
      if (now !== key) {
        key = now; rows = tasks.map((t) => { const box = mine ? el('input', { type: 'checkbox', onchange: () => tickTask(room, t.id, box.checked) }) : el('em'), text = el('span', {}, el('b', {}, t.title), el('small', { class: t.late ? 'is-late' : '' }, `${t.late ? 'Late · ' : ''}${t.project}`)); return { box, li: el('li', {}, el(mine ? 'label' : 'div', {}, box, text)) }; });
        node.replaceChildren(...rows.map((r) => r.li)); node.hidden = !tasks.length;
      }
      tasks.forEach((t, i) => { if (mine) rows[i].box.checked = t.done; rows[i].li.classList.toggle('is-done', t.done); });
    };
    update(); return { node, update };
  }

  // ---------- Side panel ----------
  let panelBits = [];
  function buildPanel() {
    const sp = S.here, room = isRoom(sp), show = S.mode === 'office' && !S.list && (room || sp === 'meeting'); $('panel').hidden = !show; panelBits = []; if (!show) return sheet();
    const body = $('panel-body'); body.textContent = ''; if (room) { const t = todoList(sp); panelBits.push(t); body.append(t.node); if (sp === S.me.room) body.append(el('a', { class: 'more', href: '/admin/tasks', onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); showBoards(); } }, 'Open the task boards')); }
    const c = chatBox(sp); panelBits.push(c); body.append(c.node); setPanel(!narrow()); updatePanel();
  }
  function updatePanel() {
    if ($('panel').hidden) return; const sp = S.here, names = here(sp).map((n) => short(n.name)); $('panel-title').textContent = title(sp);
    $('panel-sub').textContent = isRoom(sp) ? left(sp) : names.length ? `${listed(names)} ${names.length > 1 ? 'are' : 'is'} here` : 'Nobody else is here'; for (const bit of panelBits) bit.update();
  }
  subs.add(updatePanel);
  const sheet = () => cls.toggle('has-sheet', narrow() && (people.open || reception.open || (!$('panel').hidden && !$('panel').classList.contains('is-shut'))));
  function setPanel(open) { $('panel').classList.toggle('is-shut', !open); $('panel-toggle').setAttribute('aria-expanded', open); sheet(); }
  listen($('panel-toggle'), 'click', () => { setPanel($('panel').classList.contains('is-shut')); updatePanel(); });

  // ---------- Prompt card ----------
  let promptKey = '', promptActs = [];
  function showPrompt(v) {
    const key = v ? v.title + v.key + v.text : ''; if (key === promptKey) return; promptKey = key; const p = $('prompt'); p.hidden = !v; promptActs = v?.acts || []; if (!v) return; const had = p.contains(document.activeElement);
    p.replaceChildren(el('div', {}, el('b', {}, v.title), v.text ? el('p', {}, v.text) : null), ...(v.acts.length ? [el('div', { class: 'acts' }, ...v.acts.map(([label, fn], i) => el('button', { type: 'button', class: 'of-btn' + (i ? ' ghost' : ''), onclick: fn }, i < 2 && !S.list ? el('kbd', {}, i ? 'Q' : 'E') : null, label)))] : []));
    if (had) p.querySelector('button')?.focus();
  }
  const away = (a) => Math.hypot(a.x - O.me.av.pos.x, a.z - O.me.av.pos.z), near = (a, r) => away(a) < r;
  function currentPrompt() {
    if (S.mode !== 'office' || $('games').open) return null; const asked = askView(); if (asked || S.list || !O.W || boards.isOpen) return asked; const { W } = O;
    if (S.sitting) return { key: 'sit', title: S.here === 'meeting' ? 'In the meeting' : 'At your desk', text: '', acts: [...(S.here === 'meeting' ? [['Call everyone in', callMeeting]] : [['Open the task board', () => showBoards()]]), ['Stand up', stand]] };
    if (S.here === 'hall') {
      const door = Object.entries(W.doors).filter(([, d]) => near(d, 1.9)).sort((a, b) => away(a[1]) - away(b[1]))[0]; if (door && door[0] !== S.me.room) return doorView(door[0]);
      if (reception.here && !reception.open) return { key: 'z', title: `${RECEPTIONIST}, reception`, text: 'Knows our projects on GitHub.', acts: [['Talk', () => { reception.show(); if (cls.contains('is-touch') && !voice.on) voice.toggle(); }], ['Type', () => { looseMouse(); reception.show(true); }]] };
      if (near(W.gamesDoor, 1.7)) return { key: 'g', title: 'Games', text: gamesLine(), acts: [['Pick a game', openGames]] };
      if (near(W.coffee, 1.7) && !O.me.av.mug.visible) return { key: 'c', title: 'Coffee bar', text: 'Fresh pot.', acts: [['Take a cup', () => { O.me.av.mug.visible = true; play.tick(); say('Coffee in hand'); }]] };
    }
    if (S.here === S.me.room) { const { seat } = W.rooms[S.me.room]; if (near(seat, 2.1)) return { key: 'd', title: 'Your desk', text: left(S.me.room).replace(/ Next up:$/, ''), acts: [['Sit down', () => sit(seat)], ['Open the task board', () => showBoards()]] }; }
    if (S.here === 'meeting' && near(W.rooms.meeting.spot, 3.6)) return { key: 'm', title: 'Meeting table', text: '', acts: [['Call everyone in', callMeeting], ['Take a seat', takeSeat]] };
    if (S.here === 'outside' && near(W.playPad, 1.9)) return { key: 'p', title: 'Laser Yard', text: 'Games start here.', acts: [['Pick a game', openGames]] };
    return null;
  }
  function takeSeat() { const free = O.W.rooms.meeting.seats.filter((s) => ![...S.others.values()].some((n) => Math.hypot(n.x - s.x, n.z - s.z) < 0.5)).sort((a, b) => away(a) - away(b))[0]; if (free) sit(free); else say('Every seat is taken.'); }
  const refreshPrompt = () => showPrompt(currentPrompt()); subs.add(refreshPrompt);

  // ---------- Games ----------
  function setGames({ laser, arena: match }) { const at = Date.now(); S.games = { laser: { ...laser, at }, arena: { ...match, at } }; arena?.status(match); if ($('games').open) renderGames(); }
  const gamesLine = () => GAMES.map((g) => [g, S.games[g.id].ids.length]).filter(([, n]) => n).map(([g, n]) => `${n} in ${g.id === 'laser' ? 'the Laser Yard' : g.name}.`).join(' ') || 'Laser tag, or a shootout.';
  function openGames() { boards.close(); O.keys?.clear(); looseMouse(); renderGames(); if (!$('games').open) $('games').showModal(); refreshPrompt(); }
  function join(id) { play.tick(); if (id === 'laser') live.send({ t: 'laser-join' }); else void openArena(); }
  function renderGames() {
    const focused = $('games-cards').contains(document.activeElement);
    $('games-cards').replaceChildren(...GAMES.map((g) => {
      const { phase, ids, max, left: secs, at, open } = S.games[g.id], mine = ids.includes(S.me.id), full = ids.length >= max, wait = Math.max(0, Math.ceil(secs - (Date.now() - at) / 1000));
      const status = open ? `${ids.length} of ${max} joined. Waiting for one more.` : phase === 'wait' ? `${ids.length} of ${max} joined. Starts in ${wait}.` : ids.length ? `${ids.length} of ${max} playing now` : `0 of ${max} joined`;
      return el('section', { class: 'game', style: `--c1:${g.c[0]};--c2:${g.c[1]}` }, el('h3', {}, g.name), el('p', {}, g.line),
        el('div', { class: 'who' }, ...ids.map((id) => short(nameOf(id))).map((name) => el('i', { style: '--c:#b3a8ff', title: name }, name[0].toUpperCase())), ...Array.from({ length: Math.max(0, max - ids.length) }, () => el('i', { class: 'free' })), el('span', {}, status)),
        el('button', { type: 'button', class: 'of-btn', disabled: mine || S.link !== 'on' || full, onclick: () => join(g.id) }, S.link !== 'on' ? 'Not connected' : mine ? 'You’re in' : full ? 'Full' : phase === 'idle' || phase === 'wait' ? 'Join' : 'Join in'));
    }));
    if (focused) ($('games-cards').querySelector('button:not([disabled])') ?? $('games-close')).focus();
  }
  const counting = setInterval(() => { if ($('games').open && GAMES.some((g) => S.games[g.id].phase === 'wait')) renderGames(); }, 1000);
  listen($('games-close'), 'click', () => $('games').close());
  listen($('games'), 'close', () => { if (S.mode !== 'game' && S.games.laser.ids.includes(S.me.id)) live.send({ t: 'laser-leave' }); refreshPrompt(); });

  // ---------- Office Arena: its own page over this one (engine/arena), fetched when someone first opens it ----------
  let arena = null, arenaIdle = 0, invited = 0;
  async function openArena() {
    if (S.mode !== 'office' || !O.W) return; boards.close(); S.mode = 'arena'; clearTimeout(arenaIdle); O.keys.clear(); O.halt?.(); O.me.path = null; looseMouse(); screen.settle(); if ($('games').open) $('games').close(); root.inert = true; buildPanel(); refreshPrompt();
    try {
      if (!arena) { const { createArena } = await import('./arena/main.js'); if (signal.aborted || S.mode !== 'arena') return; arena = createArena({ send: (m) => live.send(m), clog: () => live.clog, me: () => S.me.id, short, named: namedAll, mic: () => voice.toggle(), leave: closeArena, quiet: !sound.on, team: true }); arena.status({ ...S.games.arena, left: S.games.arena.left - (Date.now() - S.games.arena.at) / 1000 }); }
      arena.open(); voice.place(arena.host); await arena.ready;
    } catch (error) { if (signal.aborted) return; console.warn('Office Arena could not load:', error); arena?.stop(); arena = null; closeArena(); say('Office Arena couldn’t load. Try again in a moment.'); }
  }
  /** Back where you were standing. The Arena is kept for a few minutes, in case of another match. */
  function closeArena() {
    if (S.mode !== 'arena') return; arena?.close(); S.mode = 'office'; root.inert = false; voice.place(root); clearTimeout(arenaIdle); arenaIdle = setTimeout(() => { arena?.stop(); arena = null; }, 180_000);
    O.snap(); setKeys(); buildPanel(); if (S.list) buildList(); pulse(true); emit();
  }
  /** Tells people in the office that a match is starting, at most every ten minutes. */
  function invite(was) {
    const { phase, ids } = S.games.arena; if (was.ids.length || phase !== 'wait' || !ids.length || ids.includes(S.me.id) || S.mode !== 'office' || Date.now() - invited < 600_000) return;
    invited = Date.now(); say(`${short(nameOf(ids[0]))} is in Office Arena. Join from the games door.`);
  }

  function onTeam(m) {
    if (!O.W || S.mode === 'arena') return live.send({ t: 'laser-leave' }); boards.close();
    if (S.mode !== 'game') {
      if (S.mode === 'intro') closeIntro(); if (S.list) setList(false); stand(); document.activeElement?.blur(); people.close(); S.saved = { pos: O.me.av.pos.clone(), rot: O.me.rot }; S.mode = 'game'; screen.shut = false; if (!cls.contains('is-touch')) void screen.open(); cls.add('is-game'); O.me.path = null; O.keys.clear();
      if ($('games').open) $('games').close(); $('hud').hidden = false; $('fire').hidden = !cls.contains('is-touch'); setKeys(); buildPanel(); refreshPrompt(); say(cls.contains('is-touch') ? 'Stay on your side. Hold Fire.' : 'Stay on your side. Click or F to fire, Space to jump.');
    }
    if (m.reset === 'all' || m.reset === S.me.id) { $('result').hidden = true; $('feed').textContent = ''; }
    O.game.team({ ...m, team: m.team.map((f) => ({ ...f, name: short(f.name) })) }, S.me.id); if (m.reset === 'all' || m.reset === S.me.id) O.gameView(O.game.me.team);
    const names = (team) => { const all = m.team.filter((f) => f.team === team).sort((a, b) => (b.id === S.me.id) - (a.id === S.me.id)).map((f) => (f.id === S.me.id ? 'You' : f.bot ? 'Bot' : short(f.name))); return all[0] === 'Bot' && all[1] === 'Bot' ? 'Two bots' : listed(all); };
    $('t0').textContent = names(0); $('t1').textContent = names(1);
  }
  function stopGame(tell = true) {
    if (S.mode !== 'game') return; O.game.stop(); S.mode = 'office'; cls.remove('is-game'); $('hud').hidden = true; $('fire').hidden = true; if (tell) live.send({ t: 'laser-leave' });
    O.me.av.pos.copy(S.saved.pos); O.me.rot = S.saved.rot; O.snap(); screen.settle(); setKeys(); buildPanel(); pulse(true); emit();
  }
  O.hud = {
    onHud(g, line) { $('s0').textContent = g.score[0]; $('s1').textContent = g.score[1]; $('clock').textContent = g.phase === 'play' ? Math.ceil(g.left) : g.phase === 'done' ? 0 : 60; if (line) $('feed').textContent = line; },
    onCount(n) { $('count').textContent = n > 0 ? n : n === 0 ? 'Go!' : ''; if (n === 0) after(700, () => { if ($('count').textContent === 'Go!') $('count').textContent = ''; }); },
    onEnd(g) { const mine = g.score[g.me?.team ?? 0], theirs = g.score[1 - (g.me?.team ?? 0)]; $('result-title').textContent = mine > theirs ? 'You win!' : mine < theirs ? 'They win' : 'A draw'; $('result-text').textContent = `${mine} to ${theirs}. ${mine > theirs ? 'Nice shooting.' : 'One more go?'}`; looseMouse(); $('result').hidden = false; $('again').focus(); },
  };
  for (const id of ['quit', 'leave']) listen($(id), 'click', () => stopGame());
  listen($('again'), 'click', () => live.send({ t: 'laser-again' }));

  // ---------- List view: the same office without 3D ----------
  let cards = [];
  function buildList() {
    const wrap = $('cards'), scroll = $('list').scrollTop; wrap.textContent = ''; cards = [];
    const rooms = [...(S.me.room ? [S.me.room] : []), ...ROOMS.map((r) => r.id).filter((id) => id !== S.me.room && ownerOf(id)), 'meeting'];
    for (const sp of rooms) {
      const room = isRoom(sp), mine = sp === S.me.room, status = el('p', { class: 'state', role: 'status' }), acts = el('div', { class: 'acts' }), t = room ? todoList(sp) : null, c = chatBox(sp), day = room ? el('p', { class: 'day' }) : null; let key = null;
      const box = el('section', { class: 'room', style: `--c:${room ? ROOMS.find((r) => r.id === sp).accent : '#8fb0ff'}` }, el('h3', {}, title(sp)), status, day, t?.node, c.node, acts); wrap.append(box);
      cards.push(() => {
        const inIt = S.here === sp, names = here(sp).map((n) => short(n.name)); box.classList.toggle('is-here', inIt); t?.update(); c.update(); if (day) day.textContent = left(sp);
        const v = inIt ? { key: 'here' + names, text: names.length ? `You are here with ${listed(names)}.` : 'You are here.', acts: [...(sp === 'meeting' ? [['Call everyone in', callMeeting]] : []), ['Leave', () => goTo('hall')]] }
          : mine ? { key: 'go', text: 'Your desk is ready.', acts: [['Go to your room', () => goTo(sp)]] }
          : room ? doorView(sp)
          : { key: 'go' + names, text: names.length ? `${listed(names)} ${names.length > 1 ? 'are' : 'is'} here. No need to knock.` : 'Empty. No need to knock.', acts: [['Go in', () => goTo(sp)]] };
        const now = v.key + v.text; if (now === key) return; key = now; status.textContent = v.text; const had = acts.contains(document.activeElement);
        acts.replaceChildren(...v.acts.map(([label, fn], i) => el('button', { type: 'button', class: 'of-btn small' + (i ? ' ghost' : ''), 'aria-label': mine || inIt ? null : `${label}, ${title(sp)}`, onclick: fn }, label))); if (had) acts.querySelector('button')?.focus();
      });
    }
    const deskCard = el('section', { class: 'room', style: '--c:#c49bff' }, el('h3', {}, 'Reception'), el('p', { class: 'state' }, `${RECEPTIONIST} knows our projects on GitHub and can help with them.`), el('div', { class: 'acts' }, el('button', { type: 'button', class: 'of-btn small', onclick: goToDesk }, `Talk to ${RECEPTIONIST}`))); wrap.append(deskCard);
    wrap.append(el('section', { class: 'room', style: '--c:#b3a8ff' }, el('h3', {}, 'Task boards'), el('p', { class: 'state' }, 'Every project, and a timeline of who has what.'), el('div', { class: 'acts' }, ...[['board', 'Open the board'], ['timeline', 'Timeline'], ...(S.state.team ? [['team', 'Team']] : [])].map(([view, label], i) => el('button', { type: 'button', class: 'of-btn small' + (i ? ' ghost' : ''), onclick: () => showBoards(view) }, label)))));
    updateList(); $('list').scrollTop = scroll;
  }
  function updateList() { if (!S.list) return; const names = [...S.others.values()].map((n) => short(n.name)); $('list-lead').textContent = `${O.W ? '' : 'This browser can’t show the 3D office, so here is the simple version. '}${names.length ? `In the office now: ${listed(['you', ...names])}.` : 'Nobody else is in the office right now.'}`; for (const card of cards) card(); }
  subs.add(updateList);
  function setList(on) {
    if (S.mode === 'game' || S.mode === 'arena') return; boards.close(); if (on) { pulse(); stand(); if (O.me) O.me.path = null; } looseMouse(); S.list = on; screen.settle(); cls.toggle('is-list', on); $('list').hidden = !on; for (const b of root.querySelectorAll('.tools [data-act=list]')) b.setAttribute('aria-pressed', on); $('list-label').textContent = on ? '3D view' : 'List view'; $('stage').style.visibility = on ? 'hidden' : '';
    if (on) { buildList(); $('list').scrollTop = 0; } else O.snap?.(); buildPanel(); promptKey = '-'; refreshPrompt();
  }

  // ---------- Start screen ----------
  let entered = false;
  const pick = { room: state.me.room ?? '', ...DEFAULT_LOOK, ...state.me.look };
  function radios(id, key, items) { $(id).replaceChildren(...items.map(([value, label, color, taken, text]) => el('label', { class: 'pick', style: color ? `--c:${color}` : null }, el('input', { type: 'radio', name: key, value, checked: String(pick[key]) === String(value), disabled: Boolean(taken), 'aria-label': taken ? `${label}, taken` : label, onchange: () => { pick[key] = typeof pick[key] === 'number' ? +value : value; O.me?.av.setLook(pick); } }), el('span', {}, color ? '' : text ?? label)))); }
  const takenBy = (room) => { const owner = ownerOf(room); return owner && owner.id !== S.me.id ? owner : null; };
  const freeRoom = () => ROOMS.find((r) => !takenBy(r.id))?.id ?? '';
  function renderRooms() {
    if (pick.room && takenBy(pick.room)) pick.room = S.me.room ?? (state.me.isNew && !entered ? freeRoom() : '');
    radios('pick-room', 'room', [...ROOMS.map((r) => [r.id, takenBy(r.id) ? `Room ${r.number}, ${roomName(r.id)}` : `Room ${r.number}`, null, takenBy(r.id), takenBy(r.id) ? roomName(r.id) : r.number]), ['', 'No room']]);
  }
  if (state.me.isNew) { pick.room = freeRoom(); pick.top = state.me.id % TOPS.length; } // so new people don't all look the same
  renderRooms(); radios('pick-skin', 'skin', SKINS.map((c, i) => [i, `Skin tone ${i + 1}`, c])); radios('pick-top', 'top', TOPS.map((t, i) => [i, t.name, t.hex])); radios('pick-hat', 'hat', HATS.map((h) => [h.id, h.name]));
  function closeIntro() { cls.remove('is-intro', 'is-back'); $('intro').hidden = true; }
  async function begin(asList = false) {
    const { room, skin, top, hat } = pick, look = { skin, top, hat }, was = S.me, same = !was.isNew && (was.room ?? '') === room && ['skin', 'top', 'hat'].every((k) => was.look[k] === look[k]), button = $('enter');
    if (!same) {
      if (button.disabled) return; button.disabled = true; $('intro-note').textContent = '';
      const result = await save(room || null, look).catch(() => ({ error: 'That couldn’t be saved. Try again in a moment.' })); button.disabled = false; if (signal.aborted) return;
      if (result.state) live.take(result.state); if (result.error) { $('intro-note').textContent = result.error; return; }
    }
    enter(asList);
  }
  function enter(asList) {
    if (S.mode !== 'intro') return; S.mode = 'office'; closeIntro(); $('where').textContent = title(S.here); setKeys(); document.activeElement?.blur();
    if (!O.W || asList) setList(true); else buildPanel();
    if (!entered) { entered = true; live.connect(); } emit();
  }
  listen($('pick-crown'), 'change', () => O.crown.set(pick.crown === 'on'));
  listen($('intro'), 'submit', (e) => { e.preventDefault(); void begin(); });
  function openIntro(room) {
    if (S.mode !== 'office') return; boards.close(); if (S.list && O.W) setList(false); looseMouse(); stand(); S.mode = 'intro'; screen.settle(); if (typeof room === 'string') pick.room = room; renderRooms(); people.close(); $('crown').hidden = !O.crown?.earned(); if (O.crown) { pick.crown = O.crown.on() ? 'on' : 'off'; radios('pick-crown', 'crown', [['on', 'Wear it'], ['off', 'Leave it off']]); } cls.add('is-intro'); $('intro').hidden = false; $('intro-title').textContent = 'You and your room'; $('intro-note').textContent = ''; $('enter').textContent = 'Save and carry on';
    refreshPrompt(); $('panel').hidden = true; sheet(); if (O.me) O.me.path = null; $('intro').querySelector('input:checked')?.focus();
  }
  for (const b of root.querySelectorAll('[data-act]')) listen(b, 'click', () => {
    const { act } = b.dataset; if (act === 'sound') { sound.on = !sound.on; b.setAttribute('aria-pressed', sound.on); play.tick(); voice.tell(); } if (act === 'mic') { if (entered) voice.toggle(); } if (act === 'look') openIntro(); if (act === 'view') { boards.close(); O.setView(!S.fp); }
    if (act === 'list') { if (S.mode === 'intro') void begin(true); else if (O.W) setList(!S.list); }
  });
  function setKeys() {
    const game = S.mode === 'game', esc = screen.on ? ', Esc to leave full screen' : '';
    $('keys').textContent = game && screen.shut ? 'Click to go back to full screen, Esc to leave the game'
      : S.fp ? (game ? `Click to aim and fire, Shift to run, Space to jump${esc}` : `Click to look around, ${screen.on ? 'Esc to leave full screen' : 'Esc for the mouse'}, C for top view`)
        : game ? `WASD to move, click or F to fire, Shift to run, Space to jump${esc}` : 'WASD to walk, Shift to run, Space to jump, V to talk, T to chat, C for first person';
  }

  // ---------- Keyboard ----------
  Object.assign(O, { screen, say, arrived, ownerOf, short, roomName, dayOf, chatTo: (id) => people.show(id), goToDesk, showBoards, resting: () => boards.isOpen, deskHere: () => reception.here, looseMouse, stand, refreshPrompt, setKeys, sheet, setList, stopGame, FLAGS, jumped: () => { play.jump(); live.send({ t: 'jump' }); }, send: (m) => live.send(m) });
  const typing = (target) => target.matches?.('input:not([type=checkbox]),textarea');
  listen(window, 'keydown', (e) => {
    if (!O.W || S.mode === 'arena' || boards.isOpen) return; if (e.key === 'Escape' && e.target.matches?.('#panel input')) return e.target.blur();
    if (e.key === 'Escape' && screen.on) return screen.close(); // Chrome closes it by itself; this is for browsers that pass Esc on
    if (e.key === 'Escape' && S.mode === 'game' && $('result').hidden) return stopGame(); if (typing(e.target) || S.list || S.mode === 'intro' || $('games').open) return;
    const k = e.key.toLowerCase(), loose = e.target === document.body, held = e.ctrlKey || e.metaKey || e.altKey;
    if (playing()) { screen.swallow(e); if (S.mode === 'game' && !held && !screen.shut && k !== 'escape') void screen.open(); } else if (held) return; // holding Ctrl by mistake doesn't stop you moving
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { O.keys.add(k); e.preventDefault(); } if (k === 'shift' || k === 'f') O.keys.add(k);
    if (k === ' ' && (loose || !e.target.closest('button,input,a,[tabindex]'))) { e.preventDefault(); if (!e.repeat) O.jump(); }
    if (held) return;
    if (k === 'c' && !e.repeat) O.setView(!S.fp); if (k === 'q' && !e.repeat && S.mode === 'office') promptActs[1]?.[1]();
    if (k === 't' && !e.repeat && S.mode === 'office') { e.preventDefault(); return people.toggle(); }
    if (k === 'enter' && loose && reception.open && !people.open) { e.preventDefault(); looseMouse(); return reception.show(true); }
    if (k === 'enter' && loose && people.open) { e.preventDefault(); return people.focus(); }
    if (k === 'enter' && loose && S.mode === 'office' && !$('panel').hidden) { const input = $('panel').querySelector('.chat:not([hidden]) input'); if (input) { e.preventDefault(); looseMouse(); setPanel(true); input.focus(); return; } }
    if ((k === 'e' || (k === 'enter' && loose)) && !e.repeat && S.mode === 'office') promptActs[0]?.[1]();
  });
  // V to talk, anywhere but in a text box. By its place on the keyboard, so it works in any language
  listen(window, 'keydown', (e) => {
    if (e.code !== 'KeyV' || e.repeat || !entered || e.target.matches?.('input:not([type=checkbox],[type=radio],[type=range]),textarea')) return;
    if ((e.ctrlKey || e.metaKey || e.altKey) && S.mode !== 'arena' && !playing()) return; voice.press();
  });
  listen(window, 'keyup', (e) => { if (e.code === 'KeyV') voice.release(); }); listen(window, 'blur', () => voice.letGo());
  // A click on the game goes full screen, and back to it after Esc. The mouse is asked for again, in case opening it let go
  listen(window, 'pointerdown', (e) => { if (e.pointerType === 'mouse' && e.target.id === 'view' && playing()) void screen.open(() => { if (S.fp && !document.pointerLockElement) Promise.resolve(e.target.requestPointerLock?.()).catch(() => {}); }); });
  // After a mouse click, let go of the button, so Space jumps rather than pressing it again
  listen(window, 'click', (e) => { const t = document.activeElement; if (e.detail && S.mode !== 'intro' && S.mode !== 'arena' && !S.list && !$('games').open && $('result').hidden && t?.matches('button,input[type=checkbox]')) t.blur(); });
  const touch = () => { if (cls.contains('is-touch')) return; cls.add('is-touch'); if (S.mode === 'game') $('fire').hidden = false; };
  if (matchMedia('(pointer: coarse)').matches) touch(); listen(window, 'pointerdown', (e) => { if (e.pointerType === 'touch') touch(); }, { capture: true });

  // ---------- 3D ----------
  const has3d = location.hash !== '#no3d' && Boolean(document.createElement('canvas').getContext('webgl2')); let stopScene = null;
  if (has3d) { try { const { startScene } = await import('./scene.js'); if (!signal.aborted) stopScene = await startScene(O, pick); } catch (error) { console.warn('3D is not available:', error); O.W = O.me = null; } }
  if (!signal.aborted) {
    if (!O.W) { cls.add('is-nogl'); $('stage').hidden = true; $('intro-note').textContent = 'This browser can’t show 3D, so you’ll get a simple list of rooms.'; root.querySelector('.tools [data-act=list]').hidden = true; }
    $('enter').textContent = O.W ? 'Walk to the office' : 'Open the office'; $('enter').disabled = false; cls.add('is-ready');
    if (!state.me.isNew) enter(); // your avatar and room are saved: straight in. The Avatar button changes them
    if (process.env.NODE_ENV !== 'production') window.office = Object.assign(O, { live });
  }
  return () => { screen.close(); looseMouse(); stopping.abort(); clearInterval(pulsing); clearInterval(counting); clearTimeout(arenaIdle); arena?.stop(); boards.stop(); map.stop(); reception.stop(); voice.stop(); live.stop(); stopScene?.(); document.title = S.pageTitle; };
}
