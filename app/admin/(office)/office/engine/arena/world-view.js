// Draws the place in use (map.mjs). Everything that shares a picture is joined into one mesh, so there is little to draw.
import * as THREE from 'three';
import { fonts, material } from './assets.js';
import { Make } from './make.js';
import { floors, marks, modules, place, props, rooms, slabs, solids, stairs, targets } from '@/lib/office-live/arena/map.mjs';

export const SUN = new THREE.Vector3(0.445, 0.836, 0.322).normalize();
const Q = Math.PI / 2, V = new THREE.Vector3(), N = new THREE.Vector3(), M3 = new THREE.Matrix3();
const ALIAS = { brick: 'modular_factory_facade_brick', render: 'modular_urban_apartments_facade_plaster', concrete: 'plaster', kerb: 'plaster', plate: 'plate' };
const TILE = { road: 4, paving: 2.6, yard: 2.6, roof: 3, concrete: 2.4, kerb: 1.2, plate: 1.6 };

/** Which part of the place a spot is in: four quarters, and whatever a bigger place has beyond them. */
export const zone = (x, z) => (x < -22.3 ? 'ww' : x > 22.3 ? 'ee' : `${x < 0 ? 'w' : 'e'}${z < 2 ? 'n' : 's'}`);
/** Collects pieces of geometry by material, then joins each pile. */
class Pile {
  constructor() { this.by = new Map(); }
  /** `at` says which quarter of the place it stands in, so quarters behind you are skipped. */
  add(mat, geo, matrix, shade, at, tint) { const x = at?.x ?? matrix?.elements[12] ?? 0, z = at?.z ?? matrix?.elements[14] ?? 0, key = `${mat.uuid}${zone(x, z)}`; (this.by.get(key) ?? this.by.set(key, { mat, list: [] }).get(key)).list.push({ geo, matrix, shade, tint: tint ? new THREE.Color(tint) : null }); }
  join(list) {
    let nv = 0, ni = 0; for (const { geo } of list) { nv += geo.pos.length / 3; ni += geo.idx.length; }
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), col = new Uint8Array(nv * 4), idx = new Uint32Array(ni); let v = 0, i = 0;
    for (const { geo, matrix, shade, tint } of list) {
      const n = geo.pos.length / 3; if (matrix) M3.getNormalMatrix(matrix);
      for (let k = 0; k < n; k++) {
        V.fromArray(geo.pos, k * 3); N.fromArray(geo.nor, k * 3); if (matrix) { V.applyMatrix4(matrix); N.applyMatrix3(M3).normalize(); } const o = v + k; V.toArray(pos, o * 3); nor[o * 4] = N.x * 127; nor[o * 4 + 1] = N.y * 127; nor[o * 4 + 2] = N.z * 127; uv[o * 2] = geo.uv[k * 2]; uv[o * 2 + 1] = geo.uv[k * 2 + 1];
        const s = Math.max(0, Math.min(1, geo.col ? geo.col[k] : shade ? shade(V.x, V.y, V.z) : 1)) * 255, c = geo.rgb; col[o * 4] = s * (c ? c[k * 3] : 1) * (tint?.r ?? 1); col[o * 4 + 1] = s * (c ? c[k * 3 + 1] : 1) * (tint?.g ?? 1); col[o * 4 + 2] = s * (c ? c[k * 3 + 2] : 1) * (tint?.b ?? 1); col[o * 4 + 3] = 255;
      }
      for (let k = 0; k < geo.idx.length; k++) idx[i + k] = geo.idx[k] + v; v += n; i += geo.idx.length;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
  }
}
/** Loaded geometry comes packed into small numbers: unpack it to plain metres. */
export function plain(mesh) {
  const g = mesh.geometry, n = g.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); M3.getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < n; i++) { V.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3); N.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(M3).normalize().toArray(nor, i * 3); if (g.attributes.uv) { uv[i * 2] = g.attributes.uv.getX(i); uv[i * 2 + 1] = g.attributes.uv.getY(i); } }
  return { pos, nor, uv, idx: g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i) };
}
export function readKit(gltf) {
  const kit = new Map(); gltf.scene.updateMatrixWorld(true);
  for (const top of gltf.scene.children) { const parts = []; top.traverse((o) => { if (o.isMesh) parts.push({ mat: o.material.name, geo: plain(o) }); }); kit.set(top.name, parts); }
  return kit;
}
/** A box surfaced in metres, cut into squares of about `cell` so shading can change across it. */
function boxGeo(b, tile, cell, shade) {
  const pos = [], nor = [], uv = [], idx = [], col = []; const S = [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0], O = [b.x0, b.y0, b.z0];
  for (const [n, u, v, sign] of [[0, 2, 1, 1], [0, 2, 1, -1], [2, 0, 1, 1], [2, 0, 1, -1], [1, 0, 2, 1], [1, 0, 2, -1]]) {
    if (n === 1 && sign < 0 && b.y0 < 0.1) continue; const nu = cell ? Math.max(1, Math.round(S[u] / cell)) : 1, nv = cell ? Math.max(1, Math.round(S[v] / cell)) : 1, start = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = [0, 0, 0]; p[n] = O[n] + (sign > 0 ? S[n] : 0); p[u] = O[u] + S[u] * i / nu; p[v] = O[v] + S[v] * j / nv; pos.push(...p); const m = [0, 0, 0]; m[n] = sign; nor.push(...m); uv.push(p[u] / tile, -p[v] / tile); col.push(shade ? shade(p[0] + m[0] * 0.1, p[1] + m[1] * 0.1, p[2] + m[2] * 0.1) : 1); }
    const turned = (n === 0) === (sign > 0) ? 1 : 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = start + j * (nu + 1) + i, c = a + nu + 1; const flip = n === 1 ? sign > 0 : turned; if (flip) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, a + 1, c, a + 1, c + 1, c); }
  }
  return { pos, nor, uv, idx, col };
}
const noise = (x, z) => { const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (h(i, j) * (1 - s) + h(i + 1, j) * s) * (1 - t) + (h(i, j + 1) * (1 - s) + h(i + 1, j + 1) * s) * t; };
/** The room a spot is in, if any. */
export const roomAt = (x, z, y = 1) => rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && y > r.y0 - 0.05 && y < r.y1);
/** How light it is in there: bright by the doors and windows, dim at the back. */
export const daylight = (x, y, z, r = roomAt(x, z, y)) => { if (!r) return 1; let l = r.low; for (const [a, b, w] of r.doors) l += w * 0.62 * Math.exp(-Math.hypot(x - a, (z - b) * 0.85) / (r.reach ?? 2.6)); return Math.min(1, l); };

