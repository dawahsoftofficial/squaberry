// Office Arena in the browser: everyone who joined, in one match (the rules run on the live service, see
// lib/office-live/arena). This file draws it, plays it and listens to your keyboard, mouse or thumbs; online.js
// keeps it in step with the service. The office opens it from Pick a game (engine/main.js) and stops drawing itself.
import * as THREE from 'three';
import './arena.css';
import { LEVELS, levelOf, LOOKS, MAX, MINUTES } from '@/lib/office-live/arena/data.mjs';
import { BLAST, causeName, GUNS, lob, ORDER } from '@/lib/office-live/arena/guns.mjs';
import { isMap, MAPS, place, targets } from '@/lib/office-live/arena/map.mjs';
import { canSee, castMap, groundAt } from '@/lib/office-live/arena/physics.mjs';
import { carried, eyes, facing, tall } from '@/lib/office-live/arena/rules.mjs';
import { mountShell } from './ArenaShell';
import { fonts, forget, loadSky, loadTextures, material, model, warm } from './assets.js';
import { Effects } from './fx.js';
import { boots, gunModel, HOLD, loadGuns, work } from './guns-view.js';
import { Online } from './online.js';
import { Person, loadPeople } from './people.js';
import { KINDS, loadSounds, loadVoices, play, sound, wake } from './sound.js';
import { createTeam, keepResult } from './team.js';
import { createRides, createTvs } from './tv.js';
import { createVoices } from './voices.js';
import { daylight, ScoreScreen, SUN } from './world-view.js';
import { air, forgetWorlds, nameOf, openWorld } from './worlds.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const show = (el, on) => { if (el.hidden === on) el.hidden = !on; };
const KEYS = [[['W', 'A', 'S', 'D'], 'Move'], [['Mouse'], 'Look around'], [['Shift'], 'Run'], [['Left click'], 'Fire'], [['Space'], 'Jump'], [['Right click'], 'Aim'], [['C', 'Ctrl'], 'Crouch'], [['R'], 'Reload'], [['E'], 'Take a gun, open a door, talk to people, stop a song or a TV’s sound'], [['F', 'Wheel'], 'Knife or gun'], [['V'], 'Talk, tap to stay on'], [['Tab'], 'Scores'], [['Esc'], 'Menu']];
const THUMBS = [[['Left thumb'], 'Move (push far to run)'], [['Right thumb'], 'Look around'], [['Fire'], 'Hold and slide to aim'], [['Gun pictures'], 'Knife or gun']];
const saved = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage can be off */ } } };

// What several kills in a row are called: close together, and without dying in between.
const MULTI = { 2: 'Double kill', 3: 'Triple kill', 4: 'Quad kill', 5: 'Monster kill' }, SPREE = { 3: 'Killing spree', 5: 'Rampage', 7: 'Unstoppable', 10: 'Legendary' };
const FLASH = { pistol: 0.8, smg: 0.9, shotgun: 1.6, sniper: 1.5, rocket: 1.6 }, CYCLE = { pistol: 0.13, smg: 0.08, shotgun: 0.62, sniper: 0.9, rocket: 0.5, flame: 0.07, knife: 0.42 };

/** Keeps the sharp part of the sun's shadows round you in the wider arenas, moving in whole dots so edges don't crawl. */
function shadeFollower(sun) {
  const side = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), up = new THREE.Vector3().crossVectors(SUN, side).normalize(), to = new THREE.Vector3(); let was = ''; sun.target.updateMatrixWorld();
  return (at) => { const c = sun.shadow.camera, step = (c.right - c.left) / sun.shadow.mapSize.x * 96, tall = (c.top - c.bottom) / sun.shadow.mapSize.y * 96, a = at ? Math.round(at.dot(side) / step) * step : 0, b = at ? Math.round(at.dot(up) / tall) * tall : 0, key = `${a.toFixed(2)},${b.toFixed(2)}`; if (key === was) return; was = key; to.set(0, 0, 0).addScaledVector(side, a).addScaledVector(up, b); sun.target.position.copy(to); sun.position.copy(SUN).multiplyScalar(60).add(to); sun.target.updateMatrixWorld(); };
}

/**
 * Opens straight away with a loading bar. `send(message)` and `clog()` reach the live service, `me()` is your id,
 * `short(name)` the name to show, `named(ids)` a list of people in words, `mic()` turns your microphone on or off, `leave(why)` goes back to the office.
 * `team`: false for guests, who have no saved look, all-time scores or share link (team.js).
 */
