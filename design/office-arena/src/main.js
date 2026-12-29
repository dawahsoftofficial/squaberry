// The page: drawing, sound, the screen furniture, and your keyboard, mouse or thumbs.
import * as THREE from 'three';
import { Avatar, blob } from './avatar.js';
import { Bot } from './bots.js';
import { HATS, LEVELS, PEOPLE, ROUND, SKINS, TOPS } from './data.js';
import { Effects } from './fx.js';
import { Game, SPEED, eyes, facing, tall } from './game.js';
import { gunModel, MUZZLE, paint } from './gun-models.js';
import { GUNS, ORDER } from './guns.js';
import { place, PLACES, things, useMap } from './map.js';
import { buildMap, podium, PODIUM, ScoreScreen, THEMES } from './map-view.js';
import { buildNav } from './nav.js';
import { canSee, castMap } from './physics.js';
import { play, sound } from './sound.js';

const $ = (id) => document.getElementById(id), body = document.body, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const show = (el, on) => { if (el.hidden === on) el.hidden = !on; };
let touch = matchMedia('(pointer: coarse)').matches;

/* ---------- Start screen ---------- */
const look = { ...PEOPLE[0].look }; let level = 'normal', where3d = PLACES[0].id, goTo = () => {};
const picks = (id, name, list, on) => { $(id).innerHTML = list.map((o, i) => `<label class="pick" ${o.hex ? `style="--c:${o.hex}"` : ''}><input type="radio" name="${name}" value="${o.id ?? i}" ${o.on ? 'checked' : ''} ${o.hex ? `aria-label="${o.name}"` : ''}><span>${o.hex ? '' : o.name}</span></label>`).join(''); $(id).addEventListener('change', (e) => { on(e.target.value); me3d?.setLook(look); }); };
picks('pick-skin', 'skin', SKINS.map((hex, i) => ({ hex, name: `Skin ${i + 1}`, on: i === look.skin })), (v) => { look.skin = +v; });
picks('pick-top', 'top', TOPS.map((t, i) => ({ ...t, on: i === look.top })), (v) => { look.top = +v; });
picks('pick-hat', 'hat', HATS.map((h) => ({ ...h, on: h.id === look.hat })), (v) => { look.hat = v; });
picks('pick-level', 'level', Object.entries(LEVELS).map(([id, l]) => ({ id, name: l.name, on: id === level })), (v) => { level = v; });
picks('pick-place', 'place', PLACES.map((p) => ({ ...p, on: p.id === where3d })), (v) => { where3d = v; goTo(v); });
put($('goal'), `${ROUND / 60} minutes. The most knock-outs wins.`);
const KEYS = [[['W', 'A', 'S', 'D'], 'Move'], [['Mouse'], 'Look around'], [['Shift'], 'Run'], [['Left click'], 'Fire'], [['Space'], 'Jump'], [['Right click'], 'Aim'], [['C', 'Ctrl'], 'Crouch'], [['R'], 'Reload'], [['E'], 'Pick up'], [['1–5', 'Wheel'], 'Change gun'], [['Tab'], 'Scores'], [['Esc'], 'Pause']];
const THUMBS = [[['Left thumb'], 'Move (push far to run)'], [['Right thumb'], 'Look around'], [['Fire'], 'Hold and slide to aim'], [['Gun pictures'], 'Change gun']];
const drawKeys = () => { for (const d of document.querySelectorAll('.keys')) d.innerHTML = (touch ? THUMBS : KEYS).map(([k, t]) => `<div><dt>${k.map((x) => `<kbd>${x}</kbd>`).join('')}</dt><dd>${t}</dd></div>`).join(''); };
const setTouch = (on) => { touch = on; body.classList.toggle('is-touch', on); drawKeys(); }; setTouch(touch);
if (!document.fullscreenEnabled) body.classList.add('no-full');

/* ---------- 3D set-up ---------- */
let renderer, me3d = null;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); } catch { show($('nogl'), true); show($('intro'), false); show($('controls'), false); }
if (renderer) run();