/** Things every place may use. */
function common(kit) {
  if (!kit.has('stand')) kit.set('stand', new Make().bar([0, 0, 0.0], [0, 1, 0], 0.03, { mat: 'metal', color: '#3b3d40' }).box(0.5, 0.03, 0.34, { mat: 'metal', color: '#3b3d40', at: [0, 0.015, 0] }).parts);
}
const ladderParts = (high) => { const m = new Make(), o = { mat: 'metal', color: '#b9a24a' }; for (const x of [-0.24, 0.24]) m.bar([x, 0, 0], [x, high, 0], 0.024, o); for (let y = 0.28; y < high - 0.1; y += 0.3) m.bar([-0.24, y, 0], [0.24, y, 0], 0.016, o); for (const y of [0.5, high - 1.1]) for (const x of [-0.24, 0.24]) m.bar([x, y, 0], [x, y, -0.1], 0.014, o); return m.parts; };
/** `models` are objects only this place has: { name: () => parts } from make.js. */
export function buildWorld(kit, models = {}) {
  common(kit); for (const p of props) if (!kit.has(p.m) && models[p.m]) kit.set(p.m, models[p.m]().parts ?? models[p.m]());

  const pile = new Pile(), cast = [], group = new THREE.Group(), m4 = new THREE.Matrix4(), tint = (k) => ALIAS[k] ?? k;
  const scaleOf = (name) => { const { geo } = kit.get(name)[0]; let a = 1e9, b = -1e9; for (let i = 0; i < geo.uv.length; i += 2) { a = Math.min(a, geo.uv[i]); b = Math.max(b, geo.uv[i]); } return 3 / (b - a); }; TILE.brick = scaleOf('f-wall'); TILE.render = scaleOf('a-wall');
  // Buildings. Lower walls darken a little towards the pavement, as real ones do.
  const grime = (x, y, z) => 0.7 + 0.3 * Math.min(1, y / 0.9);
  for (const o of modules) { const mat = new THREE.Matrix4().makeRotationY(o.turn * Q).setPosition(o.x, o.y, o.z); for (const p of kit.get(o.m)) { pile.add(material(p.mat), p.geo, mat, o.y < 1 ? grime : null); if (/crown|cornice/.test(o.m)) cast.push([p.geo, mat]); } }
  for (const s of slabs) { const g = boxGeo(s, TILE[s.mat] ?? 3, s.inside ? 0.7 : s.under ? 1 : 0, s.inside ? (x, y, z) => daylight(x, y, z) * (0.75 + 0.25 * Math.min(1, (y - s.y0) / 0.8)) : s.under ? (x, y, z) => daylight(x, y, z) * (roomAt(x, z, y) ? 0.8 : 1) : null); pile.add(material(tint(s.mat)), g, null, null, { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 }, s.tint); if (!s.inside && s.mat !== 'kerb') cast.push([g, null]); }
  for (const r of stairs) {
    const n = Math.round(Math.abs(r.h1 - r.h0) / 0.18), up = r.h1 > r.h0, along = r.axis === 'z', a = along ? r.z0 : r.x0, len = (along ? r.z1 - r.z0 : r.x1 - r.x0) / n;
    for (let i = 0; i < n; i++) { const k = up ? i : n - 1 - i, h = Math.min(r.h0, r.h1) + Math.abs(r.h1 - r.h0) * (k + 1) / n, b = along ? { x0: r.x0, x1: r.x1, z0: a + i * len, z1: a + (i + 1) * len } : { z0: r.z0, z1: r.z1, x0: a + i * len, x1: a + (i + 1) * len }; const g = boxGeo({ ...b, y0: 0, y1: h }, TILE.concrete, 0, (x, y, z) => (y > h - 0.05 ? 1 : 0.72) * daylight(x, y, z)); pile.add(material(tint(r.mat ?? 'concrete')), g, null, null, { x: r.x0, z: r.z0 }, r.tint); cast.push([g, null]); }
  }
  // The ground, shaded where things stand on it.
  const heavy = solids.filter((s) => !s.thru), gap = (s, x, z) => (s.kind === 'round' ? Math.max(0, Math.hypot(x - s.x, z - s.z) - s.r) : Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)));
  for (const f of floors) {
    const cell = 0.36, near = heavy.filter((s) => s.y1 > f.y + 0.2 && s.y0 < f.y + 0.6), t = TILE[f.mat] ?? 3, nx = Math.round((f.x1 - f.x0) / cell), nz = Math.round((f.z1 - f.z0) / cell), pos = [], nor = [], uv = [], idx = [], col = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = f.x0 + (f.x1 - f.x0) * i / nx, z = f.z0 + (f.z1 - f.z0) * j / nz; let k = 0.86 + 0.22 * (noise(x * 0.35, z * 0.35) - 0.3) + 0.1 * (noise(x * 1.7, z * 1.7) - 0.5);
      for (const s of near) { if (x < s.x0 - 1.6 || x > s.x1 + 1.6 || z < s.z0 - 1.6 || z > s.z1 + 1.6) continue; k *= 1 - 0.5 * Math.min(1, (s.y1 - f.y) / 0.7) * Math.exp(-gap(s, x, z) / 0.34); }
      if (!place.open) k *= 1 - 0.4 * Math.exp(-Math.max(0, 22.5 - Math.max(Math.abs(x), Math.abs(z))) / 0.5); if (f.inside) k *= daylight(x, f.y + 0.3, z);
      pos.push(x, f.y, z); nor.push(0, 1, 0); uv.push(x / t, z / t); col.push(k);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); } pile.add(material(tint(f.mat)), { pos, nor, uv, idx, col }, null, null, { x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 }, f.tint);
  }
  // Objects. Boxes throw their shadow as plain boxes.
  const plainBox = {}, outline = (n) => (plainBox[n] ??= (() => { const b = { x0: 9, y0: 9, z0: 9, x1: -9, y1: -9, z1: -9 }; for (const { geo } of kit.get(n)) for (let i = 0; i < geo.pos.length; i += 3) for (const [k, j] of [['x', 0], ['y', 1], ['z', 2]]) { b[`${k}0`] = Math.min(b[`${k}0`], geo.pos[i + j]); b[`${k}1`] = Math.max(b[`${k}1`], geo.pos[i + j]); } return boxGeo(b, 1, 0); })());
  for (const o of [...props, ...targets.map((t) => ({ m: 'stand', x: t.x - t.nx * 0.02, y: t.foot, z: t.z - t.nz * 0.02, turn: t.turn, s: 1, tall: t.y - t.foot }))]) {
    const mat = new THREE.Matrix4().makeRotationY(o.turn).scale(V.set(o.s, o.tall ?? o.s, o.s)).setPosition(o.x, o.y, o.z), inn = roomAt(o.x, o.z, o.y + 0.1), base = o.y, shade = inn ? (x, y, z) => daylight(x, y, z) * (0.7 + 0.3 * Math.min(1, (y - base) / 0.4)) : /tree|wire|shrub|fence|camera|lamp|escape/.test(o.m) ? null : (x, y) => 0.66 + 0.34 * Math.min(1, (y - base) / 0.32);
    for (const p of o.high ? ladderParts(o.high) : kit.get(o.m)) { const real = material(p.mat); pile.add(real, p.geo, mat, shade, null, o.tint); if (!real.alphaTest && !/manhole|crate|box|carton/.test(o.m)) cast.push([p.geo, mat]); } if (/crate|box|carton/.test(o.m)) cast.push([outline(o.m), mat]);
  }
  for (const { mat: m, list } of pile.by.values()) { const mesh = new THREE.Mesh(pile.join(list), m); mesh.receiveShadow = true; mesh.castShadow = m.alphaTest > 0; if (/brick$|garage$/.test(m.name)) m.side = THREE.DoubleSide; group.add(mesh); }

  // Plain meshes throw every solid shadow, one for each 24-metre square, so squares the sun's picture doesn't cover are skipped.
  const dark = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), squares = new Map();
  for (const c of cast) { const [g, m] = c; V.fromArray(g.pos, 0); if (m) V.applyMatrix4(m); const k = `${Math.floor(V.x / 24)},${Math.floor(V.z / 24)}`; if (!squares.has(k)) squares.set(k, []); squares.get(k).push(c); }
  for (const list of squares.values()) {
    let nv = 0, ni = 0; for (const [g] of list) { nv += g.pos.length; ni += g.idx.length; } const pos = new Float32Array(nv), idx = new Uint32Array(ni); let v = 0, i = 0;
    for (const [g, m] of list) { for (let k = 0; k < g.pos.length; k += 3) { V.fromArray(g.pos, k); if (m) V.applyMatrix4(m); V.toArray(pos, v * 3 + k); } for (let k = 0; k < g.idx.length; k++) idx[i + k] = g.idx[k] + v; v += g.pos.length / 3; i += g.idx.length; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setIndex(new THREE.BufferAttribute(idx, 1)); sg.setDrawRange(0, 0); sg.computeBoundingSphere(); const shadow = new THREE.Mesh(sg, dark); shadow.castShadow = true; shadow.onBeforeShadow = () => sg.setDrawRange(0, Infinity); shadow.onAfterShadow = () => sg.setDrawRange(0, 0); group.add(shadow);
  }

  // Worn paint on the road.
  const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#e9e6dc'; x.fillRect(0, 4, 512, 56); x.globalCompositeOperation = 'destination-out'; let r = 9; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 1500; k++) { x.globalAlpha = 0.15 + rnd() * 0.75; x.beginPath(); x.arc(rnd() * 512, rnd() * 64, 0.6 + rnd() * 2.8, 0, 7); x.fill(); }
  const pt = new THREE.CanvasTexture(c); pt.colorSpace = THREE.SRGBColorSpace; pt.wrapS = THREE.RepeatWrapping; pt.anisotropy = 4; const paint = new THREE.MeshStandardMaterial({ map: pt, transparent: true, opacity: 0.72, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  for (const m of marks) { const g = new THREE.PlaneGeometry(m.w, m.d).rotateX(-Q); const u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setX(k, u.getX(k) * m.w / 2); const mesh = new THREE.Mesh(g, paint); mesh.position.set(m.x, (m.y ?? 0) + 0.004, m.z); mesh.receiveShadow = true; group.add(mesh); }
  // Practice boards.
  if (targets.length) { const face = new THREE.MeshStandardMaterial({ map: boardPicture(), roughness: 0.9 }), rim = material('steel'); for (const t of targets) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 40).rotateX(Math.PI / 2), [rim, face, face]); b.position.set(t.x, t.y, t.z); b.rotation.y = t.turn; b.castShadow = b.receiveShadow = true; group.add(b); } }
  group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); }); return { group, triangles: () => { let n = 0; group.traverse((o) => { n += (o.geometry?.index?.count ?? 0) / 3; }); return n; } };
}

