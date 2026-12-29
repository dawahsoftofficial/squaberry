// The 3D view: camera, movement, avatars and the frame loop. Loaded only when the browser can show WebGL.
import * as THREE from 'three';
import { ARENA, atDesk, DESK } from '@/lib/office-live/layout.mjs';
import { Avatar } from './avatar.js';
import { after, clamp, el, narrow, still } from './dom.js';
import { createGame } from './game.js';
import { play } from './sound.js';
import { buildWorld } from './world.js';

const BOTS = [{ skin: 0, top: 4, hat: 'beanie' }, { skin: 2, top: 3, hat: 'cap' }, { skin: 3, top: 1, hat: 'headphones' }, { skin: 1, top: 5, hat: 'hair' }];

/** Fills in O (see main.js) and returns how to stop. `pick`: the look chosen on the start screen. */
export async function startScene(O, pick) {
  const { S, $, cls, listen, signal } = O, canvas = $('view');
  const css = getComputedStyle(O.$('stage')), family = (name, spare) => `${css.getPropertyValue(name).trim() || spare}, ${spare}`, fonts = { head: family('--font-fraunces', 'Georgia'), body: family('--font-figtree', 'sans-serif') };
  try { await Promise.all([document.fonts.load(`600 40px ${fonts.head}`), document.fonts.load(`600 40px ${fonts.body}`)]); } catch { /* the spare fonts will do */ }
  if (signal.aborted) return () => {};

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), HAZE = '#6d5a94'; scene.fog = new THREE.Fog(HAZE, 38, 95); const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 260); scene.add(camera);
  const cam = { yaw: 0, tilt: 0, zoom: 1, pitch: 0.2, look: 0, turn: null, dist: 7, x: 0, y: 1.4, z: 0, sx: 0, sy: 0 }, keys = new Set(), stick = { x: 0, y: 0, fire: false, mouse: false, run: false }; let snapCam = true, aim = null, side = 0;

  // The blaster you see in first person
  const gun = new THREE.Group(), part = (geo, color, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6 })); m.position.set(x, y, z); gun.add(m); };
  part(new THREE.BoxGeometry(0.07, 0.09, 0.34), '#fffffd', 0, 0, 0); part(new THREE.BoxGeometry(0.03, 0.03, 0.2), '#8fb0ff', 0, 0.055, -0.06); part(new THREE.SphereGeometry(0.06, 12, 10), '#d9a577', 0, -0.07, 0.1); gun.position.set(0.24, -0.2, -0.55); gun.visible = false; camera.add(gun);

  // Sky and light
  const paint = document.createElement('canvas'); paint.width = 4; paint.height = 256; const g = paint.getContext('2d'), fade = g.createLinearGradient(0, 0, 0, 256); for (const [stop, color] of [[0, '#1d1a33'], [0.28, '#3a2f6b'], [0.42, '#7a5aa8'], [0.485, '#e08aa6'], [0.5, '#f5a878'], [0.503, HAZE], [1, HAZE]]) fade.addColorStop(stop, color); g.fillStyle = fade; g.fillRect(0, 0, 4, 256); const skyMap = new THREE.CanvasTexture(paint); skyMap.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 32), new THREE.MeshBasicMaterial({ map: skyMap, side: THREE.BackSide, fog: false, toneMapped: false })); sky.position.x = 10; scene.add(sky);
  scene.add(new THREE.HemisphereLight('#e6dcff', '#6b5a7e', 1.9)); const sun = new THREE.DirectionalLight('#ffe3c8', 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3; scene.add(sun, sun.target);

  // Building, you and the others
  const W = buildWorld(scene, { nameOf: O.roomName, dayOf: O.dayOf, fonts }); W.team(S.me.room, S.state.team);
  for (const [room, d] of Object.entries(W.doors)) { d.pass = () => room === S.me.room || S.here === room || S.doors[room] === 'open'; d.onOpen = () => play.door(); }
  function makeTag(name, color, mine) { const b = el('b', { style: `--c:${color}` }, name), bub = el('span'), node = el('div', { class: 'of-tag' + (mine ? ' is-me' : '') }, bub, b); $('labels').append(node); return { node, name: b, bub }; }
  const me = { av: new Avatar(pick), rot: 0, path: null, speed: 0, stuck: 0, tag: makeTag(O.short(S.me.name), '#fffffd', true) }; me.av.pos.set(S.spot.x, 0.05, S.spot.z); scene.add(me.av.root);
  // The receptionist, always at the desk; turns to whoever is there
  const npc = O.npc = { av: new Avatar({ skin: 1, top: 0, hat: 'headphones' }), tag: makeTag('Zayd', '#c49bff') }; npc.av.pos.set(DESK.person.x, 0.05, DESK.person.z); scene.add(npc.av.root);
  const accent = (room) => W.rooms[room]?.accent ?? '#b3a8ff';
  function dressPerson(n) {
    if (!n.av) { n.av = new Avatar(n.look); n.av.pos.set(n.x, 0.05, n.z); n.av.root.rotation.y = n.rot; scene.add(n.av.root); n.tag = makeTag('', '#b3a8ff'); } else n.av.setLook(n.look);
    n.tag.name.textContent = O.short(n.name); n.tag.name.style.setProperty('--c', accent(n.room));
  }
  function undressPerson(n) { n.av?.dispose(); n.tag?.node.remove(); n.av = n.tag = null; }
  function bubble(who, text, ms = Math.min(9000, 2600 + text.length * 60)) { const t = who?.tag; if (!t) return; t.bub.textContent = text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text; clearTimeout(t.timer); t.timer = after(ms, () => { t.bub.textContent = ''; }); }
  const marker = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 28), new THREE.MeshBasicMaterial({ color: '#c49bff', toneMapped: false })); marker.rotation.x = Math.PI / 2; marker.visible = false; scene.add(marker);

  // Laser tag
  const bots = new Map();
  function avatarFor(f, release) {
    if (!f.bot) return f.id === S.me.id ? me.av : S.others.get(f.id)?.av ?? avatarFor({ ...f, bot: true });
    if (release) { const old = bots.get(f.id); old?.av.dispose(); old?.tag.node.remove(); bots.delete(f.id); return null; }
    if (!bots.has(f.id)) { const av = new Avatar(BOTS[bots.size % BOTS.length]); scene.add(av.root); bots.set(f.id, { av, tag: makeTag('Bot', f.team ? '#ff9ed2' : '#8fb0ff') }); } return bots.get(f.id).av;
  }
  const game = createGame({ scene, still, avatarFor, send: O.send, ...O.hud }), inGame = () => S.mode === 'game', playing = (n) => inGame() && game.fighters.some((f) => f.av === n.av);
  const gameYaw = () => (innerWidth < innerHeight ? (side ? Math.PI / 2 : -Math.PI / 2) : 0);

  // Berries: found per person per day, remembered on this device
  const store = `sq-office-berries-${S.me.id}`, day = new Date().toDateString(); let got = [];
  try { const saved = JSON.parse(localStorage.getItem(store) ?? 'null'); if (saved?.day === day) got = saved.got.filter((i) => W.berries[i]); } catch { /* private window */ }
  for (const i of got) { W.berries[i].got = true; W.berries[i].m.visible = false; }
  // The crown for finding them all can be taken off; that is remembered on this device
  const crownStore = `sq-office-crown-${S.me.id}`; let crownOn = true; try { crownOn = localStorage.getItem(crownStore) !== 'off'; } catch { /* private window */ }
  O.crown = { earned: () => W.berries.every((b) => b.got), on: () => crownOn, set(on) { crownOn = on; try { localStorage.setItem(crownStore, on ? 'on' : 'off'); } catch { /* private window */ } countBerries(); } };
  listen($('berries'), 'click', () => { O.crown.set(!crownOn); play.tick(); });
  function countBerries() { const n = W.berries.filter((b) => b.got).length, all = W.berries.length; $('berries').hidden = !n; $('berries').disabled = n !== all; $('berries').lastElementChild.textContent = n < all ? `${n} of ${all}` : crownOn ? 'Take off crown' : 'Wear crown'; me.av.crown.visible = n === all && crownOn; return [n, all]; }
  countBerries();
  function collect(b) {
    b.got = true; const [n, all] = countBerries(); play.berry(n); if (n === 1) O.say('A berry! Find them all'); if (n === all) O.say(crownOn ? 'All the berries! Here is your crown for today' : 'All the berries! Your crown is at the top if you want it');
    try { localStorage.setItem(store, JSON.stringify({ day, got: W.berries.flatMap((x, i) => (x.got ? [i] : [])) })); } catch { /* private window */ }
  }

  // ---------- Moving ----------
  function walkTo(x, z, done) { if (S.sitting) O.stand(); const path = W.nav.path(me.av.pos.x, me.av.pos.z, x, z); if (!path) return; me.path = path; me.done = done; me.stuck = 0; marker.position.set(path.at(-1).x, 0.07, path.at(-1).z); marker.visible = true; }
  /** Top view or first person. */
  function setView(fp) { S.fp = fp; cls.toggle('is-fp', fp); $('view-button').setAttribute('aria-pressed', fp); $('view-label').textContent = fp ? 'Top view' : 'First person'; if (fp) { cam.yaw = me.av.root.rotation.y + Math.PI; cam.look = 0; } else { O.looseMouse(); cam.yaw = 0; } O.screen.settle(); snapCam = true; O.setKeys(); }
  function jump() { if (S.mode === 'intro' || S.list || $('games').open) return; if (S.sitting) O.stand(); if (me.av.jump()) O.jumped(); }
  Object.assign(O, {
    W, me, game, keys, cam, walkTo, setView, jump, bubble, dressPerson, undressPerson, renderer, snap: () => { snapCam = true; },
    lookTo(rot) { me.rot = rot; cam.turn = rot + Math.PI; }, sat(seat) { if (S.fp) cam.yaw = seat.rot + Math.PI; cam.look = -0.12; },
    gameView(team) { side = team; aim = null; cam.yaw = S.fp ? (team ? Math.PI / 2 : -Math.PI / 2) : 0; cam.look = 0; snapCam = true; },
  });

  // Pointer: drag to look, click or tap to walk, wheel or pinch to zoom
  const pts = new Map(), ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(); let drag = 0, pinch = 0, lost = false, quality = 1.75;
  const ground = (e, h = 0) => { floor.constant = -h; ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera); return ray.ray.intersectPlane(floor, hit) ? { x: hit.x, z: hit.z } : null; };
  /** The person under the mouse or finger, from their name tag down to their feet. */
  const at3 = new THREE.Vector3(), onScreen = (q, h) => { at3.set(q.x, q.y + h, q.z).project(camera); return { x: ((at3.x + 1) / 2) * innerWidth, y: ((1 - at3.y) / 2) * innerHeight }; };
  function personAt(e) {
    let best = null, least = 1;
    for (const n of [npc, ...S.others.values()]) {
      if (!n.av || n.tag.node.style.display === 'none') continue; const top = onScreen(n.av.pos, 2.1), feet = onScreen(n.av.pos, 0), tall = Math.hypot(top.x - feet.x, top.y - feet.y) || 1;
      const along = clamp(((e.clientX - feet.x) * (top.x - feet.x) + (e.clientY - feet.y) * (top.y - feet.y)) / tall ** 2, 0, 1), off = Math.hypot(e.clientX - feet.x - along * (top.x - feet.x), e.clientY - feet.y - along * (top.y - feet.y)) / Math.max(18, tall * 0.24);
      if (off < least) { least = off; best = n; }
    }
    return best;
  }
  /** The board under the mouse (or straight ahead, in first person), in the room you're in: [which page, which room]. */
  const spotOn = new THREE.Vector2();
  function boardAt(e) {
    const room = S.here, all = W.screens(room); if (!all.length) return null;
    if (e) spotOn.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); else spotOn.set(0, 0); ray.setFromCamera(spotOn, camera);
    const found = ray.intersectObjects(all, false)[0]; return found && (!S.fp || found.distance < 7) ? [found.object.userData.view, room] : null;
  }
  const turn = (x, y) => { cam.turn = null; cam.yaw -= x; cam.look = clamp(cam.look - y, -1.25, 1.25); };
  listen(canvas, 'pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); drag = 0; document.activeElement?.blur();
    if (S.fp && e.pointerType === 'mouse' && S.mode !== 'intro') { const board = S.mode === 'office' && boardAt(document.pointerLockElement === canvas ? null : e); if (board) { drag = 99; O.showBoards(...board); } else if (document.pointerLockElement !== canvas) { drag = 99; Promise.resolve(canvas.requestPointerLock?.()).catch(() => {}); } else if (inGame()) stick.mouse = true; return; }
    if (inGame() && e.pointerType === 'mouse') { aim = ground(e, 0.82); stick.mouse = true; }
  });
  listen(canvas, 'pointermove', (e) => {
    if (document.pointerLockElement === canvas) return turn(e.movementX * 0.0024, e.movementY * 0.0024); if (inGame() && e.pointerType === 'mouse' && !S.fp) { aim = ground(e, 0.82); return; }
    const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') canvas.style.cursor = S.mode === 'office' && ((!S.fp && personAt(e)) || boardAt(e)) ? 'pointer' : ''; return; } const dx = e.clientX - p.clientX, dy = e.clientY - p.clientY; pts.set(e.pointerId, e);
    if (S.fp && S.mode !== 'intro') { drag += Math.abs(dx) + Math.abs(dy); if (drag > 7) turn(dx * -0.006, dy * -0.006); return; }
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) cam.zoom = clamp((cam.zoom * pinch) / d, 0.55, 1.7); pinch = d; drag = 99; return; }
    drag += Math.abs(dx) + Math.abs(dy); if (drag > 7 && S.mode === 'office') { cam.yaw -= dx * 0.006; cam.tilt = clamp(cam.tilt + dy * 0.004, -0.45, 0.4); }
  });
  const up = (e) => { if (pts.has(e.pointerId) && drag <= 7 && S.mode === 'office' && e.type === 'pointerup') { const at = ground(e); const who = personAt(e); if (who === npc) O.goToDesk(); else if (who) O.chatTo(who.id); else { const board = boardAt(e); if (board) O.showBoards(...board); else if (at) walkTo(at.x, at.z); } } pts.delete(e.pointerId); pinch = 0; stick.mouse = false; }; listen(canvas, 'pointerup', up); listen(canvas, 'pointercancel', up);
  listen(canvas, 'wheel', (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * (1 + e.deltaY * 0.0009), 0.55, 1.7); }, { passive: false }); listen(canvas, 'contextmenu', (e) => e.preventDefault());
  listen(canvas, 'webglcontextlost', (e) => { e.preventDefault(); lost = true; O.stopGame(); if (S.mode === 'office') O.setList(true); }); listen(canvas, 'webglcontextrestored', () => { lost = false; });
  listen(window, 'mouseup', () => { stick.mouse = false; });
  const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, quality)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; snapCam = true; }; listen(window, 'resize', () => { size(); O.sheet(); }); size();
  listen(window, 'keyup', (e) => keys.delete(e.key.toLowerCase())); O.halt = () => { keys.clear(); stick.x = stick.y = 0; stick.fire = stick.mouse = stick.run = false; }; listen(window, 'blur', O.halt); listen(document, 'focusin', (e) => { if (e.target.matches('input:not([type=checkbox])')) keys.clear(); });

  // Joystick, jump and fire buttons
  const joy = $('joy'), nub = joy.firstElementChild, steer = (e) => { const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 46, y = (e.clientY - r.top - r.height / 2) / 46; const d = Math.hypot(x, y); stick.run = d > 1.22; if (d > 1) { x /= d; y /= d; } stick.x = x; stick.y = -y; nub.style.transform = `translate(${x * 36}px,${y * 36}px)`; };
  listen(joy, 'pointerdown', (e) => { joy.setPointerCapture(e.pointerId); steer(e); }); listen(joy, 'pointermove', (e) => { if (joy.hasPointerCapture(e.pointerId)) steer(e); }); const off = () => { stick.x = stick.y = 0; stick.run = false; nub.style.transform = ''; }; listen(joy, 'pointerup', off); listen(joy, 'pointercancel', off);
  listen($('jump'), 'pointerdown', (e) => { e.preventDefault(); jump(); }); listen($('jump'), 'click', (e) => { if (!e.detail) jump(); });
  const fire = $('fire'); listen(fire, 'pointerdown', (e) => { fire.setPointerCapture(e.pointerId); stick.fire = true; }); for (const type of ['pointerup', 'pointercancel']) listen(fire, type, () => { stick.fire = false; }); listen(fire, 'contextmenu', (e) => e.preventDefault());

  // ---------- One step of movement ----------
  const turnTo = (to) => { let t = (to - cam.yaw) % (Math.PI * 2); if (t > Math.PI) t -= Math.PI * 2; if (t < -Math.PI) t += Math.PI * 2; return t; };
  function step(dt) {
    const p = me.av.pos, held = (...names) => (names.some((k) => keys.has(k)) ? 1 : 0); let ix = 0, iy = 0;
    if (S.mode !== 'intro' && !S.list && !$('games').open) { ix = held('d', 'arrowright') - held('a', 'arrowleft') + stick.x; iy = held('w', 'arrowup') - held('s', 'arrowdown') + stick.y; }
    const m = Math.hypot(ix, iy); if (m > 1) { ix /= m; iy /= m; } const run = keys.has('shift') || stick.run, yaw = inGame() && !S.fp ? gameYaw() : cam.yaw, sn = Math.sin(yaw), cs = Math.cos(yaw); let vx = ix * cs - iy * sn, vz = -ix * sn - iy * cs;
    if (inGame()) game.update(dt, { x: vx, z: vz, run, fire: keys.has('f') || stick.fire || stick.mouse, aim: S.fp && !stick.fire ? { x: p.x - sn * 10, z: p.z - cs * 10 } : stick.mouse ? aim : null });
    else {
      const top = run ? 7 : 4.3; let speed = top * Math.min(1, m);
      if (m > 0.12) { if (S.sitting) O.stand(); me.path = null; } else if (me.path) {
        const t = me.path[0], dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.09) { me.path.shift(); vx = vz = speed = 0; if (!me.path.length) { me.path = null; me.done?.(); } } else { speed = Math.min(top, d / dt); vx = dx / d; vz = dz / d; }
      } else vx = vz = 0;
      if (!S.sitting && (vx || vz)) {
        const bx = p.x, bz = p.z; p.x += vx * speed * dt; p.z += vz * speed * dt; W.nav.resolve(p); me.rot = Math.atan2(vx, vz);
        const moved = Math.hypot(p.x - bx, p.z - bz) / dt; me.speed = moved; if (me.path && moved < 0.7 && (me.stuck += dt) > 0.6) me.path = null;
      } else me.speed = 0;
      if (S.fp && !S.sitting) { if (m > 0.12 || drag > 7) cam.turn = null; const to = me.path && me.speed > 0.3 ? me.rot + Math.PI : cam.turn; if (to != null) { const t = turnTo(to); cam.yaw += t * (1 - Math.exp(-dt * 6)); if (!me.path && Math.abs(t) < 0.01) cam.turn = null; } if (!me.path) me.rot = cam.yaw + Math.PI; } else cam.turn = null;
      if (!me.path) marker.visible = false; me.av.face(me.rot, dt); me.av.update(dt, me.speed, still());
      if (S.mode === 'office' && !S.list) {
        const sp = W.spaceAt(p.x, p.z); if (sp !== S.here) O.arrived(sp, S.here);
        for (const b of W.berries) if (!b.got && Math.hypot(b.x - p.x, b.z - p.z) < 0.75 && Math.abs(b.y - me.av.lift - 0.8) < 0.95) collect(b);
      }
    }
    for (const n of S.others.values()) {
      if (playing(n)) continue; const q = n.av.pos, dx = n.x - q.x, dz = n.z - q.z, k = Math.hypot(dx, dz) > 4 ? 1 : 1 - Math.exp(-dt * 11); q.x += dx * k; q.z += dz * k; q.y = 0.05;
      n.av.sitting = Boolean(n.flags & O.FLAGS.sit); n.av.crown.visible = Boolean(n.flags & O.FLAGS.crown); n.av.mug.visible = Boolean(n.flags & O.FLAGS.mug); n.av.wantArm = n.flags & O.FLAGS.arm ? 1 : 0; n.av.face(n.rot, dt); n.av.update(dt, n.speed, still());
    }
    const guest = [me, ...S.others.values()].map((n) => n.av.pos).filter((q) => atDesk(q.x, q.z)).sort((a, b) => Math.hypot(a.x - DESK.x, a.z - DESK.z) - Math.hypot(b.x - DESK.x, b.z - DESK.z))[0];
    npc.av.face(guest ? Math.atan2(guest.x - DESK.person.x, guest.z - DESK.person.z) : 0, dt, 5); npc.av.update(dt, 0, still());
    for (const [room, d] of Object.entries(W.doors)) {
      const close = (q, r) => Math.hypot(q.x - d.x, q.z - d.z) < r, inWay = Math.abs(p.x - d.x) < 1 && Math.abs(p.z - d.z) < 0.6 && d.open > 0.3, owner = O.ownerOf(room), n = owner && S.others.get(owner.id), state = S.doors[room];
      d.want = S.mode === 'office' && (inWay || (d.pass() && close(p, 1.7)) || [...S.others.values()].some((o) => o.speed > 0.3 && close(o.av.pos, 0.95)));
      d.lamp.material.color.set(room === S.me.room || state === 'open' ? '#9fe6b8' : state === 'wait' || state === 'coming' ? '#ffb38a' : n?.space === room ? '#b3a8ff' : '#77738a');
    }
  }

  // ---------- Every frame ----------
  let last = performance.now(), slow = 0, frames = 0, spent = 0, promptIn = 0, handle = 0; const v3 = new THREE.Vector3();
  function frame() {
    handle = requestAnimationFrame(frame); const now = performance.now(), real = (now - last) / 1000; last = now; if (document.hidden || lost || S.mode === 'arena' || O.resting()) return; const dt = Math.min(real, 0.1); for (let r = dt; r > 1e-5; r -= 1 / 30) step(Math.min(r, 1 / 30)); if (S.list) return;
    const p = me.av.pos, tall = innerWidth < innerHeight, inG = inGame(), inB = p.x > -14 && p.x < 14 && p.z > -8.5 && p.z < 8.6, intro = S.mode === 'intro', meeting = S.sitting && S.here === 'meeting';
    const want = intro ? { pitch: 0.13, dist: tall ? 13 : 9.6, y: tall ? 1.5 : 1.75, x: p.x, z: p.z }
      : inG ? { pitch: 0.95, dist: tall ? 22 : 23, y: 0.4, x: tall ? p.x + (side ? -5 : 5) : ARENA.cx + (p.x - ARENA.cx) * 0.12, z: tall ? p.z * 0.75 : p.z * 0.2 }
      : { pitch: (inB ? 0.92 : 0.62) + cam.tilt, dist: (S.sitting ? (meeting ? 12.5 : 10.5) : inB ? 13.4 : 15.5) * cam.zoom * (tall ? 1.35 : 1), y: 1, x: meeting ? 8.4 : p.x, z: S.sitting ? (meeting ? 5 : p.z + 1.2) : p.z };
    const panel = cls.contains('has-people') ? $('people') : cls.contains('has-desk') ? $('desk') : $('panel'), sx = intro && !tall && !narrow() ? 225 : !panel.hidden && !narrow() && !panel.classList.contains('is-shut') ? 180 : 0, sy = intro && narrow() ? $('intro').offsetHeight / 2 - 20 : cls.contains('has-sheet') ? panel.offsetHeight / 2 : 0;
    const k = snapCam ? 1 : 1 - Math.exp(-dt * (still() ? 30 : 6)), kf = snapCam ? 1 : 1 - Math.exp(-dt * 11); for (const key of ['pitch', 'dist', 'y']) cam[key] += (want[key] - cam[key]) * k; for (const key of ['x', 'z']) cam[key] += (want[key] - cam[key]) * kf; cam.sx += (sx - cam.sx) * k; cam.sy += (sy - cam.sy) * k; snapCam = false;
    const fp = S.fp && !intro; me.av.root.visible = !fp; gun.visible = fp && inG;
    for (const b of W.berries) { if (b.got && b.m.visible) { const s = b.m.scale.x - dt * 5; if (s <= 0.05 || still()) b.m.visible = false; else { b.m.scale.setScalar(s); b.m.position.y += dt * 3; } } else if (!still()) { b.m.rotation.y = now * 0.0016 + b.x; b.m.position.y = b.y + Math.sin(now * 0.002 + b.z) * 0.06; } }
    const fov = fp ? (tall ? 78 : 66) : 42; if (camera.fov !== fov) { camera.fov = fov; camera.near = fp ? 0.06 : 0.3; }
    if (intro) me.rot = 0.25; const yaw = inG ? gameYaw() : intro ? 0 : cam.yaw; camera.position.set(cam.x + Math.sin(yaw) * Math.cos(cam.pitch) * cam.dist, cam.y + Math.sin(cam.pitch) * cam.dist, cam.z + Math.cos(yaw) * Math.cos(cam.pitch) * cam.dist); camera.lookAt(cam.x, cam.y, cam.z);
    if (fp) { const eye = me.av.lift + (S.sitting ? 1.22 : 1.38), cl = Math.cos(cam.look); camera.position.set(p.x, eye, p.z); camera.lookAt(p.x - Math.sin(cam.yaw) * cl, eye + Math.sin(cam.look), p.z - Math.cos(cam.yaw) * cl); }
    camera.setViewOffset(innerWidth, innerHeight, fp ? 0 : cam.sx, fp ? 0 : cam.sy, innerWidth, innerHeight); sun.target.position.set(cam.x, 0, cam.z - (intro ? 4 : 0)); sun.position.copy(sun.target.position).add(v3.set(-13, 20, 17));
    const atFront = (q) => Math.hypot(q.x + 2.5, q.z - 8.5) < 2.4; W.update(dt, camera.position, p, S.mode !== 'intro' && (atFront(p) || [...S.others.values()].some((n) => atFront(n.av.pos))), still(), inG, fp);
    if ((promptIn -= dt) < 0) { promptIn = 0.1; O.refreshPrompt(); }
    renderer.render(scene, camera); camera.updateMatrixWorld();
    for (const n of [me, npc, ...S.others.values(), ...bots.values()]) {
      const q = n.av.pos, at = W.spaceAt(q.x, q.z), hide = fp ? n === me || (!inG && at !== W.spaceAt(p.x, p.z)) : n !== me && !inG && W.roofOn && at !== 'outside' && at !== 'arena'; v3.set(q.x, q.y + n.av.lift + (n.av.sitting ? 1.75 : 1.85), q.z).project(camera);
      const gone = hide || v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.1; n.tag.node.style.display = gone ? 'none' : ''; if (!gone) n.tag.node.style.transform = `translate(${((v3.x + 1) / 2) * innerWidth}px,${((1 - v3.y) / 2) * innerHeight}px) translate(-50%,-100%)`;
    }
    // Ease off on slower computers: fewer pixels first, then no shadows
    if (real < 0.5) { spent += real; if (++frames === 60) { if (spent / 60 > 0.027 && ++slow > 1) { slow = 0; if (quality > 1) { quality = Math.max(1, quality - 0.375); size(); snapCam = false; } else sun.castShadow = false; } frames = spent = 0; } }
  }
  handle = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(handle); renderer.dispose(); $('labels').textContent = ''; };
}
