// The fixed building, the grounds and the Laser Yard. Units are roughly metres; +z is the front of the building.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, BUILDING, COVERS, DESK, ROOMS, spaceAt, START } from '@/lib/office-live/layout.mjs';
import { Nav } from './nav.js';

const C = {
  cream: '#f3eee2', wall: '#efe8f7', wallOut: '#8478cf', cap: '#fbf8ff', wood: '#c99b6d', woodDark: '#8d6847', dark: '#2b2836', metal: '#6d6a80',
  grass: '#41615f', path: '#8b82a8', leaf: '#5fae8c', leaf2: '#7cc6a0', leaf3: '#9085d6', pot: '#f4efe2', lav: '#b3a8ff', violet: '#7c55f7',
  blue: '#3d72f5', pink: '#d4479c', orange: '#f58a3d', glow: '#ffd2a1',
};
export const WALL_H = 2.3;
const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); g.clearGroups?.();
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const place = (g, x, y, z, ry = 0) => { if (ry) g.rotateY(ry); return g.translate(x, y, z); };
/** Rounded box standing on y (its base), like most things here. */
const box = (w, h, d, color, x = 0, y = 0, z = 0, r = 0.07, ry = 0) => place(paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), color), x, y + h / 2, z, ry);
const cyl = (rt, rb, h, color, x = 0, y = 0, z = 0, seg = 20) => place(paint(new THREE.CylinderGeometry(rt, rb, h, seg), color), x, y + h / 2, z);
const ball = (r, color, x = 0, y = 0, z = 0, sy = 1) => { const g = new THREE.IcosahedronGeometry(r, 3); g.scale(1, sy, 1); return place(paint(g, color), x, y, z); };
const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
const glowing = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const mesh = (list, mat = solid, cast = true) => { const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = cast; m.receiveShadow = true; return m; };

export function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { cv, draw };
  t.redraw = () => { const g = cv.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; };
  return t;
}
function plane(w, h, tex, opts = {}) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, ...opts }));
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

/** Shortens text to fit a width, with an ellipsis. */
function fit(c, text, width) {
  if (c.measureText(text).width <= width) return text;
  let short = text; while (short && c.measureText(`${short}…`).width > width) short = short.slice(0, -1);
  return `${short.trimEnd()}…`;
}

/**
 * `nameOf(room)`: the owner's first name, or '' for a free room. `dayOf(room)`: { tasks, next } for its board.
 * `fonts`: { head, body }, the site's own font families, for the text drawn on signs.
 */