export function createArena({ send, clog, me: myId, short, named, mic, leave: toOffice, quiet, team: onTeam = false }) {
  const host = document.createElement('div'); host.className = 'arena is-intro'; document.body.append(host); const unmount = mountShell(host);
  const stopping = new AbortController(), { signal } = stopping, listen = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal, ...options });
  const $ = (id) => host.querySelector(`#a-${id}`), body = host, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const team = onTeam ? createTeam({ $, show, put, esc, listen, short, me: myId, closed: () => { if (menuOpen()) { show($('menu'), true); $('resume').focus(); } } }) : null; let menuOpen = () => false;
  if (team) { listen($('scores'), 'click', () => team.scores()); listen($('share'), 'click', () => team.invite()); listen($('menu-share'), 'click', () => { show($('menu'), false); team.invite(); }); }
  /** 'lobby', 'waiting' (a guest in line), 'joining', 'match', 'lost' (no connection), 'over' (the result) or 'closed'. */
  let mode = 'lobby', loaded = false, touch = matchMedia('(pointer: coarse)').matches, status = { phase: 'idle', left: 0, ids: [], max: 8 }, statusAt = 0, handle = 0;
  { const style = getComputedStyle(document.documentElement), of = (name) => style.getPropertyValue(name).trim(); fonts.head = `${of('--font-fraunces') || 'Georgia'}, Georgia, serif`; fonts.body = `${of('--font-figtree') || 'system-ui'}, system-ui, sans-serif`; }

  /* ---------- Before you play ---------- */
  let look = LOOKS.some((l) => l.id === saved.get('sq-arena-who')) ? saved.get('sq-arena-who') : LOOKS[Math.abs(myId()) % LOOKS.length].id, onLook = () => {}, onMap = () => {}, chosen = Boolean(saved.get('sq-arena-who'));
  const chips = (name, list, on) => list.map(([v, text]) => `<label class="pick"><input type="radio" name="${name}" value="${v}" ${v === on ? 'checked' : ''}><span>${text}</span></label>`).join('');
  /** Once you've chosen who you look like it stays chosen, with a button to change it. */
  const drawLook = () => { $('pick-look').innerHTML = chips('look', LOOKS.map((l) => [l.id, l.name]), look); show($('look'), !chosen); show($('looks-like'), chosen); put($('look-name'), LOOKS.find((l) => l.id === look).name); };
  const setLook = (id, keep = true) => { if (!LOOKS.some((l) => l.id === id)) return; look = id; saved.set('sq-arena-who', id); if (keep) team?.saveLook(id); if (mode === 'waiting') send({ t: 'arena-join', look }); onLook(); };
  drawLook(); listen($('pick-look'), 'change', (e) => setLook(e.target.value)); listen($('change-look'), 'click', () => { chosen = false; drawLook(); $('pick-look').querySelector(':checked')?.focus(); });
  team?.ready.then((t) => { if (t?.look && t.look !== look) { look = t.look; saved.set('sq-arena-who', look); onLook(); } if (t?.look) chosen = true; drawLook(); show($('scores'), true); show($('share'), true); });
  // What to play. The first person in decides; everyone else sees what was chosen.
  let map = isMap(saved.get('sq-arena-map')) ? saved.get('sq-arena-map') : MAPS[0].id, minutes = MINUTES.includes(+saved.get('sq-arena-minutes')) ? +saved.get('sq-arena-minutes') : 5, wantBots = 0, level = levelOf(saved.get('sq-arena-level')).id;
  $('pick-map').innerHTML = chips('map', MAPS.map((m) => [m.id, m.name]), map); $('pick-minutes').innerHTML = chips('minutes', MINUTES.map((m) => [m, `${m} min`]), minutes);
  // How good the bots are: on the start screen, and in the menu during a match.
  const drawLevel = (id) => { for (const o of host.querySelectorAll('.levels input')) o.checked = o.value === id; };
  for (const o of host.querySelectorAll('.levels')) o.innerHTML = chips(o.id, LEVELS.map((l) => [l.id, l.name]), level); for (const o of host.querySelectorAll('.levels')) listen(o, 'change', (e) => { level = e.target.value; saved.set('sq-arena-level', level); if (status.ids.includes(myId())) send({ t: 'arena-bots', n: botsOn, level }); else drawLevel(level); });
  listen($('pick-map'), 'change', (e) => { map = e.target.value; saved.set('sq-arena-map', map); onMap(); }); listen($('pick-minutes'), 'change', (e) => { minutes = +e.target.value; saved.set('sq-arena-minutes', minutes); });
  const bots = (n) => (n === 0 ? 'No bots' : n === 1 ? '1 bot' : `${n} bots`), drawBots = (n) => { for (const o of host.querySelectorAll('.step output')) put(o, bots(n)); };
  const drawKeys = () => { for (const d of host.querySelectorAll('.keys')) d.innerHTML = (touch ? THUMBS : KEYS).map(([k, t]) => `<div><dt>${k.map((x) => `<kbd>${x}</kbd>`).join('')}</dt><dd>${t}</dd></div>`).join(''); };
  const setTouch = (on) => { touch = on; body.classList.toggle('is-touch', on); drawKeys(); }; setTouch(touch);
  if (!document.fullscreenEnabled) body.classList.add('no-full');
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  /** Guests can only play while somebody from the team is in; the live service decides (`arena-wait`). Guests have ids below 0. */
  const teamIn = () => status.ids.some((id) => id >= 0); let inLine = { place: 1, full: false };
  /** Who else is in, for the start screen and the result. */
  function drawStatus() {
    const others = status.ids.filter((id) => id !== myId()), who = list(status.ids.map((id, i) => [id, status.names?.[i]]).filter(([id]) => id !== myId()).map(([id, n]) => (/ \(guest\)$/.test(n ?? '') ? n : named([id]) || n || 'Someone'))), are = others.length > 1 ? 'are' : 'is', left = Math.max(0, Math.round(status.left - (performance.now() - statusAt) / 1000));
    const game = `${nameOf(status.map)}, ${status.minutes} minutes`;
    const line = !others.length ? '' : status.open ? `${who} ${are} in, waiting for one more.` : status.phase === 'wait' ? `${who} ${are} in. Starts in ${left} seconds.` : status.phase === 'count' ? `${who} ${are} just starting.` : `${who} ${are} playing now, ${mmss(left)} left.`;
    if (mode === 'waiting') { put($('intro-title'), 'You’re on the wait list'); put($('who'), `${inLine.full ? 'The match is full. You go in as soon as somebody leaves.' : 'You go in as soon as somebody from the team is playing.'} ${inLine.place > 1 ? `${inLine.place - 1} ahead of you.` : 'You’re first in line.'} Keep this page open.`); }
    if (mode === 'lobby' && !team && !teamIn()) { show($('setup'), false); put($('play'), 'Join the wait list'); put($('intro-title'), 'Not open yet'); put($('who'), 'Nobody from the team is playing yet. Join the wait list, and you go in when somebody is.'); }
    else if (mode === 'lobby') { const n = team ? status.waiting ?? 0 : 0, queue = n ? ` ${n === 1 ? 'A guest is' : `${n} guests are`} on the wait list.` : ''; put($('play'), 'Play'); show($('setup'), !others.length); put($('intro-title'), others.length ? 'Join the match' : 'Start a match'); put($('who'), (line ? `${line} ${game}.` : wantBots ? `You against ${bots(wantBots)}, and anyone who joins.` : 'Nobody else is in yet. The round starts when someone joins you.') + queue); if (others.length) onMap(); } if (mode === 'over' && winners) put($('board-sub'), line ? `${placed} ${line}` : placed);
  }
  const list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
  for (const b of host.querySelectorAll('.step button')) listen(b, 'click', () => { const by = b.dataset.by === '+' ? 1 : -1, n = clamp((status.ids.includes(myId()) ? botsOn : wantBots) + by, 0, MAX - 1); if (status.ids.includes(myId())) send({ t: 'arena-bots', n }); else { wantBots = n; drawBots(n); drawStatus(); } });
  let botsOn = 0, levelOn = '';
  let winners = null, placed = '';
  const beat = setInterval(() => { if (mode === 'lobby' || mode === 'over') drawStatus(); }, 1000);
  const note = (text) => { show($('loading'), Boolean(text) || !loaded); show($('loadbar'), !loaded); put($('load'), text); };

  /* ---------- 3D set-up ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, powerPreference: 'high-performance' }); // see-through only where the bazaar's TV is
  let api = null; // what the page can do once everything has loaded
  const ready = run();
  ready.catch(() => {});

async function run() {
  let ratio = Math.min(devicePixelRatio, touch ? 1.5 : 1.75); const small = touch && Math.min(screen.width, screen.height) < 700; renderer.setPixelRatio(ratio); renderer.autoClear = false; renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, 0.05, 400); camera.rotation.order = 'YXZ'; scene.fog = new THREE.Fog('#b9c6d2', 45, 210);
  const bar = $('loadbar').firstElementChild, tell = (k, text) => { bar.style.transform = `scaleX(${k})`; put($('load'), text); }; tell(0.04, 'Loading the street…');
  const [kitFile] = await Promise.all([model('kit'), loadTextures(small, Math.min(8, renderer.capabilities.getMaxAnisotropy()), (k) => tell(0.04 + k * 0.7, 'Loading the street…')), loadSounds()]); tell(0.78, 'Loading people and guns…'); await Promise.all([loadPeople(), loadGuns()]); tell(0.86, 'Building the street…'); await new Promise((r) => setTimeout(r, 30));
  const { sky, light } = await loadSky(renderer, small); scene.background = sky; scene.environment = light; scene.environmentIntensity = 0.95; scene.backgroundIntensity = 1.05;
  const sun = new THREE.DirectionalLight('#fff1dc', 3.6); sun.position.copy(SUN).multiplyScalar(60); sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 2048 : 4096); Object.assign(sun.shadow.camera, { left: -33, right: 33, top: 30, bottom: -30, near: 10, far: 110 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 1.6; scene.add(sun);
  if (signal.aborted) return; const firstMap = status.ids.length ? status.map : map; let world = await openWorld(firstMap, kitFile, { calm, small }); scene.add(world.group); air({ scene, sun, renderer }); const screenBoard = new ScoreScreen(), fx = new Effects(scene, calm, small ? 450 : 1000), voices = createVoices(), tv = createTvs($('stage'), scene), rides = createRides($('stage'), scene); scene.add(screenBoard.mesh); const shadeAt = shadeFollower(sun);
  /** Changes the arena. One at a time, and only the last one asked for matters. */
  let opening = Promise.resolve(), wanted = firstMap; const openMap = (id) => { wanted = id; return (opening = opening.then(async () => { if (id !== wanted || world.id === id) return; note(`Opening ${nameOf(id)}…`); await new Promise((r) => setTimeout(r, 40)); const next = await openWorld(id, kitFile, { calm, small }); scene.remove(world.group); world = next; scene.add(world.group); air({ scene, sun, renderer }); screenBoard.move(); fx.wipe(); layDrums(); sun.shadow.needsUpdate = true; await renderer.compileAsync(scene, camera); if (id === wanted) note(''); }).catch((error) => { console.warn('That arena could not open:', error); note('That arena couldn’t open. Try another.'); })); };

  // Your own hands and gun are drawn on top of everything, so they never poke into walls.
  const hand = new THREE.Scene(), handCam = new THREE.PerspectiveCamera(54, 1, 0.01, 10), grip = new THREE.Group(); hand.environment = light; const handSun = new THREE.DirectionalLight('#fff1dc', 3); hand.add(handSun, handSun.target, grip); const handFx = new Effects(hand, true, 24);
  const held = Object.fromEntries(ORDER.map((k) => { const g = gunModel(k); g.visible = false; grip.add(g); return [k, g]; })); let arms = null;
  const wear = (id) => { arms?.dispose(); arms = new Person(id, { arms: true }); arms.root.position.set(0.05, -1.6, -0.1); arms.root.rotation.y = Math.PI; hand.add(arms.root); arms.relaxed = ['L_Clavicle', 'R_Clavicle', 'L_UpperArm', 'R_UpperArm', 'L_Forearm', 'R_Forearm'].map((n) => [arms.b[n], arms.b[n].quaternion.clone()]); };

  // Small pictures of the guns for the slots, drawn once with the same renderer.
  const shots = {}; { const s = new THREE.Scene(); s.environment = light; s.environmentIntensity = 4; const l = new THREE.DirectionalLight('#fff', 9); l.position.set(1, 2, 3); s.add(l); renderer.setPixelRatio(1); renderer.setSize(192, 112, false); for (const k of ORDER) { const m = gunModel(k); m.rotation.y = Math.PI / 2; const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), w = Math.max(z.x, z.y * 192 / 112) * 0.54, cam = new THREE.OrthographicCamera(-w, w, w * 112 / 192, -w * 112 / 192, 0.1, 10); cam.position.set(c.x, c.y, 5); s.add(m); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, cam); shots[k] = $('view').toDataURL(); s.remove(m); } renderer.setPixelRatio(ratio); }
  $('slots').innerHTML = ['1', '2'].map((n) => `<button type="button" tabindex="-1"><em>${n}</em><img alt=""></button>`).join('');

  /** The person on the start screen. */
  let shown = null; const faces = {}; const showLook = () => { shown?.root.removeFromParent(); shown = faces[look] ??= new Person(look); shown.setGun('smg'); scene.add(shown.root); }; onLook = showLook; showLook();

  /* ---------- Pickups: the real thing, lying where you find it ---------- */
  const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 20, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.78, 'rgba(255,255,255,.16)'); g.addColorStop(0.88, 'rgba(255,255,255,.85)'); g.addColorStop(0.96, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })(), ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), finds = new Map();
  const kitMesh = (n) => { const g = new THREE.Group(); kitFile.scene.getObjectByName(n).traverse((o) => { if (o.isMesh) { const m = new THREE.Mesh(o.geometry, propMat(o.material.name)); m.applyMatrix4(o.matrixWorld); m.castShadow = m.receiveShadow = true; g.add(m); } }); return g; };
  const propMats = {}, propMat = (k) => (propMats[k] ??= (() => { const m = material(k).clone(); m.vertexColors = false; return m; })());
  /* Red barrels stand apart from the rest of the place, because they can go. */
  const drums = new THREE.Group(); scene.add(drums); const layDrums = () => { drums.clear(); for (const b of online.game.barrels) { const m = kitMesh('barrel'); m.position.set(b.x, b.y, b.z); m.rotation.y = b.turn; m.visible = !b.gone; drums.add(m); if (b.lit && !b.gone) alight(b); } }, alight = (b) => { fx.burn(b.x, b.y + 0.85, b.z, { size: 0.42, time: 3, smoke: 0.8, on: () => !b.gone }); };
  const addItem = (i) => {
    const g = new THREE.Group(), thing = new THREE.Group(); if (i.kind === 'gun') { const m = gunModel(i.gun); m.traverse((o) => { o.castShadow = o.receiveShadow = !!o.isMesh; }); const b = new THREE.Box3().setFromObject(m); m.rotation.z = Math.PI / 2; m.position.set((b.max.y + b.min.y) / 2, -b.min.x + 0.012, 0); m.position.y = Math.max(0.03, (b.max.x - b.min.x) / 2 + 0.005); thing.add(m); thing.scale.setScalar(i.gun === 'pistol' ? 1.4 : 1.15); } else if (i.kind === 'boots') { const m = boots(); m.scale.setScalar(1.35); thing.add(m); } else { const m = kitMesh(i.kind === 'health' ? 'medic' : 'ammo'); m.scale.setScalar(i.kind === 'health' ? 1.15 : 1.5); thing.add(m); if (i.kind === 'ammo') { const n = kitMesh('ammo'); n.scale.setScalar(1.5); n.position.set(0.19, 0, 0.06); n.rotation.y = 0.5; thing.add(n); } }
    thing.rotation.y = i.x * 1.7 + i.z; const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, color: i.kind === 'gun' ? '#ffd9a0' : i.kind === 'health' ? '#ff9d92' : i.kind === 'boots' ? '#ffb347' : '#b9e3a4', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); ring.position.y = 0.012; ring.scale.setScalar(i.kind === 'gun' ? 1.5 : 1.05); g.add(thing, ring); g.position.set(i.x, i.y, i.z); scene.add(g); finds.set(i, { g, thing, ring });
  };
  const dropItem = (i) => { const p = finds.get(i); if (p) { scene.remove(p.g); p.ring.material.dispose(); finds.delete(i); } };

  /* ---------- People ---------- */
  const people = new Map();
  const tag = (name) => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); for (let s = 32; s > 14; s -= 2) { x.font = `600 ${s}px ${fonts.body}`; if (x.measureText(name).width < 236) break; } x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 9; x.fillStyle = '#fffffd'; for (let i = 0; i < 3; i++) x.fillText(name, 128, 33); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false })); s.scale.set(0.14, 0.035, 1); s.center.set(0.5, 0); return s; };
  const colorOf = (p) => LOOKS.find((l) => l.id === p.look).color;
  const where = (o) => { const x = o.x - camera.position.x, z = o.z - camera.position.z, d = Math.hypot(x, z, (o.y ?? 0) - camera.position.y); return [clamp(1.12 - d / 44, 0, 1) ** 1.7 * 0.97, clamp((x * Math.cos(camera.rotation.y) - z * Math.sin(camera.rotation.y)) / (d + 4), -0.8, 0.8)]; };

  /* ---------- What happens when the game says so ---------- */
  let me = null, overAt = 0, kick = 0, shake = 0, eyeY = 1.5, bob = 0, stepAt = 0, deathCam = null, dip = 0, drawn = 0, lastPing = 0, cycle = 1, sunlit = 1;
  const dropPerson = (p) => { const a = people.get(p); if (a.tag) { a.tag.material.map.dispose(); a.tag.material.dispose(); } a.dispose(); people.delete(p); }, clearPeople = () => { for (const p of [...people.keys()]) dropPerson(p); };
  const push = { up: 0, side: 0, back: 0 }, spraying = new Map(), calls = []; let counted = 0, worn = '', ticked = 0, callT = 0;
  const v3 = new THREE.Vector3(), muzzleOf = (a, gun) => (a?.guns[gun] ? a.guns[gun].localToWorld(v3.set(...HOLD[gun].muzzle)) : null);
  const blast = (r, size) => { const [v, s] = where(r), y = groundAt(r.x, r.z, r.y + 0.2); fx.boom(r.x, r.y, r.z, size, r.y - y < 1.4 ? { y } : null); play.boom(Math.max(0.2, v), s); world.extra?.scare?.(r.x, r.z); if (me?.alive && !calm) shake = Math.max(shake, v); };
  /** Points for hitting a practice board: 10 in the middle, 1 at the edge. */
  const score = (rays) => { let best = 0; for (const r of rays) { const t = targets[r.target]; if (t) best = Math.max(best, clamp(10 - Math.floor(Math.hypot(r.x - t.x, r.y - t.y, r.z - t.z) / 0.045), 1, 10)); } if (best) say(best === 10 ? 'Bullseye! 10' : `${best} out of 10`); };
  /** A big call across the screen. Several wait their turn. */
  const call = (text, big, small = '') => calls.push({ text, big, small });
  const events = {
    /** Joined, or a new round: everything is where it starts. */
    all() {
      if (mode === 'closed' || mode === 'lobby') { send({ t: 'arena-leave' }); online.stop(); return; }
      const called = mode === 'waiting'; mode = 'match'; winners = null; stand.visible = false; if (called) { show($('play'), true); play.street(true); play.count(true); } shown.root.removeFromParent(); body.classList.remove('is-intro', 'is-over'); for (const id of ['intro', 'controls', 'board', 'link', 'best', 'invite']) show($(id), false); show($('hud'), true); show($('touch'), touch);
      for (const i of [...finds.keys()]) dropItem(i); game.items.forEach(addItem); fx.wipe(); layDrums(); world.extra?.people?.follow(game.crowd.list); voices.use(world.extra?.people, online.tvOff); rides.use(world.extra?.people); for (const a of people.values()) a.stand(); $('feed').innerHTML = ''; put($('big'), ''); $('big').className = ''; counted = 0; ticked = 0; calls.length = 0; mine();
      if (game.state === 'wait') { if (online.end) say('Have a look around while the others join'); } else if (game.state === 'play') say('Press E by a gun to take it');
      if (called && !touch) { openMenu(); put($('lock-note'), 'You’re in. Press Carry on to play.'); }
    },
    who({ fresh }) {
      if (!fresh && online.bots !== botsOn) say(bots(online.bots)); else if (!fresh && levelOn && online.level !== levelOn) say(`Bots: ${levelOf(online.level).name.toLowerCase()}`); botsOn = online.bots; drawBots(botsOn); if (levelOn !== online.level) { levelOn = online.level; drawLevel(levelOn); }
      for (const p of [...people.keys()]) if (!game.players.includes(p) || people.get(p).id !== p.look) dropPerson(p);
      for (const p of game.players) { if (!p.bot && !p.guest) p.name = short(p.name); if (people.has(p)) continue; const a = new Person(p.look); a.walked = 0; if (!p.me) { a.tag = tag(p.name); a.tag.position.y = 1.92; a.root.add(a.tag); } scene.add(a.root); a.root.visible = false; people.set(p, a); }
      me = online.me; if (worn !== me.look) { worn = me.look; wear(worn); } drawBoard();
    },
    state() { if (game.state === 'play') { $('big').className = ''; put($('big'), 'Go!'); play.count(true); setTimeout(() => { if ($('big').textContent === 'Go!') put($('big'), ''); }, 700); } },
    spawn({ p }) { people.get(p)?.stand(); if (p.me) { mine(); $('big').className = ''; put($('big'), ''); } },
    fire({ p, gun, rays, f }) {
      if (!people.has(p)) return; const [v, s] = p.me ? [1, 0] : where(p), g = GUNS[gun], a = people.get(p); play.shot(gun, v, s); const big = FLASH[gun]; world.extra?.scare?.(p.x, p.z);
      const c = Math.cos(p.yaw), sn = Math.sin(p.yaw); let m;
      if (p.me) {
        // Recoil moves the aim itself, so the crosshair is always exactly where the next shot goes.
        const k = (calm ? 0.5 : 1) * (1 - 0.3 * p.aim) * (1 - 0.25 * p.crouch); push.up += g.kick * k; push.side += (Math.random() - 0.5) * 2 * g.side * k; kick = Math.min(0.09, kick + Math.min(0.05, g.kick) * (calm ? 0.35 : 1)); drawn = Math.max(drawn, 1); cycle = 0;
      } else a.shoot();
      if (gun === 'flame') { spraying.set(p, clock + 0.14); return; }
      if (gun === 'knife') { const r = rays[0]; if (r && !r.sky) { if (r.who) fx.cloth(r.x, r.y, r.z, f); else fx.impact(r.x, r.y, r.z, r.normal, 0.5); const [w, q] = where(r); play.chip(w * 0.3, q); } return; }
      if (p.me) { const side = 0.13 * (1 - p.aim); m = { x: p.x + c * side + f.x * 0.9, y: p.y + eyes(p) - 0.1 + f.y * 0.9, z: p.z - sn * side + f.z * 0.9 }; fx.flash(m.x, m.y, m.z, 5 * big, 0.05); held[gun].updateWorldMatrix(true, false); if (me.aim < 0.8 || gun !== 'sniper') { const q = held[gun].localToWorld(v3.set(...HOLD[gun].muzzle)); handFx.muzzle(q.x, q.y, q.z, { x: 0, y: 0, z: -1 }, big * 0.55, true); } }
      else { const q = muzzleOf(a, gun); m = q ? { x: q.x, y: q.y, z: q.z } : { x: p.x, y: p.y + 1.4, z: p.z }; fx.muzzle(m.x, m.y, m.z, f, big); }
      if (gun === 'rocket') for (let i = 0; i < 9; i++) fx.puff(m.x - f.x * 1.6, m.y, m.z - f.z * 1.6, -f.x * (2 + i * 0.5), 0.4, -f.z * (2 + i * 0.5), { size: 0.2, grow: 1.2, life: 1 + i * 0.08, a: 0.4, r: 0.55, g: 0.53, b: 0.5, drag: 2.4 }); // the blast out of the back
      const b = HOLD[gun].brass; if (b && gun !== 'sniper' && gun !== 'shotgun') fx.brass(p.x + c * 0.24 + f.x * 0.6, p.y + eyes(p) - 0.16, p.z - sn * 0.24 + f.z * 0.6, c * (1.4 + Math.random()) + p.vx, 1.6 + Math.random(), -sn * (1.4 + Math.random()) + p.vz);
      let chip = 0; for (const [i, r] of rays.entries()) {
        if (g.pellets === 1 && (gun !== 'smg' || Math.random() < 0.4)) fx.tracer(m.x, m.y, m.z, r.x, r.y, r.z); if (r.who) { if (i < 3) fx.cloth(r.x, r.y, r.z, f); continue; } if (r.sky) continue;
        fx.impact(r.x, r.y, r.z, r.normal, gun === 'sniper' ? 1.7 : 1); if (p.me) fx.spot(r.x, r.y, r.z, Math.hypot(r.x - p.x, r.z - p.z)); if (!chip++) { const [w, q] = where(r); play.chip(w, q); }
      }
      if (p.me) score(rays);
    },
    boom({ r }) { blast(r, BLAST.rocket.splash); },
    lit({ b }) { alight(b); }, burst({ b }) { if (drums.children[b.n]) drums.children[b.n].visible = false; blast({ x: b.x, y: b.y + 0.5, z: b.z }, BLAST.barrel.splash); },
    loaded({ p }) { if (p.me) play.ready(); },
    hurt({ q, by, dmg, head }) {
      people.get(q)?.hurt(); if (by.me && q !== by) { $('mark').className = head ? 'head' : ''; mark = 1; if (performance.now() - lastPing > 50) { play.hit(head); lastPing = performance.now(); } }
      if (q.me) { play.hurt(); ouch = Math.min(0.75, ouch + dmg / 60); if (by !== q && by.x !== undefined) { const i = document.createElement('i'); $('dirs').append(i); hits.push({ i, by: { x: by.x, z: by.z }, life: 1 }); if (hits.length > 5) hits.shift().i.remove(); } } else if (dmg > 15) { const [v, s] = where(q); play.hurt(v * 0.7, s); }
    },
    out({ q, by, gun, multi, spree, ended }) {
      const a = people.get(q), [v, s] = q.me ? [0.99, 0] : where(q); a.fall(); play.out(v, s); const li = document.createElement('li'), n = (p) => (p.me ? 'You' : esc(p.name)); li.className = q.me || by.me ? 'me' : ''; li.innerHTML = q === by ? `${n(q)}<small>${causeName(gun)}</small>own goal` : `${n(by)}<small>${causeName(gun)}</small>${n(q)}`; if (SPREE[spree] && !by.me && by !== q) li.innerHTML += `<em>${SPREE[spree]}</em>`; $('feed').append(li); while ($('feed').children.length > (touch ? 3 : 5)) $('feed').firstChild.remove(); setTimeout(() => li.remove(), 5500);
      if (by.me && q !== by) { const m = MULTI[Math.min(5, multi)]; if (m) call(m, multi - 1); if (SPREE[spree]) call(SPREE[spree], spree > 4 ? 3 : 2, `${spree} kills without dying`); if (ended) call('Shut down', 1, `You ended ${esc(q.name)}’s spree of ${ended}`); if (!m && !SPREE[spree] && !ended) say(`You got ${q.name}`); }
      if (q.me) { play.stop(); deathCam = { x: q.x, y: groundAt(q.x, q.z, q.y + 0.3), z: q.z, a: q.yaw }; $('big').className = ''; $('big').innerHTML = q === by ? `Own goal!<small>${causeName(gun)}</small>` : `${esc(by.name)} got you<small>${causeName(gun)}</small>`; }
      drawBoard();
    },
    /** Somebody who lives there was hit, fell, got up again, or (the beggar) finds his leg cured. */
    folk({ f, what, by }) { if (menuOpen()) drawDead(); const crowd = world.extra?.people; if (!crowd) return; crowd.hit(f.n, what); if (what !== 'up') voices.react(crowd.all[f.n], what, camera); if (what === 'out' && by.me) say(`${f.name} is down. Shame on you!`); },
    tv({ n, by }) { if (menuOpen()) drawDead(); const t = place.tvs?.[n]; if (!t) return; const [v, s] = where(t); play.smash(v, s); fx.burn(t.x, t.y, t.z, { size: 0.2, time: 5, smoke: 0.8, quiet: true }); voices.uproar(n); say(by.me ? 'You broke the TV!' : `${by.name} broke the TV`); },
    mend() { voices.mended(); if (menuOpen()) drawDead(); },
    door({ d }) { const [v, s] = where({ x: d.x, y: d.y + 1, z: d.z }); play.door(d.open, v, s); },
    drop({ i }) { addItem(i); }, gone({ i }) { dropItem(i); },
    pick({ p, i }) { if (p.me) { play.pick(i.kind); say(i.kind === 'health' ? '+50 health' : i.kind === 'ammo' ? 'Ammo' : i.kind === 'boots' ? 'Jump boots: press jump again in the air' : GUNS[i.gun].name); } },
    reload({ p }) { const [v, s] = p.me ? [1, 0] : where(p); play.reload(p.gun, p.me ? 1 : v * 0.7, s); }, swap({ p }) { if (p.me) { drawn = 0; cycle = 1; play.stop(); play.swap(); zoom = GUNS.sniper.zoom; } }, empty({ p }) { if (p.me) play.empty(); },
    jump({ p, twice }) { const [v, s] = p.me ? [1, 0] : where(p); play.jump(v, s); if (twice) { play.boost(v, s); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; fx.puff(p.x, p.y + 0.1, p.z, Math.cos(a) * 2.6, -1.2, Math.sin(a) * 2.6, { size: 0.12, grow: 0.9, life: 0.45, a: 0.5, r: 1, g: 0.72, b: 0.4, drag: 4 }); } } }, land({ p, hard }) { const [v, s] = p.me ? [1, 0] : where(p); play.land(v, s); if (p.me && !calm) dip = Math.min(0.16, hard * 0.014); },
    over({ rows, note: proof }) {
      mode = 'over'; void keepResult(proof); for (const k in keys) keys[k] = false; touchReset(); closeMenu(); show($('board'), false); body.classList.add('is-over'); $('big').className = ''; put($('big'), 'Time!'); play.count(true); for (const r of rows) if (!r.bot && !r.guest) r.name = short(r.name);
      setTimeout(() => { if (mode !== 'over') return; document.exitPointerLock?.(); put($('big'), ''); crown(rows); board(true, rows); }, 1100);
    },
  };
  const online = new Online({ send, clog, read, tell: (event, data) => events[event]?.(data) }), { game, aim } = online;
  /** Who is ahead: on the big screen in the arena and down the left of yours. */
  const drawBoard = () => {
    const rows = game.ranking(); screenBoard.draw(rows); const mineAt = rows.findIndex((p) => p.me), top = rows.slice(0, 5); if (mineAt > 4) top[4] = rows[mineAt];
    $('stand').innerHTML = top.map((p) => `<li class="${p.me ? 'me' : ''}"><small>${rows.indexOf(p) + 1}</small><i style="--c:${colorOf(p)}"></i><span>${p.me ? 'You' : esc(p.name)}</span><b>${p.score}</b></li>`).join('');
  };
  /** Back on your feet, wherever that is. */
  const mine = () => { eyeY = me.y + eyes(me); kick = 0; Object.assign(push, { up: 0, side: 0, back: 0 }); deathCam = null; drawn = 0; cycle = 1; touchReset(); };
  let mark = 0, ouch = 0, sayT = 0, zoom = GUNS.sniper.zoom; const hits = []; const say = (t) => { put($('msg'), t); sayT = 2.2; };

  /* ---------- Joining, the menu and scores ---------- */
  let menu = false, free = false; menuOpen = () => menu;
  const inMatch = () => mode === 'joining' || mode === 'match' || mode === 'lost';
  const join = (n) => { online.you = myId(); return send({ t: 'arena-join', look, bots: n, level, map, minutes }); };
  const begin = () => {
    if (!loaded) return; if (!join(wantBots)) return note('You’re not connected yet. Try again in a moment.'); note('');
    chosen = true; drawLook(); setLook(look); wake(); if (!team && !teamIn()) return hold({ place: 1, full: false }); mode = 'joining'; play.street(true); fx.wipe(); document.activeElement?.blur(); void enter();
  };
  /** To the start screen, for another look or another match. */
  const lobby = (text = '') => {
    if (inMatch()) send({ t: 'arena-leave' }); navigator.keyboard?.unlock?.(); online.stop(); mode = 'lobby'; drawBots(wantBots); botsOn = 0; levelOn = ''; drawLevel(level); winners = null; calls.length = 0; fx.wipe(); spraying.clear(); stand.visible = false; menu = false; for (const i of [...finds.keys()]) dropItem(i); clearPeople(); me = null; body.classList.add('is-intro'); body.classList.remove('is-over');
    for (const id of ['hud', 'touch', 'menu', 'board', 'link', 'best', 'invite', 'sounds']) show($(id), false); show($('intro'), true); show($('play'), true); show($('controls'), true); play.street(false); play.stop(); voices.use(null); tv.stop(); rides.stop(); world.extra?.people?.follow(null); showLook(); $('scope').style.visibility = 'hidden'; $('ouch').style.opacity = 0; note(text); drawStatus(); if (document.pointerLockElement) document.exitPointerLock();
  };
  /** A guest in line. They go in by themselves (`all`), but the mouse needs a click, so they come in with the menu open. */
  const hold = (m) => { inLine = m; if (mode !== 'waiting') { mode = 'waiting'; lobby(); mode = 'waiting'; show($('play'), false); show($('setup'), false); } drawStatus(); };
  const quit = () => { lobby(); toOffice(); };
  /** The menu's button for the people of the bazaar who have been killed. */
  const drawDead = () => { const n = game.crowd.list.filter((f) => f.down).length, tvs = online.tvOff?.size ?? 0, b = $('revive'); if (!n && !tvs && document.activeElement === b) $('resume').focus(); show(b, n + tvs > 0); const who = n === 1 ? 'Bring back the person killed' : `Bring back the ${n} people killed`, fix = tvs > 1 ? 'fix the TVs' : 'fix the TV'; put(b, !tvs ? who : n ? `${who} and ${fix}` : fix.replace('f', 'F')); };
  listen($('revive'), 'click', () => send({ t: 'arena-revive' }));
  const openMenu = () => { if (menu || !inMatch()) return; menu = true; show($('menu-share'), Boolean(team)); drawDead(); for (const k in keys) keys[k] = false; touchReset(); put($('lock-note'), ''); show($('menu'), true); if (document.pointerLockElement) document.exitPointerLock(); $('resume').focus(); };
  const closeMenu = () => { menu = false; show($('menu'), false); show($('sounds'), false); show($('invite'), false); };
  const setBots = (n) => send({ t: 'arena-bots', n: clamp(n, 0, MAX - 1) }), alone = () => game.state === 'wait' && !online.end; // `alone`: nobody to play against yet
  const resume = () => { wake(); closeMenu(); document.activeElement?.blur(); };
  /* Going in: the mouse, full screen, then the keys. */
  // Every key the browser might use, so Ctrl+W, Ctrl+T and the like reach the game. Not Esc, so one press still gets you out, nor the Windows key.
  const HELD = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((k) => 'Key' + k).concat([...'0123456789'].flatMap((n) => ['Digit' + n, 'Numpad' + n]), [...Array(12)].map((_, i) => 'F' + (i + 1)), ['Control', 'Shift', 'Alt', 'Bracket'].flatMap((k) => [k + 'Left', k + 'Right']), ['Up', 'Down', 'Left', 'Right'].map((k) => 'Arrow' + k), 'Tab Space Enter Backspace Insert Delete Home End PageUp PageDown Minus Equal NumpadAdd NumpadSubtract Backquote Backslash Semicolon Quote Comma Period Slash CapsLock'.split(' '));
  const goFull = async () => {
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* refused: carry on in the window */ }
    try { if (document.fullscreenElement && inMatch()) await navigator.keyboard?.lock?.(HELD); } catch { /* only Chrome and Edge can hold the keys */ }
  };
  const grab = async () => { if (touch || document.pointerLockElement) return; try { await $('view').requestPointerLock(); } catch { free = true; } };
  let dropped = -1e4;
  /** Call from a click. The mouse goes first: full screen uses the click up, and Chrome then refuses the mouse. It also refuses it for 1.25 seconds after Esc. */
  const enter = async () => {
    if (touch) return; const wait = dropped + 1300 - performance.now();
    if (wait > 0) { put($('lock-note'), 'One moment…'); await new Promise((r) => setTimeout(r, wait)); if (!inMatch()) return; }
    await Promise.all([grab(), goFull()]);
  };
  /** The browser let go of the mouse or left full screen, usually because of Esc. */
  const letGo = () => { if (touch || menu || !inMatch()) return; dropped = performance.now(); openMenu(); };
  const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'], rank = (rows = game.ranking()) => PLACES[rows.findIndex((p) => p.me)];
  const board = (final, rows = game.ranking()) => {
    const b = $('board'); b.classList.toggle('peek', !final); put($('board-title'), !final ? 'Scores' : rows[0].me ? 'You won!' : `${rows[0].name} wins`); placed = !final ? '' : rows[0].me ? 'Nicely done.' : `You came ${rank(rows)}.`; if (final) drawStatus(); else put($('board-sub'), '');
    $('rows').innerHTML = rows.map((p) => `<tr class="${p.me ? 'me' : ''}"><td style="--c:${colorOf(p)}"><i></i>${esc(p.name)}</td><td>${p.score}</td><td>${p.outs}</td></tr>`).join(''); show(b, true); if (final) $('again').focus();
  };
  listen($('intro'), 'submit', (e) => { e.preventDefault(); begin(); }); listen($('again'), 'click', begin); for (const id of ['quit', 'done']) listen($(id), 'click', quit);
  listen($('again-setup'), 'click', () => lobby());
  listen($('resume'), 'click', async () => { $('resume').disabled = true; await enter(); $('resume').disabled = false; if (!inMatch()) document.exitPointerLock?.(); else if (touch || document.hasFocus()) resume(); });
  const actions = { mic, sound() { wake(); if (inMatch() && !menu) openMenu(); openSounds(); }, async full() { if (document.fullscreenElement) document.exitFullscreen(); else await goFull(); }, menu: openMenu };
  // Sounds: one switch for everything and a slider for each kind.
  const soundIcon = () => { host.querySelector('[data-act=sound]').setAttribute('aria-pressed', sound.on); $('sound-on').checked = sound.on; };
  $('sliders').innerHTML = KINDS.map(([k, name]) => `<div class="ar-field"><label for="a-vol-${k}">${name}</label><input id="a-vol-${k}" data-kind="${k}" type="range" min="0" max="1" step="0.02" value="${sound.level(k)}"></div>`).join('');
  const sample = { guns: () => play.shot('pistol'), steps: () => play.step(1), shouts: () => play.hurt(), calls: () => play.call('Double kill'), around: () => play.street(true), all: () => play.shot('pistol'), people: () => { if (!sound.voices) { sound.setVoices(true); $('voices').checked = true; } void loadVoices(['v-dadi-near2']).then(() => { trying?.stop(); trying = play.voice('v-dadi-near2', 0.9); }); } }; let trying = null; listen($('sliders'), 'input', (e) => { wake(); if (!sound.on) { sound.set(true); soundIcon(); } sound.setLevel(e.target.dataset.kind, +e.target.value); }); listen($('sliders'), 'change', (e) => sample[e.target.dataset.kind]());
  listen($('sound-on'), 'change', () => { wake(); sound.set($('sound-on').checked); soundIcon(); }); const openSounds = () => { show($('menu'), false); show($('sounds'), true); $('sound-on').focus(); };
  const closeSounds = () => { show($('sounds'), false); if (!inMatch()) play.street(false); if (menu) { show($('menu'), true); $('resume').focus(); } }; listen($('sounds-done'), 'click', closeSounds); listen($('open-sounds'), 'click', openSounds);
  $('voices').checked = sound.voices; listen($('voices'), 'change', () => sound.setVoices($('voices').checked));
  if (quiet) sound.set(false); soundIcon();
  listen(host.querySelector('.tools'), 'click', (e) => { const b = e.target.closest('button'); if (b) { actions[b.dataset.act](b); if (b.dataset.act !== 'menu') b.blur(); } });
  listen(document, 'pointerlockchange', () => { if (!document.pointerLockElement && !free) letGo(); if (document.pointerLockElement) free = false; });
  listen(document, 'fullscreenchange', () => { if (!document.fullscreenElement) letGo(); });
  listen(window, 'blur', openMenu); listen(document, 'visibilitychange', () => { if (document.hidden) openMenu(); });
  // Where the keys can't be held, Ctrl+W (crouch and walk) would close the tab, so ask first during a match.
  listen(window, 'beforeunload', (e) => { if (inMatch() || ending()) e.preventDefault(); });
  listen($('view'), 'webglcontextlost', (e) => { e.preventDefault(); quit(); });

  /* ---------- Keyboard and mouse ---------- */
  const keys = {}; let mouseFire = false, mouseAim = false, lookSpeed = 1;
  lookSpeed = +saved.get('sq-arena-look') || 1; $('speed').value = lookSpeed; listen($('speed'), 'input', () => { lookSpeed = +$('speed').value; saved.set('sq-arena-look', lookSpeed); });
  const playing = () => mode === 'match' && !menu, alive = () => playing() && me?.alive;
  const ending = () => mode === 'over' && ($('board').hidden || $('board').classList.contains('peek')); // "Time!", with keys still held down
  listen(window, 'keydown', (e) => {
    if (e.key === 'Escape') { if (playing()) { openMenu(); if (document.fullscreenElement) document.exitFullscreen(); } return; }
    if (playing() || ending()) e.preventDefault(); // Ctrl+S, Ctrl+F, F5 and so on do nothing in a round
    if (!playing() || e.repeat || e.metaKey) return; keys[e.code] = true;
    if (e.code === 'Tab') board(false); if (e.code === 'KeyR') online.reload(); if (e.code === 'KeyE') take(); if (e.code === 'KeyB' && alone()) setBots(botsOn + 1); if (e.code === 'KeyF') other(); if (e.code === 'Digit1' && me) online.hold(carried(me)); if (e.code === 'Digit2') online.hold('knife');
  });
  listen(window, 'keyup', (e) => { if (playing()) e.preventDefault(); keys[e.code] = false; if (e.code === 'Tab' && $('board').classList.contains('peek')) show($('board'), false); });
  const view = $('view'), turnBy = (dx, dy, k) => { if (!alive()) return; k *= lookSpeed * camera.fov / baseFov; aim.yaw -= dx * k; aim.pitch = clamp(aim.pitch - dy * k, -1.5, 1.5); if (dy > 0) push.back = Math.max(0, push.back - dy * k); };
  listen(document, 'mousemove', (e) => { if (!touch && playing() && (document.pointerLockElement || free) && Math.abs(e.movementX) < 400) turnBy(e.movementX, e.movementY, 0.0022); });
  listen(view, 'mousedown', (e) => { if (touch || !playing()) return; if (!document.pointerLockElement) grab(); if (e.button === 0) mouseFire = true; if (e.button === 2) mouseAim = true; });
  listen(window, 'mouseup', (e) => { if (e.button === 0) mouseFire = false; if (e.button === 2) mouseAim = false; }); listen(host, 'contextmenu', (e) => e.preventDefault());
  /** The knife, or back to the gun. */
  const other = () => { if (alive()) online.hold(me.gun === 'knife' ? carried(me) : 'knife'); };
  let wheelAt = 0; listen(window, 'wheel', (e) => { if (!playing()) return; e.preventDefault(); if (!me.alive) return; /* Ctrl and the wheel would zoom the page */ if (me.gun === 'sniper' && me.aim > 0.5) { zoom = clamp(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 2.5, 9); return; } if (performance.now() - wheelAt > 90 && Math.abs(e.deltaY) > 3) { wheelAt = performance.now(); other(); } }, { passive: false });
  const take = () => { const i = alive() && game.near(me); if (!i) { if (!alive()) return; const set = sound.voices ? tv.facing(camera, online.tvOff) : null; if (set !== null) return tv.toggle(set); if (game.doorBy(me)) return online.door(); const who = voices.facing(me, aim.yaw), ride = who ? null : rides.facing(me, aim.yaw); if (who) voices.talk(who, camera); else if (ride && sound.voices) rides.toggle(ride); return; } const no = game.useless(me, i); if (no) say(no); else online.take(); };

  /* ---------- Thumbs ---------- */
  const T = { x: 0, y: 0, joy: null, look: null, fire: false, aim: false, duck: false, jump: false };
  const touchReset = () => { Object.assign(T, { x: 0, y: 0, joy: null, look: null, fire: false, aim: false, duck: false, jump: false }); mouseFire = mouseAim = false; $('joy').firstElementChild.style.transform = ''; $('joy').classList.remove('run'); $('t-aim').setAttribute('aria-pressed', false); $('t-duck').setAttribute('aria-pressed', false); };
  listen(window, 'pointerdown', (e) => { if (e.pointerType === 'touch' && !touch) { setTouch(true); show($('touch'), inMatch()); } }, { capture: true });
  const stage = $('stage'); stage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' || !playing()) return; stage.setPointerCapture(e.pointerId); const o = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (e.clientX < innerWidth * 0.42 && !T.joy) T.joy = o; else if (!T.look) T.look = o; });
  stage.addEventListener('pointermove', (e) => {
    if (T.joy?.id === e.pointerId) { const x = e.clientX - T.joy.x, y = e.clientY - T.joy.y, d = Math.hypot(x, y), k = Math.min(1, d / 46); T.x = d ? x / d * k : 0; T.y = d ? -y / d * k : 0; const r = Math.min(d, 40) / (d || 1); $('joy').firstElementChild.style.transform = `translate(${x * r}px,${y * r}px)`; T.run = d > 62; $('joy').classList.toggle('run', T.run); }
    if (T.look?.id === e.pointerId) { turnBy(e.clientX - T.look.x, e.clientY - T.look.y, 0.0062); T.look.x = e.clientX; T.look.y = e.clientY; }
  });
  const up = (e) => { if (T.joy?.id === e.pointerId) { T.joy = null; T.x = T.y = 0; T.run = false; $('joy').firstElementChild.style.transform = ''; $('joy').classList.remove('run'); } if (T.look?.id === e.pointerId) T.look = null; }; stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  const fireBtn = $('t-fire'); let slide = null; fireBtn.addEventListener('pointerdown', (e) => { fireBtn.setPointerCapture(e.pointerId); T.fire = true; slide = { x: e.clientX, y: e.clientY }; }); fireBtn.addEventListener('pointermove', (e) => { if (slide) { turnBy(e.clientX - slide.x, e.clientY - slide.y, 0.0062); slide = { x: e.clientX, y: e.clientY }; } }); for (const n of ['pointerup', 'pointercancel']) fireBtn.addEventListener(n, () => { T.fire = false; slide = null; });
  const flip = (id, k) => $(id).addEventListener('pointerdown', () => { T[k] = !T[k]; $(id).setAttribute('aria-pressed', T[k]); }); flip('t-aim', 'aim'); flip('t-duck', 'duck');
  $('t-jump').addEventListener('pointerdown', () => { T.jump = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('t-jump').addEventListener(n, () => { T.jump = false; });
  $('t-load').addEventListener('pointerdown', () => online.reload()); $('take').addEventListener('pointerdown', (e) => { e.preventDefault(); take(); });
  $('slots').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) online.hold(b.dataset.gun); });

  /** The buttons held right now, for one step. */
  function read() {
    const i = {}, on = alive(), k = (a, b) => (keys[a] || keys[b] ? 1 : 0);
    i.mx = on ? clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + T.x, -1, 1) : 0; i.mz = on ? clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + T.y, -1, 1) : 0;
    i.run = on && !!(keys.ShiftLeft || keys.ShiftRight || T.run); i.jump = on && !!(keys.Space || T.jump); i.crouch = on && !!(keys.KeyC || keys.ControlLeft || keys.ControlRight || T.duck); i.fire = on && (mouseFire || T.fire); i.aim = on && (mouseAim || T.aim); i.hold = touch;
    // A little help for thumbs: ease towards someone who is nearly in the middle of the screen.
    if (touch && on && (T.fire || T.aim)) { const eye = { x: me.x, y: me.y + eyes(me), z: me.z }; let best = null, off = 0.16; for (const q of game.players) { if (q.me || !q.alive) continue; const x = q.x - me.x, z = q.z - me.z, y = q.y + tall(q) * 0.65, dy = Math.atan2(-x, -z) - aim.yaw, a = Math.atan2(Math.sin(dy), Math.cos(dy)), b = Math.atan2(y - eye.y, Math.hypot(x, z)) - aim.pitch, o = Math.hypot(a, b); if (o < off && canSee(eye, { x: q.x, y, z: q.z })) { off = o; best = [a, b]; } } if (best) { const s = 1 - Math.exp(-7 / 60); aim.yaw += best[0] * s; aim.pitch += best[1] * s; } }
    return i;
  }

  /* ---------- Drawing ---------- */
  let baseFov = 72, last = performance.now(), clock = 0, slow = 0, frames = 0, w = 0, h = 0, turnBeat = 0;
  const size = () => { w = innerWidth; h = innerHeight; renderer.setSize(w, h, false); camera.aspect = handCam.aspect = w / h; baseFov = clamp(2 * Math.atan(Math.tan(0.49) / camera.aspect) * 180 / Math.PI, 70, 88); }; size(); listen(window, 'resize', size);
  const target = new THREE.Vector3(), PODIUM = [[0, 0.93], [-1.3, 0.48], [1.3, 0.3]];
  // Winners stand on stacked army crates.
  const stand = new THREE.Group(); for (const [x, n] of [[0, 2], [-1.3, 1]]) for (let i = 0; i < n; i++) { const m = kitMesh('crate3'); m.position.set(x, i * 0.46, 0); m.rotation.y = i * 0.05; stand.add(m); } { const m = kitMesh('crate4'); m.position.set(1.3, 0, 0); m.scale.set(1.3, 1, 1.1); stand.add(m); } stand.visible = false; scene.add(stand);
  function drawIntro(dt) {
    const wide = w > 760 && h > 420 && (w > h || w > 1000) ? 1 : 0, sway = calm ? 0 : Math.sin(clock * 0.3) * 0.25; const o = place.stage; shown.root.visible = true; shown.root.position.set(o.x, o.y, o.z); shown.root.rotation.y = -0.1 + sway * 0.3; shown.update(dt, {});
    camera.fov = wide ? 40 : 48; camera.position.set(o.x - 0.55 + sway, o.y + 1.45, o.z + 3.9); target.set(o.x + (wide ? 0.75 : h <= 420 ? 1 : 0.05), o.y + (wide || h <= 420 ? 1.12 : 0.35), o.z); camera.lookAt(target);
  }
  const placeOf = (p) => winners.findIndex((r) => r.id === p.id);
  /** The end: the top three on the crates, in the street they fought in. */
  const crown = (rows) => { winners = rows; overAt = clock; const o = place.stage; stand.position.set(o.x, o.y, o.z); stand.visible = true; for (const [p, a] of people) { const n = placeOf(p), up = n >= 0 && n < 3; a.stand(); a.root.visible = up; if (a.tag) a.tag.visible = up; if (!up) continue; a.setGun(null); a.root.position.set(o.x + PODIUM[n][0], o.y + PODIUM[n][1], o.z); a.root.rotation.y = 0.12; } for (const { g } of finds.values()) g.visible = false; };
  function drawPodium(dt) {
    const o = place.stage, wide = w > 900 && w > h, sway = calm ? 0 : Math.sin(clock * 0.4) * 0.25; for (const [p, a] of people) if (a.root.visible) a.update(dt, { cheer: ['cheer', 'clap', 'clap'][placeOf(p)] });
    camera.fov = wide ? 40 : w > h ? 44 : 60; camera.position.set(o.x + 0.8 + sway, o.y + 1.9, o.z + 5.4); target.set(o.x + (wide ? 1.35 : w > h ? 1.9 : 0), o.y + (wide || w > h ? 1.25 : -0.3), o.z); camera.lookAt(target); $('scope').style.visibility = 'hidden'; $('ouch').style.opacity = 0;
  }
  function drawEye(dt) {
    const g = GUNS[me.gun], H = HOLD[me.gun], a = me.aim * me.aim * (3 - 2 * me.aim), v = Math.hypot(me.vx, me.vz), at = online.spot(); eyeY += (at.y + eyes(me) - eyeY) * (me.ground ? 1 - Math.exp(-dt * 16) : 1); eyeY = clamp(eyeY, at.y + 0.5, at.y + eyes(me) + 0.4);
    kick *= Math.exp(-dt * 9); shake *= Math.exp(-dt * 5);
    { const k = 1 - Math.exp(-dt * 26), up = push.up * k, side = push.side * k; push.up -= up; push.side -= side; aim.pitch = clamp(aim.pitch + up, -1.5, 1.5); aim.yaw += side; push.back += up * 0.75; if (push.up < 0.002) { const b = push.back * (1 - Math.exp(-dt * 6)); aim.pitch -= b; push.back -= b; } } // the shot pushes the aim up, and most of it settles back
    dip *= Math.exp(-dt * 9); if (me.ground) bob += v * dt * 1.42; const sw = calm ? 0 : Math.min(1, v / 5) * (1 - a * 0.85);
    if (me.ground && v > 1.5 && bob - stepAt > Math.PI) { stepAt = bob; play.step(me.crouch > 0.5 ? 0.4 : 1, 0, me.running); }
    const jolt = () => (Math.random() - 0.5) * shake * 0.12; camera.position.set(at.x + jolt(), eyeY - dip * 0.6 + Math.abs(Math.sin(bob)) * 0.02 * sw + jolt(), at.z + jolt()); camera.rotation.set(aim.pitch, aim.yaw, (Math.random() - 0.5) * shake * 0.05); // nothing here may turn the view away from the aim
    const z = mix(1, me.gun === 'sniper' ? zoom : g.zoom, a), wide = baseFov * (me.running && !calm ? 1.06 : 1); const want = 2 * Math.atan(Math.tan(wide * Math.PI / 360) / z) * 180 / Math.PI; camera.fov += (want - camera.fov) * (1 - Math.exp(-dt * 18));
    // Gun and hands: swing with steps, kick back when fired, tip up to reload.
    const scoped = me.gun === 'sniper' && me.aim > 0.8, narrow = clamp(camera.aspect / 1.5, 0.55, 1); drawn = Math.min(1, drawn + dt * 3.6); const load = me.reload ? clamp(1 - me.reload / g.reload, 0, 1) : me.gun === 'rocket' && me.guns.rocket.wait ? clamp(1.8 - me.guns.rocket.wait / g.wait * 1.8, 0, 1) % 1 : 0, re = Math.sin(Math.PI * load) ** 0.6 || 0, low = (1 - drawn) ** 2, run = (runK += ((me.running && !me.reload ? 1 : 0) - runK) * (1 - Math.exp(-dt * 9)));
    for (const k of ORDER) held[k].visible = k === me.gun; grip.visible = arms.root.visible = !scoped; if (cycle < 1) cycle = Math.min(1, cycle + dt / CYCLE[me.gun]);
    const slow1 = me.gun === 'shotgun' || me.gun === 'sniper', open = slow1 ? Math.sin(Math.PI * clamp((cycle - 0.3) / 0.6, 0, 1)) : cycle < 1 ? Math.sin(Math.PI * cycle) : 0; work(held[me.gun], me.gun, Math.max(open, me.reload && me.gun === 'sniper' ? re : 0), me.gun !== 'rocket' || me.guns.rocket.mag > 0 || load > 0.6);
    const [fx0, fy, fz] = H.fp, [sx, sy, sz] = H.sight; grip.position.set(mix(fx0 * narrow, sx, a) + Math.cos(bob) * 0.008 * sw - run * 0.03, mix(fy, sy, a) - Math.abs(Math.sin(bob)) * 0.01 * sw - low * 0.32 - re * 0.03 - run * 0.03, mix(fz, sz, a) + kick * 1.3); grip.rotation.set(kick * 1.6 - low * 0.9 + re * 0.22 - run * 0.32 + (slow1 ? open * 0.05 : 0), mix(0.035, 0, a) + re * 0.28 + run * 0.62, re * 0.42 - run * 0.1, 'YXZ');
    if (me.gun === 'knife' && cycle < 1) { const j = Math.sin(Math.PI * Math.min(1, cycle * 1.25)), w = cycle < 0.8 ? cycle / 0.8 : 1; grip.position.x -= j * 0.13; grip.position.y += j * 0.05; grip.position.z -= j * 0.26; grip.rotation.y += mix(-0.5, 0.85, w) * j; grip.rotation.x -= 0.2 * j; }
    if (!scoped) { grip.updateMatrixWorld(true); for (const [o, q] of arms.relaxed) o.quaternion.copy(q); arms.root.position.y = -1.6 - low * 0.06; arms.grip(held[me.gun], me.gun, load); if (slow1 && open > 0) { const gm = held[me.gun]; if (me.gun === 'shotgun') { const was = HOLD.shotgun.l.at[2]; HOLD.shotgun.l.at[2] = was + 0.085 * open; arms.grip(gm, me.gun, load); HOLD.shotgun.l.at[2] = was; } } }
    // Hands go dark in the shade, like everything else.
    const shade = castMap(me.x, eyeY, me.z, SUN.x, SUN.y, SUN.z, 40) < 39.9 ? 0 : 1; sunlit += (shade - sunlit) * (1 - Math.exp(-dt * 9)); handSun.intensity = 3 * sunlit; hand.environmentIntensity = 0.85 * daylight(me.x, eyeY, me.z); handSun.position.copy(SUN).applyAxisAngle(up3, -camera.rotation.y);
    const px = Math.tan(game.spread(me)) / Math.tan(camera.fov * Math.PI / 360) * h / 2; $('cross').style.setProperty('--g', `${clamp(px, 3, 120).toFixed(1)}px`); $('cross').classList.toggle('scoped', scoped); $('cross').classList.toggle('dot', me.gun === 'knife');
    // How high to aim: put the mark for the distance on what you want the rocket to hit.
    show($('lob'), me.gun === 'rocket'); if (me.gun === 'rocket') for (const o of $('lob').children) o.style.transform = `translateY(${(Math.tan(lob(+o.dataset.m, -1.4) + 1.4 / o.dataset.m) / Math.tan(camera.fov * Math.PI / 360) * h / 2).toFixed(1)}px)`; $('scope').style.visibility = scoped ? 'visible' : 'hidden'; if (scoped) $('scope').dataset.zoom = `${zoom.toFixed(1)}×`;
    const f = facing(aim), far = castMap(me.x, eyeY, me.z, f.x, f.y, f.z, 60); $('cross').classList.toggle('on', game.players.some((q) => !q.me && q.alive && (() => { const x = q.x - me.x, y = q.y + tall(q) * 0.6 - eyeY, z2 = q.z - me.z, d = x * f.x + y * f.y + z2 * f.z; return d > 0 && d < far + 0.5 && Math.hypot(x - f.x * d, z2 - f.z * d) < 0.4 && Math.abs(y - f.y * d) < tall(q) * 0.6; })()));
  }
  let runK = 0; const up3 = new THREE.Vector3(0, 1, 0);
  function drawOut(dt) {
    const c = deathCam ?? { x: me.x, y: me.y, z: me.z, a: 0 }; const by = me.by && me.by !== me && me.by.alive ? me.by : null; const a = by ? Math.atan2(c.x - by.x, c.z - by.z) : c.a + clock * 0.2, dx = Math.sin(a), dz = Math.cos(a), t = Math.max(0.3, castMap(c.x, c.y + 1.2, c.z, dx * 0.86, 0.5, dz * 0.86, 3.6) - 0.35); const k = calm ? 1 : 1 - Math.exp(-dt * 5);
    camera.position.lerp(target.set(c.x + dx * 0.86 * t, c.y + 1.2 + 0.5 * t, c.z + dz * 0.86 * t), k); camera.fov += (baseFov - camera.fov) * 0.2; const lx = (by ? by.x : c.x) - camera.position.x, ly = (by ? by.y + 0.6 : c.y + 0.3) - camera.position.y, lz = (by ? by.z : c.z) - camera.position.z, yaw = Math.atan2(-lx, -lz), d = Math.atan2(Math.sin(yaw - camera.rotation.y), Math.cos(yaw - camera.rotation.y)); camera.rotation.set(mix(camera.rotation.x, Math.atan2(ly, Math.hypot(lx, lz)) - 0.12, k), camera.rotation.y + d * k, 0); $('scope').style.visibility = 'hidden';
  }
  const rockets = Array.from({ length: 8 }, () => { const g = new THREE.Group(); for (const m of gunModel('rocket').moving.rocket ?? []) { const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()); m.position.sub(c); g.add(m); } g.visible = false; scene.add(g); return g; });
  function drawPeople(dt) {
    for (const [p, a] of people) {
      if (p.alive && p.burn > 0 && !p.me && !a.fire) a.fire = fx.burn(p.x, p.y + 0.9, p.z, { size: 0.42, time: 1, smoke: 0.4, on: (o) => { if (!p.alive || !(p.burn > 0) || !people.has(p)) { a.fire = null; return false; } o.left = 1; o.x = p.x; o.y = p.y + 0.8; o.z = p.z; } });
      a.root.visible = !p.me || !p.alive; if (!a.root.visible) continue; if (a.tag) a.tag.visible = p.alive && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 34;
      if (!p.alive) { const y = groundAt(p.x, p.z, a.root.position.y + 0.3); if (a.down < dt) { a.root.position.set(p.x, p.y, p.z); a.root.rotation.y = p.yaw + Math.PI; } a.root.position.y = Math.max(y, a.root.position.y - dt * 4); a.update(dt); if (p.wait < 0.35 && !calm) a.root.position.y -= dt * 0.5; continue; }
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw), v = Math.hypot(p.vx, p.vz); a.root.position.set(p.x, p.y, p.z); a.root.rotation.y = p.yaw + Math.PI; a.setGun(p.gun); a.update(dt, { speed: v, side: c * p.vx - s * p.vz, ahead: -s * p.vx - c * p.vz, pitch: p.pitch, crouch: p.crouch, air: p.air > 0.12, run: p.running, aim: p.aim, load: p.load ?? 0 });
      if (p.ground && (a.walked += v * dt) > (p.running ? 2.5 : 2.1)) { a.walked = 0; const [vol, pan] = where(p); play.step(vol * vol * 0.95 * (p.crouch > 0.5 ? 0.3 : 1), pan, p.running); }
    }
    rockets.forEach((g, i) => { const r = game.rockets[i]; g.visible = !!r; if (r) { g.position.set(r.x, r.y, r.z); const v = Math.hypot(r.vx, r.vy, r.vz), dx = r.vx / v, dy = r.vy / v, dz = r.vz / v; g.lookAt(r.x - dx, r.y - dy, r.z - dz); if (dt) fx.trail(r, r.x - dx * 0.45, r.y - dy * 0.45, r.z - dz * 0.45, dx, dy, dz); } });
    for (const [i, p] of finds) p.ring.material.opacity = calm ? 0.55 : 0.45 + Math.sin(clock * 2.6 + i.x) * 0.2;
    for (const [p, until] of spraying) { if (clock > until || !p.alive || !people.has(p)) { spraying.delete(p); continue; } const f = facing(p.me ? { yaw: aim.yaw, pitch: aim.pitch } : p); let m; if (p.me) { const c = Math.cos(aim.yaw), sn = Math.sin(aim.yaw), k = 0.17 * (1 - 0.6 * p.aim); m = { x: camera.position.x + c * k + f.x * 0.95, y: camera.position.y - 0.13 + f.y * 0.95, z: camera.position.z - sn * k + f.z * 0.95 }; } else { const q = muzzleOf(people.get(p), 'flame'); m = q ? { x: q.x, y: q.y, z: q.z } : { x: p.x, y: p.y + 1.4, z: p.z }; } fx.spray(m.x, m.y, m.z, f, { x: p.vx, y: 0, z: p.vz }, dt); }
    if (range) range.visible = game.state === 'wait' && Boolean(targets.length);
  }
  let shownGun = '', warned = false;
  function drawHud(dt) {
    const g = GUNS[me.gun], a = me.guns[me.gun], hp = Math.ceil(me.hp), playOn = game.state === 'play', left = mode === 'over' ? 0 : game.state === 'count' ? online.minutes * 60 : Math.max(0, Math.ceil(online.end - online.now));
    if (game.state === 'count') { const n = clamp(Math.ceil(online.end - online.now), 1, 3); if (n !== counted) { counted = n; $('big').className = 'is-num'; put($('big'), String(n)); play.count(false); } }
    if (playOn && left <= 10 && left > 0 && left !== ticked) { ticked = left; play.tick(left <= 3); } $('clock').classList.toggle('is-last', playOn && left <= 10); if (!playOn) ticked = 0;
    $('hp').firstElementChild.style.transform = `scaleX(${me.hp / 100})`; put($('hp-n'), String(hp)); $('hp').setAttribute('aria-valuenow', hp); $('hp').parentNode.classList.toggle('is-low', hp <= 35); $('st').firstElementChild.style.transform = `scaleX(${me.stam / 100})`; $('st').setAttribute('aria-valuenow', Math.round(me.stam)); $('st').parentNode.classList.toggle('is-tired', me.tired);
    put($('clock'), alone() ? 'Waiting' : mmss(left)); $('clock').classList.toggle('is-late', playOn && left <= 30); put($('place'), alone() ? 'for someone to join' : game.state === 'wait' ? 'until it starts' : `${rank()} · ${me.score} kill${me.score === 1 ? '' : 's'}`); if (warned !== (playOn && left <= 60)) { warned = playOn && left <= 60; if (warned && left > 50) { say('One minute left'); play.count(true); } }
    const waiting = me.gun === 'rocket' ? a.wait / g.wait : me.reload ? me.reload / g.reload : 0; put($('gun-name'), me.gun === 'rocket' && a.wait > 0 ? 'Next rocket' : me.reload ? 'Reloading' : g.name); put($('mag'), g.melee ? '' : String(a.mag)); put($('spare'), g.melee ? 'Always with you' : a.spare === Infinity ? '/ ∞' : `/ ${a.spare}`); $('ammo').classList.toggle('is-dry', !g.melee && a.mag <= g.mag * 0.2);
    show($('boots'), Boolean(me.boots)); $('boots').classList.toggle('is-used', Boolean(me.twice)); show($('ring'), waiting > 0 && me.alive); if (waiting > 0) { $('ring').style.setProperty('--k', (1 - waiting).toFixed(3)); put($('ring').firstElementChild, me.gun === 'rocket' ? String(Math.ceil(a.wait)) : ''); }
    const k1 = carried(me), have = me.gun + k1; if (have !== shownGun) { shownGun = have; [k1, 'knife'].forEach((k, i) => { const b = $('slots').children[i]; b.dataset.gun = k; b.setAttribute('aria-label', GUNS[k].name); b.setAttribute('aria-pressed', k === me.gun); if (b.lastElementChild.src !== shots[k]) b.lastElementChild.src = shots[k]; }); show($('slots').children[0], k1 !== 'knife'); }
    const i = me.alive && (playOn || game.state === 'wait') ? game.near(me) : null, set = i || !me.alive || !sound.voices ? null : tv.facing(camera, online.tvOff), d = i || set !== null || !me.alive ? null : game.doorBy(me), who = i || d || set !== null || !me.alive ? null : voices.facing(me, aim.yaw), ride = i || d || who || set !== null || !me.alive || !sound.voices ? null : rides.facing(me, aim.yaw); show($('take'), Boolean(i || d || who || ride || set !== null)); if (i || d || who || ride || set !== null) { const no = i && game.useless(me, i), text = no || (set !== null ? (tv.hushed(set) ? 'TV sound on' : 'TV sound off') : null) || (who ? `Talk to ${who.f.name}` : ride ? (rides.plays(ride) ? 'Stop the song' : 'Play the song') : null) || (d ? (d.open ? 'Shut the door' : 'Open the door') : null) || (i.kind === 'gun' ? (me.guns[i.gun] ? `${GUNS[i.gun].name} ammo` : k1 === 'knife' ? GUNS[i.gun].name : `${GUNS[i.gun].name}, leaving your ${GUNS[k1].name.toLowerCase()}`) : i.kind === 'health' ? 'Health' : i.kind === 'boots' ? 'Jump boots' : 'Ammo'); if ($('take').dataset.t !== text) { $('take').dataset.t = text; $('take').className = no ? 'no' : ''; $('take').innerHTML = no ? text : `<kbd>${touch ? (i ? 'Take' : 'Tap') : 'E'}</kbd>${text}`; } }
    if ((sayT -= dt) <= 0) put($('msg'), !alone() ? '' : touch ? 'Practise on the boards, or add bots from the menu' : 'Practise on the boards, or press B to add a bot');
    if ((callT -= dt) <= 0) { const c = calls.shift(); if (c) { callT = 1.8; $('call').innerHTML = `${c.text}${c.small ? `<small>${c.small}</small>` : ''}`; $('call').style.animation = 'none'; void $('call').offsetWidth; $('call').style.animation = ''; play.call(c.text, c.big); } else if ($('call').textContent) put($('call'), ''); } mark = Math.max(0, mark - dt * 5); $('mark').style.opacity = mark; ouch = Math.max(0, ouch - dt * 1.4); $('ouch').style.opacity = me.alive ? Math.max(ouch, me.hp < 35 ? 0.28 : 0, me.burn > 0 ? 0.4 : 0) * (calm ? 0.6 : 1) : 0; show($('cross'), me.alive);
    for (const q of [...hits]) { q.life -= dt * 1.1; if (q.life <= 0 || !me.alive) { q.i.remove(); hits.splice(hits.indexOf(q), 1); continue; } const ang = Math.atan2(q.by.x - me.x, -(q.by.z - me.z)) + aim.yaw; q.i.style.transform = `rotate(${ang}rad) translateY(-${Math.min(150, h * 0.24)}px)`; q.i.style.opacity = q.life; }
    if (!$('board').hidden && $('board').classList.contains('peek')) { const s = game.ranking().map((p) => p.score + '-' + p.outs).join(); if ($('board').dataset.s !== s) { $('board').dataset.s = s; board(false); } }
  }
  function frame(now) {
    handle = requestAnimationFrame(frame); const real = (now - last) / 1000; last = now; const dt = clamp(real, 0, 0.1); clock += dt; renderer.info.reset();
    // Drop the resolution a little if this computer is struggling.
    if (dt && !document.hidden) { slow += real > 0.024 ? 1 : 0; if (++frames >= 90) { if (slow > 45 && ratio > 0.7) { ratio = Math.max(0.65, ratio * 0.8); renderer.setPixelRatio(ratio); size(); if (ratio < 1) { sun.shadow.autoUpdate = false; sun.shadow.mapSize.setScalar(2048); sun.shadow.map?.dispose(); sun.shadow.map = null; } } slow = frames = 0; } }
    online.frame(clamp(real, 0, 0.25));
    if (!me) drawIntro(dt); else if (winners) drawPodium(dt); else { if (me.alive) drawEye(dt || 1e-4); else drawOut(dt); drawPeople(dt); drawHud(dt); }
    if (!sun.shadow.autoUpdate) sun.shadow.needsUpdate = (turnBeat = 1 - turnBeat) > 0; // slower computers redraw shadows every other frame
    shadeAt(place.open ? camera.position : null); world.extra?.update?.(dt, clock, camera); voices.update(dt, mode === 'match' && me?.alive ? me : null, camera); fx.update(dt, camera.position); play.roar(mode === 'match' ? fx.near : 0); handFx.update(dt); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); { const near = inMatch() || mode === 'over'; tv.update(dt, camera, w, h, near, voices.talking, online.tvOff); rides.update(dt, camera, w, h, near, voices.talking); } renderer.clear(); renderer.render(scene, camera);
    if (me?.alive && !winners) { handCam.updateProjectionMatrix(); renderer.clearDepth(); renderer.render(hand, handCam); }
  }
  /** Draws everything once behind the loading bar: graphics cards only get an effect ready when it is first drawn, which would otherwise freeze the first shot. */
  async function rehearse() {
    const o = place.stage, extra = new THREE.Group(), up = { x: 0, y: 1, z: 0 }, at = [o.x, 1, o.z]; scene.add(extra); drawIntro(0.01); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    for (const l of LOOKS) { const a = (faces[l.id] ??= new Person(l.id)); a.setGun('smg'); a.root.position.set(o.x, 0, o.z); extra.add(a.root); a.update(0.01, {}); } for (const k of ORDER) { const g = gunModel(k); g.traverse((m) => { m.castShadow = m.receiveShadow = !!m.isMesh; }); g.position.set(...at); extra.add(g); } for (const n of ['medic', 'ammo']) { const g = kitMesh(n); g.position.set(...at); extra.add(g); }
    const t = tag('Office'); t.position.set(...at); extra.add(t); addItem({ kind: 'ammo', x: o.x, y: 0, z: o.z }); stand.position.set(o.x, 0, o.z); stand.visible = rockets[0].visible = true; rockets[0].position.set(...at);
    fx.boom(...at, 3, { y: 0 }); fx.spray(...at, up, { x: 0, y: 0, z: 0 }, 0.1); fx.muzzle(...at, up); fx.impact(...at, up); fx.brass(...at, 0, 0, 0); fx.tracer(o.x - 4, 1, o.z, o.x + 4, 1, o.z); fx.update(0.02); grip.position.set(0, -0.1, -0.5); handFx.muzzle(0, 0, -0.5, up); handFx.brass(0, 0, -0.5, 0, 0, 0); handFx.impact(0, 0, -0.5, up); handFx.update(0.02); fx.update(0.02, camera.position);
    const skip = []; for (const q of [scene, hand]) q.traverse((m) => { if (m.frustumCulled) { m.frustumCulled = false; skip.push(m); } }); // the parts behind you too
    for (let i = 0; i < 3; i++) { renderer.clear(); renderer.render(scene, camera); renderer.clearDepth(); renderer.render(hand, handCam); await new Promise((r) => requestAnimationFrame(r)); }
    renderer.getContext().finish(); for (const m of skip) m.frustumCulled = true; for (const e of [fx, handFx]) e.wipe(); for (const k of ORDER) held[k].visible = false; stand.visible = rockets[0].visible = false; for (const i of [...finds.keys()]) dropItem(i); for (const a of Object.values(faces)) a.root.removeFromParent(); scene.remove(extra); t.material.map.dispose(); t.material.dispose(); showLook();
  }
  const range = tag('Practice'); range.material.depthTest = false; scene.add(range); const placeRange = () => { const t = targets[1] ?? targets[0]; if (t) range.position.set(t.x, t.y + 0.75, t.z); }; placeRange(); onMap = () => { const id = status.ids.some((i) => i !== myId()) ? status.map : map; if (mode === 'lobby' && isMap(id) && (id !== world.id || id !== wanted)) void openMap(id).then(placeRange); };
  screenBoard.draw([]); tell(0.95, 'Nearly there…'); warm(renderer); wear(look); worn = look; for (const k of ORDER) held[k].visible = true; await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(hand, handCam)]); await rehearse(); if (signal.aborted) return;
  /** What the service says, in order. A match somewhere else waits until that arena is open. */
  let held2 = null; const message = (m) => { if (held2) { held2.push(m); return; } if (m.t === 'arena' && m.map !== world.id) { held2 = [m]; void openMap(m.map).then(() => { placeRange(); const q = held2; held2 = null; if (q[0].map === world.id) q.forEach(message); else lobby('That arena couldn’t open. Try again in a moment.'); }); return; } online.message(m); };
  const rest = () => { cancelAnimationFrame(handle); handle = 0; }, go = () => { if (!handle) { size(); last = performance.now(); handle = requestAnimationFrame(frame); } };
  api = { rest, go, lobby, hold, online, tv, rides, voices, lost() { if (mode !== 'match' && mode !== 'joining') return; mode = 'lost'; online.on = false; put($('link'), 'Connection lost. Trying again…'); show($('link'), true); }, back() { if (mode === 'lost' || mode === 'waiting') join(botsOn); }, message };
  loaded = true; $('play').disabled = false; note(''); body.classList.add('is-loaded'); if (mode !== 'closed') { go(); $('play').focus({ preventScroll: true }); }
  if (process.env.NODE_ENV !== 'production') window.arena = { world: () => world, tv, rides, voices, online, game, aim, people, renderer, camera, scene, get me() { return me; }, get mode() { return mode; }, get menu() { return menu; } };
}

  // ---------- For the office ----------
  const close = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); mode = 'closed'; api?.rest(); api?.voices.use(null); api?.tv.stop(); api?.rides.stop(); play.street(false); host.hidden = true; };
  listen($('back'), 'click', () => toOffice());
  return {
    ready, host,
    /** Shows the start screen (loading first, the first time). */
    open() { host.hidden = false; mode = 'lobby'; if (api) { api.lobby(); api.go(); } drawStatus(); $('intro-title').focus(); },
    close,
    status(next) { status = next; statusAt = performance.now(); if (mode === 'lobby' || mode === 'over') drawStatus(); },
    message(m) {
      if (!api) return; if (m.t === 'arena-full') return api.lobby('The match is full. Try again when someone leaves.'); if (m.t === 'arena-wait') { if (mode !== 'lobby' && mode !== 'closed') api.hold(m); return; }
      if (m.t === 'arena-out') { if (mode === 'match') api.lobby('You were away for a minute, so you left the match.'); return; }
      api.message(m);
    },
    gone() { api?.lost(); }, back() { api?.back(); },
    stop() { close(); api?.tv.close(); api?.rides.close(); stopping.abort(); clearInterval(beat); host.remove(); setTimeout(unmount); renderer.dispose(); renderer.forceContextLoss(); forgetWorlds(); forget(); },
  };
}