/** Rings worth 10 in the middle down to 2 at the edge. */
function boardPicture() { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); [['#f4f1e8', 1], ['#23242a', 0.8], ['#3d72f5', 0.6], ['#d3302f', 0.4], ['#f6c945', 0.2]].forEach(([col, r]) => { x.fillStyle = col; x.beginPath(); x.arc(256, 256, 256 * r, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 2; x.beginPath(); x.arc(256, 256, 256 * (r - 0.1), 0, 7); x.stroke(); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/** The score board: a lit screen on both sides of its panel (about 25 cm thick), wherever the place has room for one. */
export class ScoreScreen {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 1024; this.c.height = 620; this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 620 / 1024), new THREE.MeshBasicMaterial({ map: this.t, toneMapped: false })); this.back = this.mesh.clone(); this.back.rotation.y = Math.PI; this.mesh.add(this.back); this.move(); }
  move() { const b = place.board; this.mesh.visible = Boolean(b); if (b) { this.mesh.position.set(b.x, b.y, b.z); this.mesh.rotation.y = b.turn ?? 0; this.mesh.scale.setScalar(b.w); this.back.position.z = -0.28 / b.w; } }
  draw(rows) {
    const x = this.c.getContext('2d'); x.fillStyle = '#101114'; x.fillRect(0, 0, 1024, 620); x.fillStyle = '#f2f0e9'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.font = `600 78px ${fonts.head}`; x.fillText('Office Arena', 60, 84);
    rows.slice(0, 5).forEach((r, i) => { const y = 186 + i * 82; x.fillStyle = r.me ? '#e9e6dc' : '#1f2126'; x.fillRect(52, y - 34, 920, 68); x.fillStyle = r.me ? '#16171a' : '#e9e6dc'; x.font = `600 42px ${fonts.body}`; x.textAlign = 'left'; x.fillText(r.name, 84, y + 2); x.textAlign = 'right'; x.fillText(r.score, 940, y + 2); }); this.t.needsUpdate = true;
  }
}