function run() {
  let ratio = Math.min(devicePixelRatio, touch ? 1.75 : 2); renderer.setPixelRatio(ratio); renderer.autoClear = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, 0.06, 300); camera.rotation.order = 'YXZ'; scene.fog = new THREE.Fog('#cfe9fb', 40, 150);
  const lights = (s, k) => { const sky = new THREE.HemisphereLight('#eef4ff', '#b7a8cc', 1.9 * k), sun = new THREE.DirectionalLight('#fff0dc', 2.5 * k); sun.position.set(16, 30, 13); s.add(sky, sun); return { sky, sun }; };
  const { sky, sun } = lights(scene, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 90 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.09; sun.shadow.radius = 3;
  const screen = new ScoreScreen(), fx = new Effects(scene, calm), stand = podium(); renderer.shadowMap.autoUpdate = false; scene.add(screen.mesh, stand); stand.visible = false;
  let world = null; goTo = (id) => {
    if (place.id === id) return; world?.free(); useMap(id); buildNav(); world = buildMap(screen); scene.add(world.group); const t = THEMES[id]; scene.fog.color.set(t.fog); sky.color.set(t.above); sky.groundColor.set(t.below); sun.color.set(t.sun); sun.intensity = t.power; sun.position.set(...t.from); renderer.shadowMap.needsUpdate = true;
  }; goTo(where3d);

  // Your own gun is drawn on top of everything, so it never pokes into walls.
  const hand = new THREE.Scene(), handCam = new THREE.PerspectiveCamera(52, 1, 0.01, 10), grip = new THREE.Group(); grip.scale.setScalar(0.88); lights(hand, 1); hand.add(grip);
  const held = Object.fromEntries(ORDER.map((k) => { const g = gunModel(k); g.visible = false; grip.add(g); return [k, g]; }));
  const skin = new THREE.MeshStandardMaterial({ roughness: 0.75 }), sleeve = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  const fist = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), skin), arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.3, 4, 12), sleeve); fist.position.set(0, -0.09, 0.05); arm.position.set(0.05, -0.19, 0.26); arm.rotation.set(-1.05, 0, 0.2); grip.add(fist, arm);
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial({ color: '#ffe9b8', transparent: true, opacity: 0.9 })); flash.visible = false; grip.add(flash); let flashT = 0;

  // Small pictures of the guns for the slots, drawn once with the same renderer.
  const shots = {}; { const s = new THREE.Scene(); lights(s, 1.2); renderer.setPixelRatio(1); renderer.setSize(192, 112, false); for (const k of ORDER) { const m = gunModel(k); m.rotation.y = Math.PI / 2; const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), w = Math.max(z.x, z.y * 192 / 112) * 0.54, cam = new THREE.OrthographicCamera(-w, w, w * 112 / 192, -w * 112 / 192, 0.1, 10); cam.position.set(c.x, c.y, 5); s.add(m); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, cam); shots[k] = $('view').toDataURL(); s.remove(m); } renderer.setPixelRatio(ratio); renderer.shadowMap.needsUpdate = true; }
  $('slots').innerHTML = ORDER.map((k) => `<button type="button" tabindex="-1" data-gun="${k}" aria-label="${GUNS[k].name}" disabled><em>${GUNS[k].slot}</em><img alt="" src="${shots[k]}"></button>`).join('');

  me3d = new Avatar(look); me3d.setGun('smg'); scene.add(me3d.root);

  /* ---------- Pickups ---------- */
  const heart = (() => { const s = new THREE.Shape(); s.moveTo(0, -0.26); s.bezierCurveTo(-0.5, 0.08, -0.3, 0.42, 0, 0.17); s.bezierCurveTo(0.3, 0.42, 0.5, 0.08, 0, -0.26); const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, -0.06); return paint(g, '#ff6fb5'); })();
  const crate = [['#58c49a', 0.5, 0.3, 0.34, 0], ['#f9f3e4', 0.52, 0.08, 0.36, 0.06]].map(([c, w, h, d, y]) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, 0); return paint(g, c); });
  const vivid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), padGeo = new THREE.RingGeometry(0.42, 0.56, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), props = new Map();
  const addItem = (i) => {
    const g = new THREE.Group(), spin = new THREE.Group(); spin.position.y = 0.62; if (i.kind === 'gun') { const m = gunModel(i.gun); m.scale.setScalar(1.5); m.rotation.z = 0.25; spin.add(m); } else if (i.kind === 'health') spin.add(new THREE.Mesh(heart, vivid)); else for (const c of crate) spin.add(new THREE.Mesh(c, vivid));
    const pad = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ color: i.kind === 'gun' ? GUNS[i.gun].color : i.kind === 'health' ? '#ff6fb5' : '#58c49a', transparent: true, opacity: 0.95, depthWrite: false })); pad.position.y = 0.035; const sh = blob(); sh.position.y = 0.03; g.add(spin, pad, sh); g.position.set(i.x, i.y, i.z); scene.add(g); props.set(i, { g, spin, pad, sh });
  };
  const dropItem = (i) => { const p = props.get(i); if (p) { scene.remove(p.g); p.pad.material.dispose(); props.delete(i); } };

  /* ---------- People ---------- */
  const people = new Map(); let bots = [];
  const tag = (name) => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '600 34px Figtree, sans-serif'; const w = Math.min(250, x.measureText(name).width + 36); x.fillStyle = 'rgba(28,28,28,.85)'; x.beginPath(); x.roundRect(128 - w / 2, 6, w, 52, 18); x.fill(); x.fillStyle = '#fffffd'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, 128, 33); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, sizeAttenuation: false, fog: false })); s.scale.set(0.16, 0.04, 1); s.center.set(0.5, 0); return s; };
  const colorsOf = (l) => [TOPS[l.top].hex, TOPS[l.top].hex, SKINS[l.skin], '#fffffd', '#57507a'];
  const where = (o) => { const x = o.x - camera.position.x, z = o.z - camera.position.z, d = Math.hypot(x, z, (o.y ?? 0) - camera.position.y); return [clamp(1.15 - d / 38, 0, 1) ** 1.6, clamp((x * Math.cos(camera.rotation.y) - z * Math.sin(camera.rotation.y)) / (d + 4), -0.8, 0.8)]; };

  /* ---------- What happens when the game says so ---------- */
  let me = null, winners = null, overAt = 0, kick = 0, kickYaw = 0, shake = 0, eyeY = 1.5, bob = 0, stepAt = 0, deathCam = null, dip = 0, drawn = 0, lastPing = 0;
  const clearPeople = () => { for (const [p, a] of people) { scene.remove(a.root); if (a.tag) { a.tag.material.map.dispose(); a.tag.material.dispose(); } if (!p.me) for (const m of Object.values(a.m)) m.dispose(); a.cheer = false; } people.clear(); scene.add(me3d.root); };
  const events = {
    start() { clearPeople(); winners = null; stand.visible = false; for (const i of [...props.keys()]) dropItem(i); me = game.players.find((p) => p.me); skin.color.set(SKINS[me.look.skin]); sleeve.color.set(TOPS[me.look.top].hex); for (const p of game.players) { const a = p.me ? me3d : new Avatar(p.look); if (!p.me) { a.tag = tag(p.name); a.tag.position.y = 1.95; a.root.add(a.tag); } scene.add(a.root); a.root.visible = false; people.set(p, a); } bots = game.players.filter((p) => !p.me).map((p) => new Bot(game, p)); game.items.forEach(addItem); screen.draw(game.ranking()); $('feed').innerHTML = ''; put($('big'), '3'); $('big').className = 'num'; play.count(false); },
    spawn({ p }) { if (p.me) { me = p; eyeY = p.y + eyes(p); kick = 0; deathCam = null; drawn = 0; $('big').className = ''; if (game.state === 'play') put($('big'), ''); touchReset(); } else { const [v, s] = where(p); play.pop(v * 0.6, s); } },
    count({ n }) { put($('big'), n ? String(n) : 'Go!'); play.count(!n); if (!n) setTimeout(() => { if ($('big').textContent === 'Go!') put($('big'), ''); }, 700); },
    fire({ p, gun, rays, f }) {
      const [v, s] = p.me ? [1, 0] : where(p), g = GUNS[gun]; play.shot(gun, v, s);
      if (p.me) { kick = Math.min(0.09, kick + g.kick * (calm ? 0.35 : 1)); kickYaw += (Math.random() - 0.5) * g.kick * (calm ? 0 : 0.7); drawn = Math.max(drawn, 1); flashT = 0.05; }
      const c = Math.cos(p.yaw), sn = Math.sin(p.yaw), side = p.me ? 0.2 * (1 - p.aim) : 0.16, len = p.me ? 0.75 : 0.95, y = p.y + eyes(p) - (p.me ? 0.16 : 0.4), x = p.x + c * side + f.x * len, z = p.z - sn * side + f.z * len;
      for (const r of rays) { fx.tracer(x, y + f.y * len, z, r.x, r.y, r.z, g.color, gun === 'sniper' ? 0.045 : 0.02); if (!r.who && !r.sky) fx.sparks(r.x, r.y, r.z, r.normal, g.color, g.pellets > 1 ? 2 : 4); else if (r.who) fx.sparks(r.x, r.y, r.z, { x: -f.x, y: 0.4, z: -f.z }, TOPS[r.who.look.top].hex, 3); }
    },
    boom({ r, size }) { const [v, s] = where(r); fx.boom(r.x, r.y, r.z, size * 0.8); play.boom(Math.max(0.15, v), s); if (me?.alive && !calm) shake = Math.max(shake, v * 0.5); },
    hurt({ q, by, dmg, head }) {
      people.get(q)?.hurt(); if (by.me && q !== by) { $('mark').className = head ? 'head' : ''; mark = 1; if (performance.now() - lastPing > 50) { play.hit(head); lastPing = performance.now(); } }
      if (q.me) { play.hurt(); ouch = Math.min(0.75, ouch + dmg / 60); if (by !== q) { const i = document.createElement('i'); $('dirs').append(i); hits.push({ i, by: { x: by.x, z: by.z }, life: 1 }); if (hits.length > 5) hits.shift().i.remove(); } }
    },
    out({ q, by, gun }) {
      fx.pop(q, colorsOf(q.look)); const [v, s] = where(q); play.pop(v, s); const li = document.createElement('li'), n = (p) => (p.me ? 'You' : esc(p.name)); li.className = q.me || by.me ? 'me' : ''; li.innerHTML = q === by ? `${n(q)}<small>Rocket launcher</small>own goal` : `${n(by)}<small>${GUNS[gun].name}</small>${n(q)}`; $('feed').append(li); while ($('feed').children.length > (touch ? 3 : 5)) $('feed').firstChild.remove(); setTimeout(() => li.remove(), 5500);
      if (by.me && q !== by) { play.knock(); say(`You got ${q.name}. They left a ${GUNS[game.items.at(-1).gun].name.toLowerCase()}`); }
      if (q.me) { play.out(); deathCam = { x: q.x, y: q.y, z: q.z, a: q.yaw }; $('big').className = ''; $('big').innerHTML = q === by ? 'Own goal!<small>Rockets hurt you too</small>' : `${esc(by.name)} got you<small>${GUNS[gun].name}</small>`; }
      screen.draw(game.ranking());
    },
    item({ i }) { const p = props.get(i); if (p) p.fresh = 1; }, drop({ i }) { addItem(i); }, gone({ i }) { dropItem(i); },
    pick({ p, i }) { if (p.me) { play.pick(); say(i.kind === 'health' ? '+50 health' : i.kind === 'ammo' ? 'Ammo for your guns' : GUNS[i.gun].name); } },
    reload({ p }) { if (p.me) play.reload(false); }, reloaded({ p }) { if (p.me) play.reload(true); }, swap({ p }) { if (p.me) { drawn = 0; play.reload(false); zoom = GUNS.sniper.zoom; } }, empty({ p }) { if (p.me) play.empty(); },
    jump({ p }) { if (p.me) play.jump(); }, land({ p, hard }) { if (p.me) { play.land(); if (!calm) dip = Math.min(0.16, hard * 0.014); } },
    over({ rows }) { for (const k in keys) keys[k] = false; body.classList.add('is-over'); put($('big'), 'Time!'); play.count(true); setTimeout(() => { if (game.state !== 'over') return; document.exitPointerLock?.(); put($('big'), ''); crown(rows); board(true, rows); }, 1100); },
  };
  const game = new Game((e, d) => events[e]?.(d ?? {}));
  let mark = 0, ouch = 0, sayT = 0, zoom = GUNS.sniper.zoom; const hits = []; const say = (t) => { put($('msg'), t); sayT = 2.2; };

  /* ---------- Rounds, pause and scores ---------- */
  let paused = false, free = false;
  const inRound = () => game.state === 'count' || game.state === 'play';
  const begin = () => {
    goTo(where3d); const name = $('name').value.trim() || 'You'; body.classList.remove('is-intro', 'is-over'); for (const id of ['intro', 'controls', 'board', 'paused']) show($(id), false); show($('hud'), true); show($('touch'), touch); paused = false; document.activeElement?.blur();
    const rest = PEOPLE.filter((p) => p.name.toLowerCase() !== name.toLowerCase()).slice(-4); game.start([{ name, look: { ...look }, me: true }, ...rest], level); grab();
  };
  const leave = () => { game.state = 'intro'; winners = null; stand.visible = false; paused = false; for (const i of [...props.keys()]) dropItem(i); clearPeople(); bots = []; game.players = []; game.items = []; me = null; body.classList.add('is-intro'); body.classList.remove('is-over'); for (const id of ['hud', 'touch', 'paused', 'board']) show($(id), false); show($('intro'), true); show($('controls'), true); me3d.root.visible = true; me3d.setGun('smg'); me3d.body.scale.y = 1.12; if (me3d.tag) me3d.tag.visible = false; $('scope').style.visibility = 'hidden'; $('ouch').style.opacity = 0; $('play').focus(); };
  const pause = () => { if (paused || !inRound()) return; paused = true; for (const k in keys) keys[k] = false; touchReset(); put($('lock-note'), ''); show($('paused'), true); if (document.pointerLockElement) document.exitPointerLock(); $('resume').focus(); };
  const resume = () => { paused = false; show($('paused'), false); document.activeElement?.blur(); last = performance.now(); };
  // Chrome refuses to hold the mouse again for about a second after Esc, so ask once more before giving up.
  const grab = async (again = true) => { if (touch || document.pointerLockElement) return true; try { await $('view').requestPointerLock(); return true; } catch { if (again) { put($('lock-note'), 'One moment…'); await new Promise((r) => setTimeout(r, 1300)); return grab(false); } free = true; return false; } };
  const board = (final, rows = game.ranking()) => {
    const b = $('board'); b.classList.toggle('peek', !final); put($('board-title'), !final ? 'Scores' : rows[0].me ? 'You won!' : `${rows[0].name} wins`); put($('board-sub'), final ? (rows[0].me ? 'Nicely done.' : `You came ${rank(rows)}.`) : '');
    $('rows').innerHTML = rows.map((p) => `<tr class="${p.me ? 'me' : ''}"><td style="--c:${TOPS[p.look.top].hex}"><i></i>${esc(p.name)}${p.me ? '' : '<small>Demo</small>'}</td><td>${p.score}</td><td>${p.outs}</td></tr>`).join(''); show(b, true); if (final) $('again').focus();
  };
  const rank = (rows = game.ranking()) => ['1st', '2nd', '3rd', '4th', '5th'][rows.findIndex((p) => p.me)];
  $('intro').addEventListener('submit', (e) => { e.preventDefault(); begin(); }); $('again').onclick = begin; $('change').onclick = leave; $('quit').onclick = leave;
  $('resume').onclick = async () => { $('resume').disabled = true; await grab(); $('resume').disabled = false; resume(); };
  const actions = { sound(b) { sound.on = !sound.on; b.setAttribute('aria-pressed', sound.on); }, async full() { if (document.fullscreenElement) document.exitFullscreen(); else { await document.documentElement.requestFullscreen().catch(() => {}); navigator.keyboard?.lock?.(['ControlLeft', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyR', 'KeyC', 'Tab', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5']).catch(() => {}); } }, pause };
  document.querySelector('.tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { actions[b.dataset.act](b); if (b.dataset.act !== 'pause') b.blur(); } });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !touch && !free) pause(); if (document.pointerLockElement) free = false; });
  addEventListener('blur', pause); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  // Ctrl+W (crouch and walk) closes a browser tab, so ask first while a round is on.
  addEventListener('beforeunload', (e) => { if (inRound()) e.preventDefault(); });

  /* ---------- Keyboard and mouse ---------- */
  const keys = {}; let mouseFire = false, mouseAim = false, lookSpeed = 1;
  try { lookSpeed = +localStorage.getItem('arena-look') || 1; } catch { /* storage can be off for files */ } $('speed').value = lookSpeed; $('speed').oninput = () => { lookSpeed = +$('speed').value; try { localStorage.setItem('arena-look', lookSpeed); } catch { /* fine */ } };
  const playing = () => inRound() && !paused;
  addEventListener('keydown', (e) => {
    if (!inRound()) return; if (e.code === 'Escape' && !document.pointerLockElement) { if (paused) $('resume').click(); else pause(); return; } if (paused) return;
    if (e.altKey || e.metaKey) return; e.preventDefault(); if (e.repeat) return; keys[e.code] = true;
    if (e.code === 'Tab') board(false); if (e.code === 'KeyR') game.reload(me); if (e.code === 'KeyE') take(); if (/^Digit[1-5]$/.test(e.code)) game.swap(me, ORDER[e.code.at(-1) - 1]);
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Tab' && $('board').classList.contains('peek')) show($('board'), false); });
  const view = $('view'), turnBy = (dx, dy, k) => { if (!me?.alive || !playing()) return; k *= lookSpeed * camera.fov / baseFov; me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.5, 1.5); };
  document.addEventListener('mousemove', (e) => { if (!touch && playing() && (document.pointerLockElement || free) && Math.abs(e.movementX) < 400) turnBy(e.movementX, e.movementY, 0.0022); });
  view.addEventListener('mousedown', (e) => { if (touch || !playing()) return; if (!document.pointerLockElement) grab(false); if (e.button === 0) mouseFire = true; if (e.button === 2) mouseAim = true; });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouseFire = false; if (e.button === 2) mouseAim = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
  let wheelAt = 0; addEventListener('wheel', (e) => { if (!playing() || !me.alive) return; if (me.gun === 'sniper' && me.aim > 0.5) { zoom = clamp(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 2.5, 9); return; } if (performance.now() - wheelAt > 90 && Math.abs(e.deltaY) > 3) { wheelAt = performance.now(); game.cycle(me, e.deltaY > 0 ? 1 : -1); } }, { passive: true });
  const take = () => { if (me?.alive && !game.pickUp(me)) { const i = game.near(me); if (i) say(game.useless(me, i)); } };

  /* ---------- Thumbs ---------- */
  const T = { x: 0, y: 0, joy: null, look: null, fire: false, aim: false, duck: false, jump: false };
  const touchReset = () => { Object.assign(T, { x: 0, y: 0, joy: null, look: null, fire: false, aim: false, duck: false, jump: false }); mouseFire = mouseAim = false; $('joy').firstElementChild.style.transform = ''; $('joy').classList.remove('run'); $('t-aim').setAttribute('aria-pressed', false); $('t-duck').setAttribute('aria-pressed', false); };
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !touch) { setTouch(true); show($('touch'), inRound()); } }, true);
  const stage = $('stage'); stage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' || !playing()) return; stage.setPointerCapture(e.pointerId); const o = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (e.clientX < innerWidth * 0.42 && !T.joy) T.joy = o; else if (!T.look) T.look = o; });
  stage.addEventListener('pointermove', (e) => {
    if (T.joy?.id === e.pointerId) { const x = e.clientX - T.joy.x, y = e.clientY - T.joy.y, d = Math.hypot(x, y), k = Math.min(1, d / 46); T.x = d ? x / d * k : 0; T.y = d ? -y / d * k : 0; const r = Math.min(d, 40) / (d || 1); $('joy').firstElementChild.style.transform = `translate(${x * r}px,${y * r}px)`; T.run = d > 62; $('joy').classList.toggle('run', T.run); }
    if (T.look?.id === e.pointerId) { turnBy(e.clientX - T.look.x, e.clientY - T.look.y, 0.0062); T.look.x = e.clientX; T.look.y = e.clientY; }
  });
  const up = (e) => { if (T.joy?.id === e.pointerId) { T.joy = null; T.x = T.y = 0; T.run = false; $('joy').firstElementChild.style.transform = ''; $('joy').classList.remove('run'); } if (T.look?.id === e.pointerId) T.look = null; }; stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  const fireBtn = $('t-fire'); let slide = null; fireBtn.addEventListener('pointerdown', (e) => { fireBtn.setPointerCapture(e.pointerId); T.fire = true; slide = { x: e.clientX, y: e.clientY }; }); fireBtn.addEventListener('pointermove', (e) => { if (slide) { turnBy(e.clientX - slide.x, e.clientY - slide.y, 0.0062); slide = { x: e.clientX, y: e.clientY }; } }); for (const n of ['pointerup', 'pointercancel']) fireBtn.addEventListener(n, () => { T.fire = false; slide = null; });
  const flip = (id, k) => $(id).addEventListener('pointerdown', () => { T[k] = !T[k]; $(id).setAttribute('aria-pressed', T[k]); }); flip('t-aim', 'aim'); flip('t-duck', 'duck');
  $('t-jump').addEventListener('pointerdown', () => { T.jump = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('t-jump').addEventListener(n, () => { T.jump = false; });
  $('t-load').addEventListener('pointerdown', () => me?.alive && game.reload(me)); $('take').addEventListener('pointerdown', (e) => { e.preventDefault(); take(); });
  $('slots').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && me) game.swap(me, b.dataset.gun); });

  function readInput(dt) {
    if (!me) return; const i = me.input, on = playing() && me.alive; const k = (a, b) => (keys[a] || keys[b] ? 1 : 0);
    i.mx = on ? clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + T.x, -1, 1) : 0; i.mz = on ? clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + T.y, -1, 1) : 0;
    i.run = on && !!(keys.ShiftLeft || keys.ShiftRight || T.run); i.jump = on && !!(keys.Space || T.jump); i.crouch = on && !!(keys.KeyC || keys.ControlLeft || keys.ControlRight || T.duck); i.fire = on && (mouseFire || T.fire); i.aim = on && (mouseAim || T.aim); i.hold = touch;
    // A little help for thumbs: ease towards someone who is nearly in the middle of the screen.
    if (touch && on && (T.fire || T.aim)) { const eye = { x: me.x, y: me.y + eyes(me), z: me.z }; let best = null, off = 0.16; for (const q of game.players) { if (q.me || !q.alive) continue; const x = q.x - me.x, z = q.z - me.z, y = q.y + tall(q) * 0.65, dy = Math.atan2(-x, -z) - me.yaw, a = Math.atan2(Math.sin(dy), Math.cos(dy)), b = Math.atan2(y - eye.y, Math.hypot(x, z)) - me.pitch, o = Math.hypot(a, b); if (o < off && canSee(eye, { x: q.x, y, z: q.z })) { off = o; best = [a, b]; } } if (best) { const s = 1 - Math.exp(-dt * 7); me.yaw += best[0] * s; me.pitch += best[1] * s; } }
  }

  /* ---------- Drawing ---------- */
  let baseFov = 72, last = performance.now(), clock = 0, slow = 0, frames = 0, w = 0, h = 0;
  const size = () => { w = innerWidth; h = innerHeight; renderer.setSize(w, h, false); camera.aspect = handCam.aspect = w / h; baseFov = clamp(2 * Math.atan(Math.tan(0.49) / camera.aspect) * 180 / Math.PI, 72, 88); }; size(); addEventListener('resize', size);
  const target = new THREE.Vector3();
  function drawIntro() {
    const wide = w > 760 && h > 420 && (w > h || w > 1000) ? 1 : 0, sway = calm ? 0 : Math.sin(clock * 0.35) * 0.35; const o = place.stage; me3d.root.visible = true; me3d.root.position.set(o.x, o.y, o.z); me3d.root.rotation.y = 0.35 + sway * 0.4; me3d.blob.visible = true; me3d.shield.visible = false;
    camera.fov = wide ? 44 : 50; camera.position.set(o.x + 2 + sway, o.y + 1.5, o.z + 5.2); target.set(o.x + (wide ? 1.15 : h <= 420 ? 1.5 : 0.15), o.y + (wide || h <= 420 ? 1.05 : -0.1), o.z - 1.1); camera.lookAt(target);
  }
  /** The end: the top three on the podium, in front of the place they fought in. */
  const crown = (rows) => { winners = rows; overAt = clock; const o = place.stage; stand.position.set(o.x, o.y, o.z); stand.visible = true; for (const [p, a] of people) { const n = rows.indexOf(p); a.root.visible = n < 3; a.cheer = true; a.shield.visible = false; if (a.tag) a.tag.visible = n < 3; if (n > 2) continue; a.setGun(null); a.root.position.set(o.x + PODIUM[n][0], o.y + PODIUM[n][1], o.z); a.root.rotation.y = 0.1; a.blob.visible = true; a.blob.position.y = 0.02; } for (const { g } of props.values()) g.visible = false; if (rows[0].me) play.knock(); };
  function drawPodium(dt) {
    const o = place.stage, wide = w > 900 && w > h, sway = calm ? 0 : Math.sin(clock * 0.4) * 0.3; for (const [p, a] of people) if (a.root.visible) a.update(dt, 0, { still: calm, cheer: winners.indexOf(p) === 0 ? 1 : 0.55 });
    camera.fov = wide ? 40 : w > h ? 44 : 63; camera.position.set(o.x + 0.8 + sway, o.y + 2.1, o.z + 7.2); target.set(o.x + (wide ? 1.75 : w > h ? 2.7 : 0), o.y + (wide || w > h ? 1.35 : -0.6), o.z); camera.lookAt(target); $('scope').style.visibility = 'hidden'; $('ouch').style.opacity = 0;
    if (!calm && clock - overAt < 6 && Math.random() < dt * 40) fx.bit(o.x + (Math.random() - 0.5) * 5, o.y + 5, o.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0, (Math.random() - 0.5), 0.09 + Math.random() * 0.08, ['#3d72f5', '#7c55f7', '#ff7ab8', '#f58a3d', '#fffffd'][Math.floor(Math.random() * 5)], 2.4);
  }
  function drawEye(dt) {
    const g = GUNS[me.gun], a = me.aim * me.aim * (3 - 2 * me.aim), v = Math.hypot(me.vx, me.vz); eyeY += (me.y + eyes(me) - eyeY) * (me.ground ? 1 - Math.exp(-dt * 16) : 1); eyeY = clamp(eyeY, me.y + 0.5, me.y + eyes(me) + 0.4);
    kick *= Math.exp(-dt * 9); kickYaw *= Math.exp(-dt * 9); shake *= Math.exp(-dt * 6); dip *= Math.exp(-dt * 9); if (me.ground) bob += v * dt * 1.55; const sw = calm ? 0 : Math.min(1, v / 5) * (1 - a * 0.85);
    if (me.ground && v > 2 && bob - stepAt > Math.PI) { stepAt = bob; if (me.crouch < 0.5) play.step(); }
    camera.position.set(me.x, eyeY - dip + Math.abs(Math.sin(bob)) * 0.035 * sw, me.z); camera.rotation.set(me.pitch + kick + (Math.random() - 0.5) * shake * 0.05, me.yaw + kickYaw, (Math.random() - 0.5) * shake * 0.04);
    const z = mix(1, me.gun === 'sniper' ? zoom : g.zoom, a), wide = baseFov * (me.running && !calm ? 1.06 : 1); const want = 2 * Math.atan(Math.tan(wide * Math.PI / 360) / z) * 180 / Math.PI; camera.fov += (want - camera.fov) * (1 - Math.exp(-dt * 18));
    // Gun in hand: swings with steps, slides back when fired, dips to reload.
    const scoped = me.gun === 'sniper' && me.aim > 0.8, narrow = clamp(camera.aspect / 1.5, 0.5, 1); drawn = Math.min(1, drawn + dt * 4); const re = me.reload ? Math.sin(Math.PI * clamp(1 - me.reload / g.reload, 0, 1)) : 0, low = 1 - drawn;
    for (const k of ORDER) held[k].visible = k === me.gun; grip.visible = !scoped;
    const big = me.gun === 'rocket'; grip.position.set(mix(0.24 * narrow, 0, a) + Math.cos(bob) * 0.012 * sw, mix(big ? -0.27 : -0.22, big ? -0.24 : -0.135, a) - Math.abs(Math.sin(bob)) * 0.014 * sw - low * 0.3 - re * 0.13, mix(big ? -1.02 : -0.66, big ? -0.6 : -0.5, a) + kick * 1.7); grip.rotation.set(kick * 2.2 - low * 0.8 - re * 0.7, mix(0.07, 0, a) + re * 0.25, re * 0.35 - (me.running ? 0.12 : 0));
    flashT -= dt; flash.visible = flashT > 0 && !!g.pellets; if (flash.visible) { flash.position.set(...MUZZLE[me.gun]); flash.scale.setScalar(0.8 + Math.random() * 0.8); }
    const px = Math.tan(game.spread(me)) / Math.tan(camera.fov * Math.PI / 360) * h / 2; $('cross').style.setProperty('--g', `${clamp(px, 3, 120).toFixed(1)}px`); $('cross').classList.toggle('scoped', scoped); $('scope').style.visibility = scoped ? 'visible' : 'hidden'; if (scoped) $('scope').dataset.zoom = `${zoom.toFixed(1)}×`;
    const f = facing(me), far = castMap(me.x, eyeY, me.z, f.x, f.y, f.z, 60); $('cross').classList.toggle('on', game.players.some((q) => !q.me && q.alive && (() => { const x = q.x - me.x, y = q.y + tall(q) * 0.6 - eyeY, z2 = q.z - me.z, d = x * f.x + y * f.y + z2 * f.z; return d > 0 && d < far + 0.5 && Math.hypot(x - f.x * d, z2 - f.z * d) < 0.4 && Math.abs(y - f.y * d) < tall(q) * 0.6; })()));
  }
  /** Leaves and the score sign don't stop shots or people, so the knocked-out camera has to keep out of them itself. */
  const LEAVES = { tree: [3.9, 2.7], palm: [4.3, 2.8], bigtree: [7.6, 5.4], parasol: [2.8, 1.9] }, inLeaves = (x, y, z) => (z < place.board.z + 0.7 && Math.abs(x - place.board.x) < place.board.w / 2 + 0.6) || things.some((t) => { const l = LEAVES[t.look], s = t.s ?? 1; return l && Math.hypot(x - t.x, y - l[0] * s, z - t.z) < l[1] * s; });
  function drawOut(dt) {
    const c = deathCam ?? { x: me.x, y: me.y, z: me.z, a: 0 }; const by = me.by && me.by !== me && me.by.alive ? me.by : null; const a = by ? Math.atan2(c.x - by.x, c.z - by.z) : c.a + clock * 0.2, dx = Math.sin(a), dz = Math.cos(a); let t = Math.max(0.3, castMap(c.x, c.y + 1.4, c.z, dx * 0.86, 0.5, dz * 0.86, 4.2) - 0.35); while (t > 0.5 && inLeaves(c.x + dx * 0.86 * t, c.y + 1.4 + 0.5 * t, c.z + dz * 0.86 * t)) t -= 0.2; const k = calm ? 1 : 1 - Math.exp(-dt * 5);
    camera.position.lerp(target.set(c.x + dx * 0.86 * t, c.y + 1.4 + 0.5 * t, c.z + dz * 0.86 * t), k); camera.fov += (baseFov - camera.fov) * 0.2; const lx = (by ? by.x : c.x) - camera.position.x, ly = (by ? by.y + 1.2 : c.y + 0.6) - camera.position.y, lz = (by ? by.z : c.z) - camera.position.z, yaw = Math.atan2(-lx, -lz), d = Math.atan2(Math.sin(yaw - camera.rotation.y), Math.cos(yaw - camera.rotation.y)); camera.rotation.set(mix(camera.rotation.x, Math.atan2(ly, Math.hypot(lx, lz)), k), camera.rotation.y + d * k, 0); $('scope').style.visibility = 'hidden';
  }
  const rockets = Array.from({ length: 8 }, () => { const g = new THREE.Group(), m = new THREE.Mesh(paint(new THREE.CapsuleGeometry(0.09, 0.32, 4, 12).rotateX(Math.PI / 2), '#d4479c'), vivid), fl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffc37a' })); fl.position.z = -0.3; fl.scale.z = 2; g.add(m, fl); g.visible = false; scene.add(g); return g; });
  function drawPeople(dt) {
    for (const [p, a] of people) {
      a.root.visible = p.alive && !p.me; if (!a.root.visible) continue; a.root.position.set(p.x, p.y, p.z); a.root.rotation.y = p.yaw + Math.PI; a.setGun(p.gun); a.update(dt, Math.hypot(p.vx, p.vz), { pitch: p.pitch, crouch: p.crouch, air: !p.ground, still: calm }); a.shield.visible = p.safe > 0; a.blob.position.y = 0.03; a.blob.visible = p.ground;
      if (a.tag) a.tag.visible = Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 34;
    }
    rockets.forEach((g, i) => { const r = game.rockets[i]; g.visible = !!r; if (r) { g.position.set(r.x, r.y, r.z); g.lookAt(r.x + r.dx, r.y + r.dy, r.z + r.dz); if (!calm) fx.bit(r.x - r.dx * 0.4, r.y - r.dy * 0.4, r.z - r.dz * 0.4, 0, 0.6, 0, 0.1, '#f9f3e4', 0.35); } });
    for (const [i, p] of props) { p.g.visible = i.ready; if (!i.ready) continue; if (!calm) { p.spin.rotation.y = clock * 1.3 + i.x; p.spin.position.y = 0.62 + Math.sin(clock * 2 + i.z) * 0.05; } p.spin.visible = !(i.until && i.until - game.t < 4 && Math.sin(game.t * 9) > 0.3 && !calm); }
  }
  let shownGun = '', warned = false;
  function drawHud(dt) {
    const g = GUNS[me.gun], a = me.guns[me.gun], hp = Math.ceil(me.hp), left = Math.ceil(game.left);
    $('hp').firstElementChild.style.transform = `scaleX(${me.hp / 100})`; put($('hp-n'), String(hp)); $('hp').setAttribute('aria-valuenow', hp); $('hp').parentNode.classList.toggle('is-low', hp <= 35); $('st').firstElementChild.style.transform = `scaleX(${me.stam / 100})`; $('st').setAttribute('aria-valuenow', Math.round(me.stam)); $('st').parentNode.classList.toggle('is-tired', me.tired);
    put($('clock'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`); $('clock').classList.toggle('is-late', left <= 30); put($('place'), `${rank()} · ${me.score} knock-out${me.score === 1 ? '' : 's'}`); if (warned !== (left <= 60)) { warned = left <= 60; if (warned && left > 50 && game.state === 'play') { say('One minute left'); play.count(true); } }
    put($('gun-name'), me.reload ? 'Reloading' : g.name); put($('mag'), String(a.mag)); put($('spare'), a.spare === Infinity ? '/ ∞' : `/ ${a.spare}`); $('ammo').classList.toggle('is-dry', a.mag <= g.mag * 0.2);
    const have = me.gun + ORDER.filter((k) => me.guns[k]).join(); if (have !== shownGun) { shownGun = have; for (const b of $('slots').children) { b.disabled = !me.guns[b.dataset.gun]; b.setAttribute('aria-pressed', b.dataset.gun === me.gun); } }
    const i = me.alive && game.state === 'play' ? game.near(me) : null; show($('take'), !!i); if (i) { const no = game.useless(me, i), text = no || (i.kind === 'gun' ? (me.guns[i.gun] ? `${GUNS[i.gun].name} ammo` : GUNS[i.gun].name) : i.kind === 'health' ? 'Health' : 'Ammo'); if ($('take').dataset.t !== text) { $('take').dataset.t = text; $('take').className = no ? 'no' : ''; $('take').innerHTML = no ? text : `<kbd>${touch ? 'Take' : 'E'}</kbd>${text}`; } }
    if ((sayT -= dt) <= 0) put($('msg'), ''); mark = Math.max(0, mark - dt * 5); $('mark').style.opacity = mark; ouch = Math.max(0, ouch - dt * 1.4); $('ouch').style.opacity = me.alive ? Math.max(ouch, me.hp < 35 ? 0.28 : 0) * (calm ? 0.6 : 1) : 0; show($('cross'), me.alive);
    for (const q of [...hits]) { q.life -= dt * 1.1; if (q.life <= 0 || !me.alive) { q.i.remove(); hits.splice(hits.indexOf(q), 1); continue; } const ang = Math.atan2(q.by.x - me.x, -(q.by.z - me.z)) + me.yaw; q.i.style.transform = `rotate(${ang}rad) translateY(-${Math.min(150, h * 0.24)}px)`; q.i.style.opacity = q.life; }
    if (!$('board').hidden && $('board').classList.contains('peek')) { const s = game.ranking().map((p) => p.score + '-' + p.outs).join(); if ($('board').dataset.s !== s) { $('board').dataset.s = s; board(false); } }
  }
  /** Moves everything on, in steps small enough that nobody can pass through a wall. */
  const advance = (dt) => { readInput(dt); for (let left = dt; left > 1e-6;) { const s = Math.min(left, 1 / 60); for (const b of bots) b.update(s); game.step(s); left -= s; } };
  function frame(now) {
    requestAnimationFrame(frame); const real = (now - last) / 1000; last = now; let dt = clamp(real, 0, 0.1); if (paused) dt = 0; clock += dt;
    // Drop the resolution a little if this computer is struggling.
    if (dt && !document.hidden) { slow += real > 0.024 ? 1 : 0; if (++frames >= 90) { if (slow > 45 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.8); renderer.setPixelRatio(ratio); size(); } slow = frames = 0; } }
    if (dt && me) advance(game.state === 'over' && !calm ? dt * 0.3 : dt);
    if (!me) { drawIntro(); me3d.update(dt, 0, { still: calm }); } else if (winners) drawPodium(dt); else { if (me.alive) drawEye(dt || 1e-4); else drawOut(dt); drawPeople(dt); drawHud(dt); }
    if (!calm) world.clouds.rotation.y = clock * 0.006; fx.update(dt); camera.updateProjectionMatrix(); renderer.setClearColor('#cfe9fb', 1); renderer.clear(); renderer.render(scene, camera);
    if (me?.alive && !winners) { handCam.updateProjectionMatrix(); renderer.clearDepth(); renderer.render(hand, handCam); }
  }
  const idle = () => { if (!me) screen.draw(PEOPLE.map((p) => ({ name: p.name, score: 0 }))); }; idle(); Promise.all(['600 84px Fraunces', '600 42px Figtree'].map((f) => document.fonts.load(f))).then(idle);
  requestAnimationFrame(frame);
  window.arena = { game, get me() { return me; }, get bots() { return bots; }, advance, renderer, camera, SPEED }; // for testing from the console
}