export function buildWorld(scene, { nameOf, dayOf, fonts }) {
  const people = ROOMS;
  const nav = new Nav({ x0: -21, z0: -8.6, x1: 44, z1: 20 });
  const inside = [], outside = [], lights = [], outLights = [];
  const walls = [], doors = {}, boards = {}, screens = {}, signs = {}, rooms = {};
  const T = 0.2;

  // ---- Walls. Each run is its own mesh, so the ones in front of you can sink out of the way. ----
  function wall(x0, z0, x1, z1, { out = '', windows = [] } = {}) {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = alongX ? x1 - x0 : z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const g = new THREE.BoxGeometry(alongX ? len : T, WALL_H, alongX ? T : len); g.translate(0, WALL_H / 2, 0);
    const body = paint(g, C.wall), pos = body.attributes.normal, col = body.attributes.color, o = new THREE.Color(C.wallOut), cap = new THREE.Color(C.cap);
    const face = { n: [2, -1], s: [2, 1], w: [0, -1], e: [0, 1] }[out];
    for (let i = 0; i < pos.count; i++) {
      const v = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      if (v[1] > 0.9) col.setXYZ(i, cap.r, cap.g, cap.b); else if (face && v[face[0]] * face[1] > 0.9) col.setXYZ(i, o.r, o.g, o.b);
    }
    const group = new THREE.Group(); group.position.set(cx, 0, cz); group.add(mesh([body]));
    if (windows.length) {
      const panes = windows.map((at) => { const p = at - (alongX ? cx : cz); return alongX ? box(1.7, 1, T + 0.05, C.glow, p, 0.85, 0, 0.12) : box(T + 0.05, 1, 1.7, C.glow, 0, 0.85, p, 0.12); });
      const frames = windows.map((at) => { const p = at - (alongX ? cx : cz); return alongX ? box(0.07, 1, T + 0.1, C.cap, p, 0.85, 0, 0.02) : box(T + 0.1, 1, 0.07, C.cap, 0, 0.85, p, 0.02); });
      group.add(mesh(panes, glowing, false), mesh(frames, solid, false));
    }
    scene.add(group);
    const b = nav.add(x0 - (alongX ? 0 : T / 2), z0 - (alongX ? T / 2 : 0), x1 + (alongX ? 0 : T / 2), z1 + (alongX ? T / 2 : 0));
    walls.push({ group, box: b, cur: 1 });
  }

  // ---- Interactive door: a hinged panel with a name plate and a small status lamp. ----
  function door(person, x, z, into) {
    const w = 1.4, g = new THREE.Group(); g.position.set(x, 0, z);
    g.add(mesh([box(0.12, WALL_H, 0.28, C.cap, -w / 2 - 0.02, 0, 0, 0.03), box(0.12, WALL_H, 0.28, C.cap, w / 2 + 0.02, 0, 0, 0.03), box(w + 0.16, 0.2, 0.28, C.cap, 0, WALL_H - 0.2, 0, 0.03)]));
    const hinge = new THREE.Group(); hinge.position.set(-w / 2 + 0.06, 0, 0); g.add(hinge);
    hinge.add(mesh([box(w - 0.14, 2.04, 0.1, person.accent, (w - 0.14) / 2, 0.02, 0, 0.04), box(0.1, 0.1, 0.24, C.dark, w - 0.34, 1, 0, 0.04)]));
    const plate = canvasTexture(256, 96, (c, W, H) => { c.fillStyle = '#1c1c1c'; rr(c, 4, 4, W - 8, H - 8, 26); c.fill(); c.fillStyle = '#fffffd'; c.font = `600 50px ${fonts.head}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nameOf(person.id) || 'Free', W / 2, H / 2 + 2, W - 40); });
    for (const s of [1, -1]) { const p = plane(0.9, 0.34, plate); p.position.set((w - 0.14) / 2, 1.5, s * 0.056); if (s < 0) p.rotation.y = Math.PI; hinge.add(p); }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshBasicMaterial({ color: '#9fe6b8', toneMapped: false })); lamp.position.set(0, WALL_H + 0.1, 0); g.add(lamp);
    scene.add(g);
    const b = { x0: x - w / 2, z0: z - 0.14, x1: x + w / 2, z1: z + 0.14 };
    const d = { person, x, z, into, box: b, group: g, hinge, lamp, open: 0, want: false, shake: 0, permitted: false, pass: () => false, cur: 1, outer: { x, z: z - into * 0.95 }, inner: { x, z: z + into * 1 } };
    nav.addDoor(b, () => d.open > 0.55 && d.pass()); doors[person.id] = d; walls.push(d);
    const mat = canvasTexture(384, 200, (c, W, H) => { c.fillStyle = person.accent; rr(c, 4, 4, W - 8, H - 8, 44); c.fill(); c.strokeStyle = 'rgba(28,28,28,.35)'; c.lineWidth = 5; rr(c, 18, 18, W - 36, H - 36, 32); c.stroke(); c.fillStyle = '#1c1c1c'; c.font = `600 84px ${fonts.head}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nameOf(person.id) || 'Free', W / 2, H / 2 + 6, W - 60); });
    signs[person.id] = [plate, mat];
    const m = plane(1.5, 0.78, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.045, z - into * 0.72); scene.add(m);
  }

  const plant = (l, x, z, s = 1, tint = C.leaf) => { l.push(cyl(0.24 * s, 0.18 * s, 0.4 * s, C.pot, x, 0, z), ball(0.36 * s, tint, x, 0.75 * s, z, 1.15), ball(0.24 * s, C.leaf2, x + 0.2 * s, 0.98 * s, z + 0.1 * s), ball(0.22 * s, C.leaf2, x - 0.2 * s, 0.92 * s, z - 0.06 * s)); nav.add(x - 0.24 * s, z - 0.24 * s, x + 0.24 * s, z + 0.24 * s); };
  const chair = (l, x, z, ry, color) => { const p = [box(0.62, 0.14, 0.58, color, 0, 0.42, 0, 0.06), box(0.6, 0.62, 0.14, color, 0, 0.55, -0.3, 0.06), cyl(0.05, 0.05, 0.36, C.metal, 0, 0.08, 0, 10), cyl(0.28, 0.3, 0.06, C.metal, 0, 0.02, 0, 16)]; for (const g of p) l.push(place(g, x, 0, z, ry)); };

  // ---- Offices ----
  function office(person, x0, back, doorSide) {
    const a = person.accent, cx = x0 + 2.7, x1 = x0 + 7, front = back + (back < 0 ? 6.5 : 7), l = inside;
    l.push(box(6.96, 0.04, front - back - 0.04, mix(a, C.cream, 0.62), x0 + 3.5, 0, (back + front) / 2, 0.01));
    l.push(box(3.9, 0.03, 2.9, mix(a, '#6a5bb5', 0.25), cx, 0.035, back + 2.75, 0.01), box(3.5, 0.03, 2.5, mix(a, C.cream, 0.25), cx, 0.045, back + 2.75, 0.01));
    // desk, screen, mug, lamp
    const dz = back + 3;
    l.push(box(2.3, 0.1, 0.95, C.wood, cx, 0.72, dz, 0.05), box(0.12, 0.72, 0.8, C.woodDark, cx - 1, 0, dz, 0.03), box(0.12, 0.72, 0.8, C.woodDark, cx + 1, 0, dz, 0.03));
    l.push(box(0.82, 0.5, 0.06, C.dark, cx + 0.42, 0.92, dz + 0.12, 0.04), box(0.1, 0.2, 0.08, C.dark, cx + 0.42, 0.8, dz + 0.14, 0.02), box(0.36, 0.03, 0.2, C.dark, cx + 0.42, 0.82, dz + 0.12, 0.01));
    l.push(box(0.5, 0.03, 0.18, C.cap, cx + 0.42, 0.82, dz - 0.22, 0.01), cyl(0.07, 0.06, 0.15, a, cx - 0.3, 0.82, dz - 0.1, 14), box(0.34, 0.05, 0.44, C.cream, cx - 0.72, 0.82, dz + 0.05, 0.02));
    l.push(cyl(0.12, 0.14, 0.04, C.metal, cx - 0.95, 0.82, dz + 0.3), cyl(0.02, 0.02, 0.4, C.metal, cx - 0.95, 0.84, dz + 0.3, 8)); lights.push(cyl(0.08, 0.17, 0.18, C.glow, cx - 0.95, 1.2, dz + 0.3));
    nav.add(cx - 1.15, dz - 0.48, cx + 1.15, dz + 0.48);
    chair(l, cx, back + 2.05, 0, mix(a, '#6a5bb5', 0.45)); nav.add(cx - 0.32, back + 1.72, cx + 0.32, back + 2.3);
    // visitor stool, shelf, plant
    l.push(cyl(0.3, 0.26, 0.42, mix(a, C.violet, 0.4), cx, 0, dz + 1.25, 24));
    const sx = x0 + 0.42, sz = back + 4.3;
    l.push(box(0.5, 1.5, 1.6, C.woodDark, sx, 0, sz, 0.05)); for (let k = 0; k < 3; k++) { l.push(box(0.44, 0.38, 1.44, mix(C.woodDark, '#000000', 0.25), sx + 0.05, 0.1 + k * 0.47, sz, 0.02)); for (let b = 0; b < 6; b++) l.push(box(0.26, 0.24 + ((b * 7 + k * 3) % 4) * 0.03, 0.13, [a, C.lav, C.cream, C.orange, C.blue, C.pink][(b + k * 2) % 6], sx + 0.12, 0.11 + k * 0.47, sz - 0.56 + b * 0.2, 0.02)); }
    nav.add(sx - 0.25, sz - 0.8, sx + 0.25, sz + 0.8);
    plant(l, x1 - 0.55, back + (back < 0 ? 0.6 : 6.3), 1, back < 0 ? C.leaf : C.leaf3);
    // one thing that says whose room it is
    const tx = x0 + 6.25, tz = back + 3.1;
    if (person.treat === 'globe') { l.push(cyl(0.3, 0.34, 0.5, C.woodDark, tx, 0, tz), cyl(0.04, 0.04, 0.2, C.metal, tx, 0.5, tz, 8), ball(0.36, C.blue, tx, 1.02, tz), ball(0.2, C.leaf2, tx + 0.17, 1.12, tz + 0.12), ball(0.18, C.leaf2, tx - 0.16, 0.94, tz + 0.18)); }
    if (person.treat === 'trophy') { l.push(box(0.7, 0.9, 0.6, C.cream, tx, 0, tz), cyl(0.12, 0.16, 0.08, C.woodDark, tx, 0.9, tz), cyl(0.03, 0.03, 0.14, '#ffc861', tx, 0.98, tz, 8), cyl(0.22, 0.1, 0.32, '#ffc861', tx, 1.1, tz)); }
    if (person.treat === 'football') { l.push(cyl(0.34, 0.36, 0.1, C.leaf, tx, 0, tz), ball(0.28, '#ffffff', tx, 0.36, tz)); for (const [u, v, w] of [[0, 0.24, 0.13], [0.22, 0.05, 0.13], [-0.2, 0.02, 0.16], [0.03, -0.14, 0.2]]) l.push(ball(0.075, C.dark, tx + u, 0.36 + v, tz + w)); }
    if (person.treat === 'servers') { l.push(box(0.8, 1.7, 0.7, C.dark, tx, 0, tz, 0.06)); for (let k = 0; k < 7; k++) { l.push(box(0.68, 0.15, 0.04, '#454156', tx, 0.18 + k * 0.21, tz + 0.35, 0.02)); lights.push(box(0.06, 0.05, 0.02, ['#7dffb0', '#8fd3e8', '#ffb38a'][k % 3], tx - 0.24, 0.23 + k * 0.21, tz + 0.38, 0.01), box(0.06, 0.05, 0.02, '#7dffb0', tx - 0.12, 0.23 + k * 0.21, tz + 0.38, 0.01)); } }
    if (person.treat === 'arcade') { l.push(box(0.85, 1.7, 0.7, C.violet, tx, 0, tz, 0.08), box(0.85, 0.12, 0.4, C.pink, tx, 0.8, tz + 0.4, 0.05), ball(0.06, C.orange, tx - 0.2, 0.99, tz + 0.42), ball(0.04, C.blue, tx + 0.12, 0.93, tz + 0.45), ball(0.04, '#ffffff', tx + 0.25, 0.93, tz + 0.45)); lights.push(box(0.64, 0.5, 0.03, '#a8e6ff', tx, 1.02, tz + 0.35, 0.04), box(0.7, 0.16, 0.03, '#ffb3dc', tx, 1.52, tz + 0.35, 0.03)); }
    nav.add(tx - 0.42, tz - 0.36, tx + 0.42, tz + 0.36);
    // to-do board on the back wall
    const W = 1120, H = 600, tex = canvasTexture(W, H, (c) => {
      c.fillStyle = '#fffffd'; rr(c, 0, 0, W, H, 44); c.fill(); c.fillStyle = a; rr(c, 0, 0, W, 128, [44, 44, 0, 0]); c.fill();
      c.fillStyle = '#1c1c1c'; c.textBaseline = 'middle'; c.font = `600 74px ${fonts.head}`; const who = nameOf(person.id), day = dayOf(person.id); c.fillText(fit(c, who ? `${who}: ${day.next && day.tasks.length ? 'next up' : 'today'}` : 'Free room', W - 84), 42, 68);
      const list = day.tasks; c.font = `600 54px ${fonts.body}`; if (who && !list.length) { c.fillStyle = '#6b6878'; c.fillText('Nothing due today', 44, 192); }
      list.slice(0, 4).forEach((t, i) => { const y = 190 + i * 104; c.lineWidth = 7; c.strokeStyle = '#7c55f7'; rr(c, 44, y - 27, 54, 54, 14); if (t.done) { c.fillStyle = '#7c55f7'; c.fill(); } c.stroke(); if (t.done) { c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(57, y + 1); c.lineTo(68, y + 12); c.lineTo(86, y - 11); c.stroke(); } c.fillStyle = t.done ? '#8a8794' : '#1c1c1c'; c.fillText(fit(c, t.title, W - 170), 124, y + 2); });
    });
    const b = plane(3.35, 1.8, tex); b.position.set(cx, 1.28, back + 0.13);
    l.push(box(3.5, 1.94, 0.05, C.dark, cx, 0.31, back + 0.09, 0.05)); scene.add(b); boards[person.id] = tex; b.userData.view = 'board'; const mon = plane(0.76, 0.42, tex); mon.position.set(cx + 0.42, 1.17, dz + 0.085); mon.rotation.y = Math.PI; mon.userData.view = 'board'; scene.add(mon); screens[person.id] = [b, mon];
    rooms[person.id] = person;
  }

  people.slice(0, 4).forEach((p, i) => office(p, -14 + i * 7, -8.5, 's'));
  office(people[4], -14, 1.5, 'n');

  // Outer walls
  for (let i = 0; i < 4; i++) wall(-14 + i * 7, -8.5, -7 + i * 7, -8.5, { out: 'n' });
  wall(-14, -8.5, -14, -2, { out: 'w', windows: [-5.2] }); wall(14, -8.5, 14, -2, { out: 'e', windows: [-3.4] });
  wall(-14, -2, -14, 1.5, { out: 'w', windows: [-0.25] }); wall(14, -2, 14, 1.5, { out: 'e' });
  wall(-14, 1.5, -14, 8.5, { out: 'w', windows: [3.6] }); wall(14, 1.5, 14, 8.5, { out: 'e', windows: [3.4, 6.4] });
  wall(-14, 8.5, -7, 8.5, { out: 's', windows: [-12.2, -9] }); wall(-7, 8.5, -3.7, 8.5, { out: 's', windows: [-5.4] });
  wall(-1.3, 8.5, 2, 8.5, { out: 's', windows: [0.4] }); wall(2, 8.5, 8, 8.5, { out: 's', windows: [3.8, 6.4] }); wall(8, 8.5, 14, 8.5, { out: 's', windows: [9.2, 11.8] });
  // Inner walls
  for (const x of [-7, 0, 7]) wall(x, -8.4, x, -2);
  for (let i = 0; i < 4; i++) { const x = -14 + i * 7; wall(x, -2, x + 4.5, -2); wall(x + 5.9, -2, x + 7, -2); door(people[i], x + 5.2, -2, -1); }
  wall(-14, 1.5, -9.5, 1.5); wall(-8.1, 1.5, -7, 1.5); door(people[4], -8.8, 1.5, 1);
  wall(-7, 1.5, -7, 8.4); wall(2, 1.5, 2, 8.4); wall(2, 1.5, 2.9, 1.5); wall(5.1, 1.5, 14, 1.5);

  // Corridor and lobby
  inside.push(box(27.96, 0.04, 3.52, '#ddd4ee', 0, 0, -0.25, 0.01), box(8.96, 0.04, 6.98, '#ddd4ee', -2.5, 0, 5, 0.01), box(24, 0.02, 0.9, '#b9aee0', 0, 0.03, -0.3, 0.01));
  const logoRug = canvasTexture(512, 512, (c) => { c.fillStyle = '#6a5bb5'; rr(c, 6, 6, 500, 500, 120); c.fill(); c.strokeStyle = '#cec1eb'; c.lineWidth = 8; rr(c, 30, 30, 452, 452, 100); c.stroke(); const s = 104; for (const [x, y, k, r] of [[126, 138, '#C9C0FF', -0.08], [246, 138, '#B3A8FF', 0.03], [186, 258, '#9C8CFF', 0.02], [306, 258, '#8B74FA', 0.06], [246, 376, '#7C55F7', -0.05]]) { c.save(); c.translate(x, y); c.rotate(r); c.fillStyle = k; rr(c, -s / 2, -s / 2, s, s, 30); c.fill(); c.restore(); } c.fillStyle = '#E8E3FF'; c.beginPath(); c.moveTo(330, 150); c.quadraticCurveTo(330, 70, 410, 70); c.quadraticCurveTo(414, 150, 330, 150); c.fill(); });
  const rug = plane(3, 3, logoRug); rug.rotation.x = -Math.PI / 2; rug.position.set(-2.5, 0.05, 4.6); scene.add(rug);
  // reception desk, with room behind it for the receptionist
  inside.push(box(3, 1.02, 0.62, C.violet, DESK.x, 0, DESK.z, 0.1), box(3.16, 0.09, 0.8, C.cream, DESK.x, 1.02, DESK.z, 0.04), box(0.56, 0.36, 0.05, C.dark, DESK.x - 0.85, 1.16, DESK.z - 0.08, 0.03), box(0.3, 0.04, 0.2, C.dark, DESK.x - 0.85, 1.11, DESK.z - 0.08, 0.01), box(0.36, 0.05, 0.26, C.lav, DESK.x + 0.3, 1.11, DESK.z, 0.01, 0.2), cyl(0.09, 0.07, 0.16, C.orange, DESK.x + 0.8, 1.11, DESK.z - 0.05, 14), cyl(0.1, 0.08, 0.14, C.pot, DESK.x + 1.25, 1.11, DESK.z, 14), ball(0.17, C.leaf2, DESK.x + 1.25, 1.36, DESK.z));
  nav.add(DESK.x - 1.55, DESK.z - 0.36, DESK.x + 1.55, DESK.z + 0.4); nav.add(DESK.person.x - 0.3, DESK.person.z - 0.25, DESK.person.x + 0.3, DESK.person.z + 0.3);
  const front = plane(2.5, 0.56, canvasTexture(1000, 224, (c) => { c.fillStyle = '#fffffd'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 150px ${fonts.head}`; c.fillText('Reception', 500, 118); })); front.position.set(DESK.x, 0.54, DESK.z + 0.32); scene.add(front);
  // sofa
  inside.push(box(0.9, 0.42, 2.5, C.violet, 1.35, 0, 5.2, 0.12), box(0.3, 0.85, 2.5, '#6a44e0', 1.72, 0, 5.2, 0.12), box(0.9, 0.6, 0.3, '#6a44e0', 1.35, 0, 3.95, 0.1), box(0.9, 0.6, 0.3, '#6a44e0', 1.35, 0, 6.45, 0.1), box(0.2, 0.36, 0.5, C.orange, 1.42, 0.42, 4.5, 0.09), box(0.2, 0.36, 0.5, C.lav, 1.42, 0.42, 5.9, 0.09)); nav.add(0.88, 3.8, 1.9, 6.6);
  // coffee bar
  inside.push(box(0.8, 1, 2.8, C.cream, -6.45, 0, 4.6, 0.08), box(0.9, 0.08, 2.9, C.woodDark, -6.45, 1, 4.6, 0.04), box(0.5, 0.6, 0.6, C.dark, -6.5, 1.08, 4, 0.08), box(0.3, 0.08, 0.36, C.metal, -6.3, 1.1, 4, 0.03), cyl(0.1, 0.08, 0.18, C.orange, -6.35, 1.08, 4.75, 14), cyl(0.1, 0.08, 0.18, C.lav, -6.3, 1.08, 5.1, 14), cyl(0.1, 0.08, 0.18, C.pink, -6.45, 1.08, 5.4, 14)); lights.push(box(0.03, 0.08, 0.3, '#ffb38a', -6.24, 1.5, 4, 0.01)); nav.add(-6.9, 3.15, -6, 6.05);
  plant(inside, -6.4, 7.7, 1.25); plant(inside, 1.35, 7.7, 1.25, C.leaf3); plant(inside, 13.4, -1.5, 0.9); plant(inside, -13.4, 1, 0.9, C.leaf3);

  // Meeting room
  inside.push(box(11.96, 0.04, 6.96, '#c9d8f2', 8, 0, 5, 0.01), box(7.2, 0.03, 4.6, '#4c5fae', 8.4, 0.035, 5.35, 0.01), box(6.8, 0.03, 4.2, '#a9bdf0', 8.4, 0.045, 5.35, 0.01));
  inside.push(box(4.4, 0.12, 1.7, C.wood, 8.4, 0.72, 5.3, 0.06), box(0.3, 0.72, 1, C.woodDark, 7, 0, 5.3, 0.06), box(0.3, 0.72, 1, C.woodDark, 9.8, 0, 5.3, 0.06), box(0.5, 0.04, 0.34, C.cream, 7.4, 0.84, 5.6, 0.01, 0.2), box(0.5, 0.04, 0.34, C.cream, 9.2, 0.84, 5, 0.01, -0.3), cyl(0.12, 0.1, 0.22, C.lav, 8.4, 0.84, 5.3)); nav.add(6.2, 4.45, 10.6, 6.15);
  const seats = [[7.2, 4, 0], [8.4, 4, 0], [9.6, 4, 0], [5.7, 5.3, Math.PI / 2], [11.1, 5.3, -Math.PI / 2], [8.4, 6.6, Math.PI]].map(([x, z, rot]) => ({ x, z, rot, stand: { x: x + Math.sin(rot) * -0.75, z: z + Math.cos(rot) * -0.75 } }));
  for (const s of seats) chair(inside, s.x, s.z, s.rot, '#8b74fa');
  const screen = canvasTexture(1024, 460, (c, W, H) => { const g = c.createLinearGradient(0, 0, W, H * 0.4); g.addColorStop(0, '#3d72f5'); g.addColorStop(0.36, '#7c55f7'); g.addColorStop(0.72, '#d4479c'); g.addColorStop(1, '#f58a3d'); c.fillStyle = g; rr(c, 0, 0, W, H, 40); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 118px ${fonts.head}`; c.fillText('Team meeting', W / 2, H / 2 - 36); c.font = `600 48px ${fonts.body}`; c.fillText('Everyone is welcome', W / 2, H / 2 + 72); });
  const sc = plane(3.5, 1.57, screen); sc.position.set(8.8, 1.35, 1.64); scene.add(sc); inside.push(box(3.66, 1.72, 0.05, C.dark, 8.8, 0.49, 1.6, 0.05));
  plant(inside, 13.3, 7.8, 1.2); plant(inside, 13.3, 2.2, 1);
  rooms.meeting = { id: 'meeting', x0: 2, x1: 14, z0: 1.5, z1: 8.5, seats, spot: { x: 8.4, z: 5.3 } };

  // Games door at the end of the corridor
  inside.push(box(0.16, 2.2, 1.9, C.dark, 13.84, 0, -0.25, 0.08));
  [C.blue, C.violet, C.pink, C.orange].forEach((c, i) => lights.push(box(0.06, 1.96, 0.36, c, 13.75, 0.08, -0.85 + i * 0.4, 0.05)));
  const gm = plane(1.1, 1.9, canvasTexture(280, 480, (c) => { const g = c.createLinearGradient(0, 0, 100, 480); g.addColorStop(0, '#3d72f5'); g.addColorStop(0.4, '#7c55f7'); g.addColorStop(0.75, '#d4479c'); g.addColorStop(1, '#f58a3d'); c.fillStyle = g; rr(c, 4, 4, 272, 472, 60); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 72px ${fonts.head}`; c.fillText('Games', 140, 246); })); gm.rotation.x = -Math.PI / 2; gm.position.set(12.9, 0.055, -0.25); scene.add(gm);

  // Sliding front doors
  const glass = new THREE.MeshStandardMaterial({ color: '#cfe4ff', transparent: true, opacity: 0.45, roughness: 0.2 });
  const slide = [-1, 1].map((s) => { const m = new THREE.Mesh(new RoundedBoxGeometry(1.18, 2.1, 0.07, 2, 0.03), glass); m.position.set(-2.5 + s * 0.6, 1.07, 8.5); m.userData.s = s; scene.add(m); return m; });
  const lintel = new THREE.Group(); lintel.position.set(-2.5, 0, 8.5); lintel.add(mesh([box(2.5, 0.2, 0.3, C.cap, 0, WALL_H - 0.2, 0, 0.04)])); scene.add(lintel); walls.push({ group: lintel, box: { x0: -3.7, x1: -1.3, z0: 8.4, z1: 8.6 }, cur: 1 });

  scene.add(mesh(inside)); scene.add(mesh(lights, glowing, false));

  // Ceiling, only there in first person
  const ceiling = new THREE.Group(), lamps = []; for (const [x, z] of [[-10.5, -5.2], [-3.5, -5.2], [3.5, -5.2], [10.5, -5.2], [-10.5, 5], [-2.5, 5], [5.6, 5], [11, 5], [-9, -0.25], [-2.5, -0.25], [4, -0.25], [10, -0.25]]) lamps.push(box(1.7, 0.05, 0.8, '#fff3df', x, WALL_H - 0.08, z, 0.02));
  ceiling.add(mesh([box(27.9, 0.06, 16.9, '#efe8f7', 0, WALL_H - 0.04, 0, 0.01)], new THREE.MeshBasicMaterial({ color: '#b9acd2' }), false), mesh(lamps, glowing, false)); ceiling.visible = false; scene.add(ceiling);

  // Berries to collect: soft squares in the logo's colours. The high ones need a jump.
  const berries = [[-12.6, -0.3], [5, 0.7], [9.3, -1.2, 1], [-3.9, 7.5], [12.6, 4.8], [3, 7.6, 1], [-2.5, 16.6], [-11, 11.6], [-15, 15.5, 1], [-19, 12], [5.8, 12.9, 1], [11.5, 15.6], [17, 17.6], [22, 17, 1], [31, 15.6], [37, 13.6], [42.5, 9.2, 1], [-6, 13.4], [40.6, 16.8], [-20, 18.4]].map(([x, z, high], i) => {
    const col = ['#c9c0ff', '#b3a8ff', '#9c8cff', '#ff9ed2', '#ffb38a'][i % 5], leaf = paint(new THREE.SphereGeometry(0.1, 10, 8), '#e8e3ff'); leaf.scale(0.7, 1.1, 0.5); leaf.rotateZ(-0.7);
    const m = mesh([box(0.34, 0.34, 0.34, col, 0, -0.17, 0, 0.1), place(leaf, 0.11, 0.25, 0)]); m.position.set(x, high ? (x > -14 && x < 14 && z < 8.5 ? 1.9 : 2.15) : 0.75, z); scene.add(m); return { m, x, z, y: m.position.y, got: false };
  });

  // ---- Grounds ----
  const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 48), new THREE.MeshStandardMaterial({ color: C.grass, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.set(10, -0.02, 0); ground.receiveShadow = true; scene.add(ground);
  const walk = [box(3.2, 0.05, 9, C.path, -2.5, 0, 13, 0.02), box(27, 0.05, 2.6, C.path, 9.6, 0, 13, 0.02), box(2.6, 0.05, 6.4, C.path, 23, 0, 10.2, 0.02), box(28.6, 0.04, 17.6, '#5b5478', 0, -0.035, 0, 0.02)];
  for (let k = 0; k < 4; k++) walk.push(box(1.9, 0.03, 1.2, '#a59cc4', -2.5, 0.05, 10 + k * 1.7, 0.1));
  const paths = mesh(walk, solid, false); scene.add(paths);
  const tree = (x, z, s = 1, tint = C.leaf) => { outside.push(cyl(0.13 * s, 0.18 * s, 1 * s, C.woodDark, x, 0, z, 10), box(1.5 * s, 1.35 * s, 1.5 * s, tint, x, 0.85 * s, z, 0.45 * s, x), box(1 * s, 0.95 * s, 1 * s, mix(tint, '#ffffff', 0.16), x + 0.1, 1.85 * s, z, 0.32 * s, z)); nav.add(x - 0.3, z - 0.3, x + 0.3, z + 0.3); };
  tree(-8.5, 11.4, 1.1); tree(-12.6, 13.6, 1.35, C.leaf3); tree(-17.5, 10.6, 1.3); tree(-7.2, 17.4, 1.15, C.leaf3); tree(4.2, 10.8, 1, C.leaf3); tree(10.4, 10.6, 1.15); tree(16.4, 10.4, 1, C.leaf3); tree(3.6, 17.6, 1.3); tree(13.4, 17.4, 1.1, C.leaf3); tree(28, 11.6, 1.2); tree(33.5, 13.4, 1.35, C.leaf3); tree(39.5, 11.4, 1.1); tree(27, 17.8, 1.2, C.leaf3); tree(-17, 17.2, 1.2);
  tree(-17.8, 0, 1.4); tree(-17, -7, 1.2, C.leaf3); tree(-10, -11.5, 1.4); tree(2, -11.8, 1.5, C.leaf3); tree(12, -11.4, 1.3); tree(24, -10.6, 1.4, C.leaf3); tree(36, -10.8, 1.4);
  const lampPost = (x, z) => { outside.push(cyl(0.05, 0.07, 2.2, C.metal, x, 0, z, 10)); outLights.push(box(0.36, 0.36, 0.36, C.glow, x, 2.2, z, 0.12)); nav.add(x - 0.1, z - 0.1, x + 0.1, z + 0.1); };
  lampPost(-4.7, 10.4); lampPost(-0.3, 10.4); lampPost(7.4, 15); lampPost(17.6, 15); lampPost(-4.7, 15.6); lampPost(25.2, 9);
  const bench = (x, z) => { outside.push(box(1.9, 0.12, 0.55, C.wood, x, 0.42, z, 0.05), box(1.9, 0.5, 0.1, C.wood, x, 0.6, z - 0.26, 0.04), box(0.12, 0.42, 0.5, C.metal, x - 0.75, 0, z, 0.03), box(0.12, 0.42, 0.5, C.metal, x + 0.75, 0, z, 0.03)); nav.add(x - 0.95, z - 0.3, x + 0.95, z + 0.28); };
  bench(7.4, 10.9); bench(13.2, 10.9);
  // hedges close off the strips beside the building, so nobody can walk behind it
  const hedge = (x0, z0, x1, z1) => { outside.push(box(x1 - x0, 0.9, z1 - z0, '#4a8f76', (x0 + x1) / 2, 0, (z0 + z1) / 2, 0.22)); nav.add(x0, z0, x1, z1); };
  hedge(-21, 6.6, -14.2, 7.4); hedge(14.2, 7.4, 19, 8.2);

  // ---- Laser Yard ----
  const A = ARENA, yard = [box(A.x1 - A.x0, 0.06, A.z1 - A.z0, '#26233a', A.cx, 0, 0, 0.02), box(10.6, 0.02, 13.4, '#2b3a6b', A.cx - 5.45, 0.055, 0, 0.01), box(10.6, 0.02, 13.4, '#5d2f57', A.cx + 5.45, 0.055, 0, 0.01)];
  for (const [x0, z0, x1, z1] of [[A.x0, A.z0, A.x1, A.z0], [A.x0, A.z1, A.x1, A.z1], [A.x0, A.z0, A.x0, A.z1], [A.x1, A.z0, A.x1, A.z1]]) {
    const ax = x1 > x0, len = ax ? x1 - x0 : z1 - z0; nav.add(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12);
    const halves = ax ? [[x0, x0 + len / 2, '#6f97ff'], [x0 + len / 2, x1, '#ff7fc4']] : [[z0, z1, x0 === A.x0 ? '#6f97ff' : '#ff7fc4']];
    for (const [s, e, col] of halves) { const l = e - s, m = (s + e) / 2; yard.push(ax ? box(l, 0.5, 0.2, '#3b3654', m, 0, z0, 0.06) : box(0.2, 0.5, l, '#3b3654', x0, 0, m, 0.06)); outLights.push(ax ? box(l - 0.1, 0.07, 0.1, col, m, 0.55, z0, 0.03) : box(0.1, 0.07, l - 0.1, col, x0, 0.55, m, 0.03)); }
  }
  outLights.push(box(0.12, 0.03, 13.6, '#ffffff', A.cx, 0.06, 0, 0.01));
  for (const { x, z: dz, w, d, side } of COVERS) {
    const col = side < 0 ? '#5d86f7' : '#e067ae'; yard.push(box(w, 1.15, d, col, x, 0.05, dz, 0.22), box(w * 0.7, 0.12, d * 0.7, mix(col, '#ffffff', 0.4), x, 1.14, dz, 0.05)); nav.add(x - w / 2, dz - d / 2, x + w / 2, dz + d / 2);
  }
  outside.push(...yard);
  const signTex = (text, w, h, size) => canvasTexture(w, h, (c) => { c.fillStyle = '#fffffd'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${size}px ${fonts.head}`; c.fillText(text, w / 2, h / 2 + size * 0.04); });
  outside.push(box(5.2, 1.1, 0.2, C.violet, A.cx, 1.7, A.z0 - 0.5, 0.2), box(0.16, 1.8, 0.16, C.metal, A.cx - 2.1, 0, A.z0 - 0.5, 0.04), box(0.16, 1.8, 0.16, C.metal, A.cx + 2.1, 0, A.z0 - 0.5, 0.04));
  const ys = plane(4.6, 0.92, signTex('Laser Yard', 920, 184, 130)); ys.position.set(A.cx, 2.26, A.z0 - 0.38); scene.add(ys);
  const pad = canvasTexture(512, 512, (c) => { const g = c.createLinearGradient(0, 0, 512, 200); g.addColorStop(0, '#3d72f5'); g.addColorStop(0.5, '#7c55f7'); g.addColorStop(1, '#d4479c'); c.fillStyle = g; rr(c, 6, 6, 500, 500, 120); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 150px ${fonts.head}`; c.fillText('Games', 256, 262, 420); });
  const pm = plane(1.8, 1.8, pad); pm.rotation.x = -Math.PI / 2; pm.position.set(23, 0.075, 8.6); scene.add(pm);
  scene.add(mesh(outside)); scene.add(mesh(outLights, glowing, false));

  // ---- Roof with the sign; it fades when you go in ----
  const roof = new THREE.Group(), roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, transparent: true });
  const rf = [box(28.9, 0.34, 17.9, '#6f63b8', 0, WALL_H, 0, 0.12), box(28.9, 0.42, 0.3, C.lav, 0, WALL_H + 0.2, 8.8, 0.1), box(28.9, 0.42, 0.3, C.lav, 0, WALL_H + 0.2, -8.8, 0.1), box(0.3, 0.42, 17.9, C.lav, -14.3, WALL_H + 0.2, 0, 0.1), box(0.3, 0.42, 17.9, C.lav, 14.3, WALL_H + 0.2, 0, 0.1)];
  const Y = WALL_H + 0.34;
  for (let k = 0; k < 3; k++) { const g = box(2.2, 0.1, 1.5, C.blue, 0, 0, 0, 0.04); g.rotateX(0.45); rf.push(place(g, -11.5 + k * 2.6, Y + 0.45, -5), box(1.6, 0.4, 0.2, C.metal, -11.5 + k * 2.6, Y, -5.3, 0.04)); }
  rf.push(box(1.8, 0.9, 1.4, C.cream, 10.6, Y, -5, 0.14), cyl(0.5, 0.5, 0.1, C.metal, 10.6, Y + 0.9, -5), box(3.4, 0.4, 1, C.woodDark, -8.8, Y, 4.6, 0.1)); for (let k = 0; k < 4; k++) rf.push(ball(0.45, k % 2 ? C.leaf2 : C.leaf, -10 + k * 0.8, Y + 0.6, 4.6));
  rf.push(box(10.6, 1.75, 0.34, '#2a2540', -2.5, Y + 0.1, 8.5, 0.26));
  // the Squaberry mark in 3D: five soft squares and a leaf
  const mx = 8.2, my = Y + 0.15, q = 1.12, mz = 5.6;
  for (const [x, y, k, r] of [[-1.05, 2.5, '#c9c0ff', 0.09], [0.15, 2.5, '#b3a8ff', -0.03], [-0.45, 1.25, '#9c8cff', -0.02], [0.75, 1.25, '#8b74fa', -0.06], [0.15, 0, '#7c55f7', 0.05]]) { const g = box(q, q, q * 0.8, k, 0, 0, 0, 0.3); g.rotateZ(r); rf.push(place(g, mx + x, my + y, mz)); }
  const leaf = paint(new THREE.SphereGeometry(0.5, 20, 14), '#e8e3ff'); leaf.scale(0.72, 1.05, 0.4); leaf.rotateZ(-0.75); rf.push(place(leaf, mx + 1.35, my + 4.05, mz));
  const roofMesh = mesh(rf, roofMat); roof.add(roofMesh);
  const st = plane(9.8, 1.5, signTex('Squaberry Office', 1470, 225, 172)); st.position.set(-2.5, Y + 0.98, 8.69); roof.add(st); scene.add(roof);
  let roofA = 1;

  // ---- The team's progress, on the wall of your own room if you lead: only your browser is sent the figures ----
  let progress = null, teamRoom = null;
  const teamTex = canvasTexture(760, 600, (c, W, H) => {
    c.fillStyle = '#fffffd'; rr(c, 0, 0, W, H, 40); c.fill(); if (!progress) return; c.fillStyle = '#2a2540'; rr(c, 0, 0, W, 104, [40, 40, 0, 0]); c.fill();
    c.fillStyle = '#fffffd'; c.textBaseline = 'middle'; c.font = `600 58px ${fonts.head}`; c.fillText('Team today', 36, 55);
    [[progress.due, 'due', '#5a3fd0'], [progress.late, 'late', progress.late ? '#c2322b' : '#6b6878'], [progress.finished, 'done', '#1d7a4a']].forEach(([n, word, color], i) => { const x = 36 + i * 236; c.fillStyle = color; c.font = `600 66px ${fonts.head}`; c.fillText(n, x, 160); const w = c.measureText(n).width; c.fillStyle = '#4b4858'; c.font = `600 34px ${fonts.body}`; c.fillText(word, x + w + 12, 168); });
    const rows = [...progress.people].sort((a, b) => b.open - a.open).slice(0, 5), h = 78;
    rows.forEach((p, i) => { const y = 236 + i * h, part = p.total ? p.done / p.total : 0; c.fillStyle = '#1c1c1c'; c.font = `700 34px ${fonts.body}`; c.fillText(fit(c, p.name, 420), 36, y); c.textAlign = 'right'; c.fillStyle = p.late ? '#c2322b' : '#4b4858'; c.font = `600 30px ${fonts.body}`; c.fillText(p.late ? `${p.late} late` : p.open ? `${p.open} open` : 'All done', W - 36, y); c.textAlign = 'left'; c.fillStyle = '#e4dfF6'; rr(c, 36, y + 25, W - 72, 14, 7); c.fill(); if (part) { c.fillStyle = '#7c55f7'; rr(c, 36, y + 25, Math.max(14, (W - 72) * part), 14, 7); c.fill(); } });
  });
  const teamWall = new THREE.Group(), teamFace = plane(2.28, 1.8, teamTex), teamBack = mesh([box(2.42, 1.94, 0.05, C.dark, 0, 0.31, 0, 0.05)]); teamFace.position.set(0, 1.28, 0.04); teamFace.userData.view = 'team'; teamWall.add(teamFace, teamBack); teamWall.visible = false; scene.add(teamWall);

  nav.bake();

  const w = {
    nav, berries, doors, rooms, playPad: { x: 23, z: 8.6 }, gamesDoor: { x: 13, z: -0.25 }, coffee: { x: -5.4, z: 4.2 }, start: START, spaceAt,
    /** Redraws a room's board, and its name plates when the owner changed. */
    /** Hangs the team's progress in `room`, beside its to-do board, or takes it down. */
    team(room, figures) { const plan = figures && ROOMS.find((r) => r.id === room), same = JSON.stringify(figures) === JSON.stringify(progress); progress = figures ?? null; teamRoom = plan ? room : null; teamWall.visible = Boolean(plan); if (!plan) return; teamWall.position.set(plan.x0 + 5.72, 0, plan.z0 + 0.09); if (!same) teamTex.redraw(); },
    /** The boards in a room that open when pressed. */
    screens: (room) => [...(screens[room] ?? []), ...(room === teamRoom ? [teamFace] : [])],
    refresh(room, names) { boards[room].redraw(); if (names) for (const sign of signs[room]) sign.redraw(); },
    /** cam: camera position; p: the person being followed; near: anyone close to the front doors */
    update(dt, cam, p, near, still, inGame, fp) {
      const k = still ? 1 : 1 - Math.exp(-dt * 9), dx = cam.x - p.x, dz = cam.z - p.z, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
      const inb = p.x > -14.1 && p.x < 14.1 && p.z > -8.6 && p.z < 8.6;
      const crosses = (b, reach) => { for (const s of [-2.4, -1.2, 0, 1.2, 2.4]) { const ox = p.x - uz * s, oz = p.z + ux * s; for (let t = 0.1; t < reach; t += 0.18) { const x = ox + ux * t, z = oz + uz * t; if (x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + 0.1) return true; } } return false; };
      const hideRoof = !fp && (inb || (!inGame && crosses(BUILDING, 7))); ceiling.visible = !!fp && inb;
      for (const w0 of walls) { const want = hideRoof && crosses(w0.box, 4.6) ? 0.14 : 1; w0.cur += (want - w0.cur) * k; w0.group.scale.y = w0.cur; }
      roofA += ((hideRoof ? 0 : 1) - roofA) * k; roof.visible = roofA > 0.02; roofMat.opacity = st.material.opacity = roofA; roofMat.depthWrite = roofA > 0.5; roofMesh.castShadow = roofA > 0.5 && !ceiling.visible; w.roofOn = roofA > 0.5;
      const op = near ? 1.05 : 0; for (const m of slide) { const tx = -2.5 + m.userData.s * (0.6 + op); m.position.x += (tx - m.position.x) * k; m.scale.y = lintel.scale.y; m.position.y = 1.07 * lintel.scale.y; }
      for (const d of Object.values(doors)) {
        const o0 = d.open; d.open += Math.sign((d.want ? 1 : 0) - d.open) * Math.min(Math.abs((d.want ? 1 : 0) - d.open), still ? 1 : dt * 3.2);
        d.shake = Math.max(0, d.shake - dt * 2.4); d.hinge.rotation.y = -d.into * d.open * 1.75 + (still ? 0 : Math.sin(d.shake * 40) * d.shake * 0.02); if (o0 === 0 && d.open > 0) d.onOpen?.();
      }
    },
  };
  return w;
}
