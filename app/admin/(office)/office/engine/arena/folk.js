// The people of the bazaar: shopkeepers, a family, granny on her bed, a beggar who follows you, a little boy who sings. They are the same
// bodies the players use, in shalwar kameez painted over their clothes. The live service moves the ones who walk and
// says who has been hit (lib/office-live/arena/crowd.mjs); this file draws them. Loud noises make them duck. What they
// say is in voices.js.
import * as THREE from 'three';
import { pictureOf } from './assets.js';
import { Make, seeded } from './make.js';
import { Person } from './people.js';
import { folk } from '@/lib/office-live/arena/map.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), Q = Math.PI / 2, PI2 = Math.PI * 2;
const goes = (f) => Boolean(f.walk || f.beg || f.follow);
/** body: whose body it is. vest: a waistcoat over the kameez. bald: no hair. beard: 1 moustache, 2 beard, 3 white beard. */
const LOOK = {
  chai: { body: '07', kameez: '#e9e4d6', shalwar: '#e4dfd0', vest: '#5a4630', hat: 'pakol', hatColor: '#8d7450', beard: 2 },
  halwai: { body: '08', kameez: '#f0ece1', shalwar: '#ece7da', hat: 'topi', print: 0, beard: 1, cloth: 6 },
  challi: { body: '08', kameez: '#8a7a5e', shalwar: '#857558', hat: 'pagri', hatColor: '#e8e0cc', beard: 2 },
  phal: { body: '10', kameez: '#7fa9c9', shalwar: '#7ba4c4', beard: 0, cloth: 9 },
  bazaz: { body: '07', kameez: '#f3f0e6', shalwar: '#f0ece0', vest: '#23262d', hat: 'topi', print: 15, beard: 1 },
  ustad: { body: '08', kameez: '#5a6470', shalwar: '#566069', beard: 1, cloth: 13 },
  darzi: { body: '04', kameez: '#dcd3bd', shalwar: '#d8cfb8', vest: '#4c5a3e', beard: 2 },
  baba: { body: '07', kameez: '#fbf8f0', shalwar: '#f6f3ea', vest: '#8a7f6c', hat: 'pagri', hatColor: '#f4efe2', beard: 3, cloth: 0 },
  hajjam: { body: '10', kameez: '#c8d8e2', shalwar: '#c4d4de', beard: 0 },
  safai: { body: '08', kameez: '#6f8a5c', shalwar: '#6b8558', hat: 'pagri', hatColor: '#b9822e', beard: 1 },
  dukan: { body: '08', kameez: '#a98f6a', shalwar: '#a58b66', hat: 'topi', print: 7, beard: 2 },
  paan: { body: '08', kameez: '#b8432f', shalwar: '#efe9da', vest: '#2c2320', hat: 'topi', print: 3, beard: 1 },
  nanbai: { body: '08', kameez: '#f2eee2', shalwar: '#e9e4d6', hat: 'pagri', hatColor: '#c0392b', beard: 1, cloth: 13 },
  sabzi: { body: '07', kameez: '#5f8f5a', shalwar: '#5b8a56', hat: 'pagri', hatColor: '#e9dcc0', beard: 2 },
  raksha: { body: '07', kameez: '#8b7a63', shalwar: '#87765f', vest: '#3a4a5c', hat: 'topi', print: 11, beard: 1, cloth: 6 },
  abba: { body: '07', kameez: '#dfe6ea', shalwar: '#dbe2e6', vest: '#54483d', beard: 3 },
  garam: { body: '08', kameez: '#c98f3a', shalwar: '#e8e1cf', vest: '#4a2f22', hat: 'pakol', hatColor: '#6f5a3c', beard: 1, cloth: 9 },
  raddi: { body: '08', kameez: '#7d6a55', shalwar: '#6f5f4d', hat: 'pagri', hatColor: '#8b2f3a', beard: 2 },
  beggar: { body: '07', kameez: '#8c8168', shalwar: '#7c7259', vest: '#6a553c', hat: 'pagri', hatColor: '#a08d6a', beard: 3, cloth: 2 },
  munda: { body: '10', kameez: '#8fa7b5', shalwar: '#cfc7b4', beard: 0, bald: true, long: 0.5 },
  // Women: a long printed kameez and a dupatta over the head, held across the face when the bullets start.
  dadi: { body: '10', kameez: '#cfd8dc', shalwar: '#e4dfd2', veil: '#e6e0d2', beard: 0, quilt: 12, specs: true, grey: true },
  ammi: { body: '10', kameez: '#b23a6b', shalwar: '#8f2c55', veil: '#e2689a', beard: 0, long: 0.7, print: 12 },
  kaamwali: { body: '10', kameez: '#2f8f8a', shalwar: '#e0a32e', veil: '#e8b13a', beard: 0, long: 0.66 },
};
// Where the hands start in each body's picture, going down the sleeve.
const WRIST = { '07': 0.835, '08': 0.732, 10: 0.835, '04': 0.835 }, SKIN = { '07': [0.8, 0.68, 0.58], '08': [0.8, 0.68, 0.6], 10: [0.84, 0.74, 0.66], '04': [0.96, 0.92, 0.88] };

const pictures = {}; let detail = 512;
const texture = (key, name, size, draw) => (pictures[key] ??= (() => { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true }), im = pictureOf(name)?.image; if (im) x.drawImage(im, 0, 0, size, size); draw(x, size); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })());
/** The clothes, in new colours but with their own folds. */
const clothes = (k, L) => texture(`${k}-body`, `${L.body}-body-c`, detail, (x, n) => {
  const d = x.getImageData(0, 0, n, n), p = d.data, hex = (h) => { const v = parseInt(h.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }, to = [null, hex(L.shalwar), hex(L.kameez), hex(L.vest ?? L.kameez), [92, 62, 40]], sum = [0, 0, 0, 0, 0], many = [0, 0, 0, 0, 0], kind = new Uint8Array(n * n), skin = SKIN[L.body];
  for (let i = 0; i < n * n; i++) {
    const u = (i % n) / n, v = Math.floor(i / n) / n, side = Math.abs(u - 0.5), r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2], red = r > g * 1.35 && r > b * 1.35; let z;
    if (side > (v < 0.41 ? 0.215 : 0.29) && v < 0.43) z = 1; else if (side > 0.17 && side < 0.29 && v > 0.76) z = 4; else if (side > 0.19 && v > 0.43) z = v < WRIST[L.body] ? 2 : 0; else z = L.vest && !(L.body === '07' ? red || v > 0.8 : v > 0.8 || (side < 0.07 && v > 0.33 && v < 0.62)) ? 3 : 2;
    kind[i] = z; const l = (r + g + b) / 3; if (l > 8) { sum[z] += l; many[z]++; }
  }
  for (let i = 0; i < n * n; i++) { const z = kind[i], j = i * 4; if (!z) { for (let c = 0; c < 3; c++) p[j + c] *= skin[c]; continue; } const l = (p[j] + p[j + 1] + p[j + 2]) / 3 / Math.max(12, sum[z] / Math.max(1, many[z])), k = clamp(0.35 + l * 0.65, 0.5, 1.16); for (let c = 0; c < 3; c++) p[j + c] = to[z][c] * k; }
  x.putImageData(d, 0, 0);
});
const face = (k, L) => texture(`${k}-head`, `${L.body}-head-c`, detail, (x, n) => {
  const d = x.getImageData(0, 0, n, n), p = d.data, skin = SKIN[L.body]; for (let i = 0; i < p.length; i += 4) { if (i / 4 / n > n * 0.6) break; const dark = L.grey && (p[i] + p[i + 1] + p[i + 2]) / 3 < 62; for (let c = 0; c < 3; c++) p[i + c] = dark && i / 4 / n < n * 0.24 ? 150 + p[i + c] : p[i + c] * skin[c]; } x.putImageData(d, 0, 0); if (L.bald) shave(x, n); if (!L.beard || !/07|08/.test(L.body)) return;
  // Hair by hair: a moustache, and along the jaw for a beard.
  const r = seeded(k.length * 31 + 7), white = L.beard === 3, hair = (u, v, lean) => { const l = (0.008 + r() * 0.012) * n; x.strokeStyle = white ? `rgba(${215 + r() * 35},${210 + r() * 35},${200 + r() * 35},.7)` : `rgba(${22 + r() * 22},${15 + r() * 14},${12 + r() * 10},.62)`; x.lineWidth = 1 + r(); x.beginPath(); x.moveTo(u * n, v * n); x.lineTo(u * n + lean * l, v * n + l); x.stroke(); };
  for (let i = 0; i < 260; i++) { const s = r() * 2 - 1; hair(0.497 + s * 0.068, 0.376 + Math.abs(s) * 0.016 + r() * 0.012, s * 1.4); }
  if (L.beard > 1) for (let i = 0; i < 3400; i++) { const s = r() * 2 - 1, a = Math.abs(s), low = 0.535 - a ** 2.2 * 0.1, top = a > 0.34 ? 0.44 - (a - 0.34) * 0.14 : 0.43; hair(0.497 + s * 0.225, top + (low - top) * r(), s * 0.5); }
});

/** A shaved head: where the hair is in the head's picture (its hairline, down round the ears to the nape), in soft-edged small squares. */
const HAIRLINE = [[0, 0], [1, 0], [1, 0.5], [0.91, 0.485], [0.85, 0.47], [0.795, 0.425], [0.786, 0.35], [0.765, 0.33], [0.725, 0.33], [0.69, 0.355], [0.665, 0.29], [0.64, 0.205], [0.605, 0.15], [0.5, 0.125], [0.385, 0.15], [0.355, 0.205], [0.33, 0.29], [0.31, 0.345], [0.275, 0.33], [0.235, 0.33], [0.214, 0.35], [0.205, 0.425], [0.15, 0.47], [0.09, 0.485], [0, 0.5]], SOFT = 48;
let shaved = null; const hairAt = (u, v) => {
  if (!shaved) { const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = SOFT; g.fillStyle = '#fff'; g.beginPath(); HAIRLINE.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * SOFT, y * SOFT)); g.fill(); const d = g.getImageData(0, 0, SOFT, SOFT).data; shaved = Float32Array.from({ length: SOFT * SOFT }, (_, i) => d[i * 4 + 3] / 255); }
  const x = clamp(u * SOFT - 0.5, 0, SOFT - 1.001), y = clamp(v * SOFT - 0.5, 0, SOFT - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = (p, q) => shaved[q * SOFT + p]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};
/** Skin where the hair was, a touch darker as a shaved head is. */
const shave = (x, n) => { const d = x.getImageData(0, 0, n, n), p = d.data, skin = [0, 0, 0], r = seeded(5); let many = 0; for (let v = Math.round(n * 0.165); v < n * 0.2; v++) for (let u = Math.round(n * 0.45); u < n * 0.55; u++) { for (let c = 0; c < 3; c++) skin[c] += p[(v * n + u) * 4 + c]; many++; } for (let i = 0; i < n * n * 0.52; i++) { const k = hairAt((i % n) / n, i / n / n); if (!k) continue; const dark = 0.9 + r() * 0.06; for (let c = 0; c < 3; c++) p[i * 4 + c] += (skin[c] / many * dark - p[i * 4 + c]) * k; } x.putImageData(d, 0, 0); };
/** The same head without its hair: no strands in the light, and the skull itself where the hair stood off it. */
function bald(o) {
  const m = o.material, im = m.normalMap?.image; if (im) { m.normalMap = pictures['bald-n'] ??= (() => { const c = document.createElement('canvas'), n = (c.width = c.height = detail), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, n, n); const d = g.getImageData(0, 0, n, n), p = d.data; for (let i = 0; i < n * n * 0.52; i++) { const k = hairAt((i % n) / n, i / n / n); if (k) [128, 128, 255].forEach((q, j) => { p[i * 4 + j] += (q - p[i * 4 + j]) * k; }); } g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; return t; })(); }
  const g = o.geometry.clone(), at = g.attributes.position, uv = g.attributes.uv, nr = g.attributes.normal, P = new Float32Array(at.count * 3), N = new Float32Array(at.count * 3), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3(), mid = new THREE.Vector3(-0.002, 0.855, -0.02);
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i); w.fromBufferAttribute(nr, i); const k = uv.getY(i) < 0.52 ? hairAt(uv.getX(i), uv.getY(i)) * clamp((v.y - 0.77) / 0.08, 0, 1) : 0;
    if (k) { q.copy(v).sub(mid); const rx = 0.084, ry = 0.116, rz = q.z > 0 ? 0.113 : 0.121, s = 1 / Math.hypot(q.x / rx, q.y / ry, q.z / rz); v.lerp(q.multiplyScalar(s).add(mid), k); q.sub(mid); w.lerp(q.set(q.x / rx / rx, q.y / ry / ry, q.z / rz / rz).normalize(), k).normalize(); }
    v.toArray(P, i * 3); w.toArray(N, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.geometry = g;
}

/** What they wear that isn't painted on, built round the standing body and then hung on its bones. */
function wear(p, L, { meshOf, print }, sits) {
  const add = (bone, fn) => { const m = new Make(); fn(m); for (const part of m.parts) { const mesh = meshOf(part); p.root.add(mesh); mesh.updateMatrixWorld(true); bone.attach(mesh); mesh.castShadow = false; } };
  const w = new THREE.Vector3(), at = (n) => w.setFromMatrixPosition(p.b[n].matrixWorld).clone(), hip = at('Pelvis'), neck = at('Neck');
  // The long tail of the kameez, front and back, open at the sides.
  if (sits) add(p.b.Pelvis, (m) => { const o = { mat: 'bz-kapra', color: L.kameez }; m.sheet((u, v) => { const w = 1 - v, x = (u - 0.5) * 2; return [hip.x + x * (0.17 + 0.05 * w), hip.y + 0.115 - 0.05 * x * x - 0.04 * w - Math.max(0, w - 0.82) * 0.9 + 0.008 * Math.sin(u * 21), hip.z + 0.04 + Math.min(w, 0.88) * 0.5]; }, 14, 9, o); m.sheet((u, v) => { const a = (u - 0.5) * Math.PI * 1.1, w = 1 - v; return [hip.x + Math.sin(a) * (0.185 + 0.03 * w), hip.y + 0.1 - w * 0.16, hip.z - Math.cos(a) * (0.13 + 0.06 * w)]; }, 14, 3, o); });
  else add(p.b.Pelvis, (m) => { for (const s of [1, -1]) m.sheet((u, v) => { const a = (u - 0.5) * Math.PI * 0.98, y = 1 - v, rx = 0.185 + y * (L.veil ? 0.12 : 0.085), rz = 0.125 + y * (L.veil ? 0.12 : 0.085), f = 1 + 0.035 * y * Math.sin(u * 19 + s); return [hip.x + s * Math.sin(a) * rx * f, hip.y + 0.1 - y * (L.long ?? 0.56), hip.z + s * Math.cos(a) * rz * f + 0.005]; }, 16, 5, { mat: 'bz-kapra', color: L.kameez }); });
  if (L.quilt) { const m = new Make(); m.sheet((u, v) => { const x = (u - 0.5) * 2, w = 1 - v, legs = 0.05 * Math.max(0, Math.cos((Math.abs(x) - 0.32) * 5)), feet = Math.max(0, 1 - Math.abs(w - 0.9) * 7) * 0.13 * (1 - x * x); return [hip.x + x * 0.36, hip.y - 0.06 + (0.19 + legs + feet) * (1 - Math.abs(x) ** 5) * (w > 0.97 ? 0.2 : 1) + 0.006 * Math.sin(u * 19 + w * 9), hip.z + 0.08 + w * 0.98]; }, 22, 16, { mat: 'bz-fabric', uv: print(L.quilt) }); for (const part of m.parts) p.root.add(meshOf(part)); }
  if (L.cloth !== undefined) add(p.b.Spine2, (m) => { const path = new THREE.CatmullRomCurve3([[-0.13, 1.02, 0.175], [-0.135, 1.28, 0.17], [-0.12, neck.y + 0.005, 0.07], [-0.07, neck.y + 0.045, -0.06], [0.07, neck.y + 0.045, -0.06], [0.12, neck.y + 0.005, 0.07], [0.135, 1.28, 0.17], [0.13, 1.1, 0.175]].map(([x, y, z]) => new THREE.Vector3(x + neck.x, y, z + neck.z))); m.sheet((u, v) => { const q = path.getPoint(u), f = 1 - Math.sin(u * Math.PI) * 0.35; return [q.x + (v - 0.5) * 0.13 * f * (u < 0.5 ? 1 : -1) * Math.cos(u * Math.PI) ** 2, q.y + (v - 0.5) * 0.09 * Math.sin(u * Math.PI), q.z + 0.012 * Math.sin(v * 9)]; }, 22, 4, { mat: 'bz-fabric', uv: print(L.cloth) }); });
  if (!L.hat && !L.veil) return; let top = 0; const v = new THREE.Vector3(), crown = { x: 0, z: 0, n: 0, r: 0 }, head = []; p.body.traverse((o) => { if (!o.isMesh || !/head/.test(o.material.name)) return; for (let i = 0; i < o.geometry.attributes.position.count; i += 2) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); head.push(v.clone()); top = Math.max(top, v.y); } }); for (const q of head) if (q.y > top - 0.09) { crown.x += q.x; crown.z += q.z; crown.n++; } crown.x /= crown.n; crown.z /= crown.n; for (const q of head) if (q.y > top - 0.09) crown.r = Math.max(crown.r, Math.hypot(q.x - crown.x, (q.z - crown.z) * 0.86));
  p.body.traverse((o) => { if (o.isMesh && /hair/.test(o.material.name)) o.visible = false; }); const R = crown.r + 0.008, y = top - 0.075, k = { scale: [1, 1, 1.13] };
  if (L.veil) {
    // Over the hair, down both sides of the face and under the chin; then a long end over the chest and the shoulders.
    const o = { mat: 'bz-kapra', color: L.veil }, ease = (k) => k * k * (3 - 2 * k);
    add(p.b.Head, (m) => m.sheet((u, v) => {
      const a = (u - 0.5) * 2, w = 1 - v, dome = Math.min(1, w / 0.36) * Q, fall = Math.max(0, (w - 0.36) / 0.64), hang = 1 - 0.36 * ease(clamp((w - 0.24) / 0.16, 0, 1)) + 0.1 * ease(clamp((w - 0.8) / 0.2, 0, 1)), turn = Math.PI + a * Math.PI * hang, big = (R + 0.016 + 0.045 * fall ** 1.5 + 0.004 * Math.sin(u * 31 + w * 6) * fall) * Math.sin(dome);
      return [crown.x + Math.sin(turn) * big, top + 0.014 - (1 - Math.cos(dome)) * 0.082 - fall * 0.275, crown.z + 0.004 + Math.cos(turn) * big * 1.14 - 0.012 * fall];
    }, 40, 16, o));
    if (L.specs) add(p.b.Head, (m) => { /* On the nose: just in front of the face as it is at the eyes. */ const eye = top - 0.133, face = (x) => head.reduce((z, q) => (Math.abs(q.y - eye) < 0.022 && Math.abs(Math.abs(q.x - crown.x) - x) < 0.012 ? Math.max(z, q.z) : z), -9), z = Math.max(face(0.032), face(0.05)) + 0.009, side = (back) => head.reduce((w, q) => (Math.abs(q.y - eye) < 0.02 && Math.abs(q.z - z + back) < 0.014 ? Math.max(w, Math.abs(q.x - crown.x)) : w), 0.056) + 0.004, o = { mat: 'metal', color: '#b98f3a' }; for (const e of [-1, 1]) { m.ring(0.024, 0.0022, { ...o, at: [crown.x + e * 0.032, eye, z] }, 5, 20); let from = [crown.x + e * 0.055, eye + 0.004, z]; for (const back of [0.02, 0.05, 0.08, 0.105]) { const to = [crown.x + e * side(back), eye + 0.005, z - back]; m.bar(from, to, 0.002, o, 4); from = to; } /* the arms, along the temples to the ears */ } m.bar([crown.x - 0.009, eye + 0.004, z + 0.002], [crown.x + 0.009, eye + 0.004, z + 0.002], 0.002, o, 4); });
    // Round the neck and over the chest in folds, with one end thrown back over the shoulder.
    add(p.b.Spine2, (m) => { m.sheet((u, v) => { const a = u * PI2, w = 1 - v, k = Math.sin(w * Q), front = (0.5 + 0.5 * Math.cos(a)) ** 1.5, f = 1 + 0.03 * Math.sin(w * 22 + Math.cos(a) * 2); return [neck.x + Math.sin(a) * (0.082 + 0.13 * k) * f, neck.y + 0.045 - w * (0.1 + 0.24 * front) + 0.02 * (1 - front) * (1 - w), neck.z + 0.01 + Math.cos(a) * (0.088 + 0.062 * k) * f]; }, 36, 16, o); m.sheet((u, v) => { const w = 1 - v; return [neck.x + 0.13 + (u - 0.5) * (0.13 + 0.03 * w), neck.y - 0.03 - w * 0.44, neck.z - 0.135 - 0.025 * Math.sin(w * 2.6) + 0.01 * Math.sin(u * 17 + w * 3)]; }, 10, 6, o); });
    return;
  }
  add(p.b.Head, (m) => m.group([crown.x, y, crown.z], [-0.1, 0, 0], () => {
    if (L.hat === 'topi') { m.tube(R, 0.085, { mat: 'bz-fabric', uv: print(L.print), at: [0, 0.04, 0], ...k }, R * 0.96, 18, true); m.lathe([[R * 0.96, 0.08], [R * 0.7, 0.092], [0, 0.096]], { mat: 'bz-fabric', uv: print(L.print), ...k }, 18); }
    else if (L.hat === 'pakol') { m.ring(R + 0.004, 0.024, { mat: 'bz-kapra', color: L.hatColor, at: [0, 0.02, 0], turn: [Q, 0, 0], scale: [1, 1.13, 1] }, 7, 20); m.lathe([[R, 0.02], [R + 0.03, 0.055], [R + 0.028, 0.07], [R * 0.6, 0.085], [0, 0.088]], { mat: 'bz-kapra', color: L.hatColor, ...k }, 20); }
    else { for (const [a, h, t, b] of [[0.012, 0.0, 0.026, 0.16], [0.018, 0.03, 0.03, -0.18], [0.008, 0.06, 0.028, 0.12], [-0.018, 0.085, 0.026, -0.1]]) m.ring(R + a, t, { mat: 'bz-kapra', color: L.hatColor, at: [0, h, 0], turn: [Q + b, b * 0.6, 0], scale: [1, 1.12, 1] }, 7, 20); m.lathe([[R, 0.07], [R * 0.7, 0.115], [0, 0.125]], { mat: 'bz-kapra', color: L.hatColor, ...k }, 14); m.sheet((u, t) => [(u - 0.5) * 0.09, 0.05 - (1 - t) * 0.3, -R * 1.13 - 0.025 - 0.01 * Math.sin(u * 7)], 4, 3, { mat: 'bz-kapra', color: L.hatColor }); }
  }));
}

/* What each does, as hand positions in front of them: x to their left, y up, z forward. Returns [right, left]. */
const s = Math.sin, c = Math.cos;
const ACTS = {
  pour: (t) => { const k = 0.5 + 0.5 * s(t * 1.1); return [[-0.16, 1.16 + k * 0.3, 0.4], [0.07, 1.06, 0.42]]; }, stir: (t) => [[-0.12 + 0.09 * c(t * 2.4), 1.12, 0.46 + 0.07 * s(t * 2.4)], [0.24, 1.0, 0.34]], fan: (t) => [[-0.1 + 0.13 * s(t * 7), 1.08, 0.42], [0.22, 0.98, 0.36]],
  sort: (t) => { const a = Math.max(0, s(t * 1.5)), b = Math.max(0, -s(t * 1.5)); return [[-0.2 + a * 0.12, 0.98 + a * 0.14, 0.44 - a * 0.08], [0.2 - b * 0.12, 0.98 + b * 0.14, 0.44 - b * 0.08]]; }, talk: (t) => [[-0.24 - 0.06 * s(t * 1.7), 1.12 + 0.1 * s(t * 2.3), 0.36], [0.2, 1.0 + 0.03 * s(t * 1.1), 0.34]], mend: (t) => [[-0.13, 0.66 + 0.08 * s(t * 3.4), 0.42], [0.15, 0.62, 0.4]],
  sew: (t) => [[-0.12, 1.02 + 0.02 * s(t * 9), 0.4 + 0.04 * s(t * 0.8)], [0.12, 1.02, 0.44 + 0.04 * s(t * 0.8)]], comb: (t) => [[-0.1 + 0.05 * s(t * 2), 1.24 + 0.05 * c(t * 4), 0.44], [0.14, 1.22, 0.42]], sweep: (t) => [[-0.02 + 0.24 * s(t * 1.8), 0.82, 0.4], [0.06 + 0.2 * s(t * 1.8), 1.04, 0.3]], sit: (t) => [[-0.17, 0.98 + 0.02 * s(t), 0.36], [0.17, 0.98, 0.36]],
  naan: (t) => { const k = Math.max(0, s(t * 1.3)); return [[-0.14, 1.02 - 0.12 * k, 0.4 + 0.16 * k], [0.14 + 0.05 * s(t * 5), 1.0 + 0.05 * Math.abs(s(t * 5)), 0.4]]; }, call: (t) => { const k = clamp(s(t * 0.9) * 2, 0, 1); return [[-0.3, 1.0 + 0.5 * k + 0.05 * s(t * 6) * k, 0.3], [0.2 - 0.1 * k, 0.96 + 0.42 * k, 0.24]]; },
  laugh: (t) => { const k = clamp(s(t * 0.7) * 2 - 0.4, 0, 1); return [[-0.16 + 0.1 * k * s(t * 9), 0.98 + 0.16 * k, 0.36], [0.16 - 0.1 * k * s(t * 9), 0.98 + 0.12 * k, 0.36]]; }, rest: (t) => [[-0.14, 0.99 + 0.012 * s(t * 1.2), 0.2], [0.14, 0.99 + 0.012 * s(t * 1.2), 0.2]],
  mop: (t) => [[-0.02 + 0.26 * s(t * 1.7), 0.3, 0.56 + 0.05 * c(t * 1.7)], [0.2, 0.62, 0.34]], beg: (t) => [[-0.12, 1.13 + 0.05 * s(t * 2.1), 0.46], [0.27, 0.98, 0.16]], carry: () => [[-0.27, 0.92, 0.2], [0.24, 1.18, 0.34]], sack: () => [null, [0.13, 1.42, 0.13]],
  sing: (t) => [[-0.27 - 0.08 * s(t * 0.9), 1.16 + 0.16 * s(t * 1.35), 0.34 + 0.05 * c(t * 0.9)], [0.1, 1.17 + 0.012 * s(t * 1.8), 0.36]],
};
const TOOL = {
  mop: (m) => m.box(0.3, 0.03, 0.2, { mat: 'cloth', color: '#b9b2a4', at: [0, -0.06, 0.1] }), beg: (m) => { m.lathe([[0, 0], [0.05, 0], [0.085, 0.05], [0.08, 0.05], [0.045, 0.01], [0, 0.008]], { mat: 'metal', color: '#b9bec1', at: [0.02, 0.01, 0.07] }, 14); for (let i = 0; i < 4; i++) m.tube(0.012, 0.004, { mat: 'metal', color: i % 2 ? '#d9b24a' : '#cfd3d6', at: [0.02 + (i % 2) * 0.03, 0.026 + i * 0.003, 0.06 + i * 0.01] }, 0.012, 8); },
  carry: (m) => { m.lathe([[0, 0], [0.1, 0], [0.12, 0.07], [0.075, 0.17], [0.05, 0.19], [0, 0.2]], { mat: 'metal', color: '#c4c9cd', at: [0, -0.3, 0.02] }, 14); m.bar([0.09, -0.24, 0.02], [0.19, -0.13, 0.02], 0.014, { mat: 'metal', color: '#c4c9cd' }, 7); m.wire([[-0.08, -0.16, 0.02], [-0.06, -0.03, 0.02], [0.06, -0.03, 0.02], [0.08, -0.16, 0.02]], 0.008, { mat: 'metal', color: '#555' }, 5, 10); },
  stir: (m) => { m.bar([0, 0.12, -0.05], [0.04, -0.22, 0.12], 0.009, { mat: 'metal', color: '#b9bec1' }); m.ball(0.05, { mat: 'metal', color: '#9aa0a2', at: [0.04, -0.23, 0.13], scale: [1, 0.35, 1] }, 9, 6); }, naan: (m) => m.ball(0.12, { color: '#ecd9b0', at: [0.02, 0.0, 0.1], scale: [1.2, 0.12, 0.9] }, 12, 5), fan: (m) => { m.bar([0, 0, 0], [0, 0.02, 0.16], 0.01, { color: '#8a6b48' }); m.tube(0.13, 0.008, { mat: 'cloth', color: '#c9a765', at: [0, 0.02, 0.27], turn: [0, 0, 0.5] }, 0.13, 14); }, comb: (m) => m.box(0.13, 0.03, 0.008, { color: '#1d1d20', at: [0, 0, 0.05] }),
  pour: (m) => { m.lathe([[0, 0], [0.07, 0], [0.085, 0.05], [0.05, 0.12], [0, 0.13]], { mat: 'metal', color: '#c4c9cd', at: [0.02, -0.16, 0.08] }, 12); m.wire([[-0.03, -0.05, 0.08], [0.0, 0.02, 0.06], [0.07, -0.05, 0.08]], 0.007, { mat: 'metal', color: '#444' }, 5, 8); }, sweep: (m) => { m.bar([0.02, 0.32, -0.12], [0, -0.35, 0.12], 0.014, { color: '#8a6b48' }); m.add(new THREE.ConeGeometry(0.13, 0.5, 9), { mat: 'cloth', color: '#c9a765', at: [-0.02, -0.56, 0.2], turn: [-0.35, 0, 0], scale: [1, 1, 0.45] }); }, mend: (m) => m.bar([0, 0.03, -0.02], [0.05, -0.12, 0.12], 0.012, { mat: 'metal', color: '#888' }),
};
/** In the left hand: a crutch, a rack of tea glasses, the neck of a sack. */
const LEFT = {
  beg: (m) => { const w = { color: '#8a6b48' }; m.bar([0, -0.96, 0.02], [0, 0.36, -0.03], 0.016, w); m.bar([-0.02, 0.37, -0.1], [-0.02, 0.37, 0.05], 0.022, { mat: 'cloth', color: '#8b2f3a' }, 8); m.bar([-0.05, 0.01, 0], [0.05, 0.01, 0], 0.014, w); },
  carry: (m) => { const o = { mat: 'metal', color: '#9aa0a2' }; m.ring(0.13, 0.006, { ...o, at: [0, -0.14, 0.05], turn: [Q, 0, 0] }, 5, 18); for (const a of [0, 2.1, 4.2]) m.bar([Math.cos(a) * 0.13, -0.14, 0.05 + Math.sin(a) * 0.13], [0, 0.0, 0.03], 0.005, o, 5); for (let i = 0; i < 6; i++) m.tube(0.026, 0.075, { mat: 'gloss', color: i % 3 ? '#c98a4a' : '#dfe9e4', at: [Math.cos(i * 1.05) * 0.1, -0.14, 0.05 + Math.sin(i * 1.05) * 0.1] }, 0.03, 9); },
  sack: (m) => { const o = { mat: 'cloth', color: '#b79f78' }; m.bar([0, 0, 0.02], [0.04, 0.02, -0.16], 0.03, o, 8); m.ball(0.27, { ...o, at: [0.06, -0.26, -0.4], scale: [0.95, 1.2, 0.82] }, 14, 10); m.box(0.16, 0.12, 0.03, { mat: 'cloth', color: '#4f7a8a', at: [0.1, -0.2, -0.62], turn: [0.1, 0.1, 0.2] }); },
};
/** The little singer's phone, with the clip on it: where its screen is in his hand, and how big. */
const PHONE = { y: 0.05, z: 0.062, w: 0.2, h: 0.1125 }; LEFT.sing = (m) => m.box(PHONE.w + 0.024, PHONE.h + 0.016, 0.014, { mat: 'gloss', color: '#15161a', at: [0, PHONE.y, PHONE.z - 0.009] });
const SITS = /^(sit|laugh)$/;
const A = new THREE.Vector3(), F = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), X = new THREE.Vector3();
class Local {
  constructor(f, n, tools) {
    const L = LOOK[f.look]; Object.assign(this, { f, n, L, s: f, t: n * 1.7, duck: 0, low: 0, owed: 0, bumped: 0, look: 0, out: false, mode: 0, speed: 0 }); const p = (this.p = new Person(L.body)); this.shadow = []; p.root.updateMatrixWorld(true); const hip = new THREE.Vector3().setFromMatrixPosition(p.b.Pelvis.matrixWorld).y;
    p.body.traverse((o) => { if (!o.isMesh) return; const k = o.material.name; if (/body/.test(k)) { o.material.map = clothes(f.look, L); this.shadow.push(o); } else { if (/head/.test(k)) { o.material.map = face(f.look, L); if (L.bald) bald(o); } if ((L.veil || L.bald) && /hair/.test(k)) o.visible = false; o.castShadow = false; } o.material.color.setScalar(f.y > 0 ? 0.86 : 1); });
    this.sits = SITS.test(f.act); wear(p, L, tools, this.sits || f.act === 'rest'); const small = (this.small = f.kid ? 0.68 : f.woman ? 0.93 : 1); p.root.scale.setScalar(small); this.up = this.sits ? 0.53 - hip : f.act === 'rest' ? 0.6 - hip * small : 0; this.stand();
    const held = (set) => { if (!set[f.act]) return null; const m = new Make(), g = new THREE.Group(); set[f.act](m); for (const q of m.parts) g.add(tools.meshOf(q)); p.root.add(g); return g; }; this.tool = held(TOOL); this.left = held(LEFT);
  }
  get x() { return this.p.root.position.x; } get y() { return this.s.y ?? 0; } get z() { return this.p.root.position.z; }
  /** Where they belong, on their feet (or their seat). */
  stand() { const { s: q, p } = this; p.root.position.set(q.x, (q.y ?? 0) + this.up, q.z); p.root.rotation.set(0, q.yaw ?? this.f.turn, 0); }
  fall() { this.out = true; this.duck = 0; if (this.f.act !== 'rest') this.p.fall(); this.show(false); }
  rise() { if (!this.out) return; this.out = false; this.p.stand(); this.low = 0; this.stand(); this.show(true); }
  /** Where the screen in his hand is, and which way it faces. */
  get screen() { const r = this.p.root; r.updateWorldMatrix(true, false); const at = r.localToWorld(new THREE.Vector3(this.left.position.x, this.left.position.y + PHONE.y, this.left.position.z + PHONE.z)); return { x: at.x, y: at.y, z: at.z, turn: r.rotation.y, w: PHONE.w * this.small, h: PHONE.h * this.small }; }
  show(on) { if (this.tool) this.tool.visible = on; if (this.left) this.left.visible = on; }
  reach(side, [x, y, z], over) { const p = this.p, e = side === 'R' ? 1 : -1, q = p.root.quaternion; p.root.localToWorld(A.set(x, y, z)); F.set(over ? e * 0.7 : e * 0.25, over ? 0.3 : -0.35, over ? -0.4 : 1).normalize().applyQuaternion(q); T.set(e, 0.5, 0).normalize().applyQuaternion(q); P.set(-e * 0.8, over ? 0.1 : -1, over ? 0.5 : -0.3).applyQuaternion(q); p.arm(side, A, F, T, P); }
  /** Both feet flat and side by side: the animation's own resting pose is a fighter's, one leg back. `k`: how much of it. */
  plant(k) {
    const { p } = this, r = p.root, at = (b) => r.worldToLocal(new THREE.Vector3().setFromMatrixPosition(p.b[b].matrixWorld)); r.updateMatrixWorld(true); const mid = at('Pelvis');
    for (const [d, e] of [['L', 1], ['R', -1]]) {
      const hip = at(`${d}_Thigh`), knee = at(`${d}_Calf`), foot = at(`${d}_Foot`), a = hip.distanceTo(knee), b = knee.distanceTo(foot), to = foot.clone().lerp(new THREE.Vector3(mid.x + e * 0.115, 0.095, mid.z - 0.02), k), line = to.clone().sub(hip), n = Math.min(line.length(), (a + b) * 0.999); line.normalize();
      const x = (a * a - b * b + n * n) / (2 * n), y = Math.sqrt(Math.max(0, a * a - x * x)), front = new THREE.Vector3(e * 0.12, 0, 1), bent = front.addScaledVector(line, -front.dot(line)).normalize().multiplyScalar(y).addScaledVector(line, x).add(hip);
      p.point(p.b[`${d}_Thigh`], p.b[`${d}_Calf`], r.localToWorld(bent)); p.point(p.b[`${d}_Calf`], p.b[`${d}_Foot`], r.localToWorld(line.multiplyScalar(n).add(hip)));
      const f = p.b[`${d}_Foot`], toe = f.children.find((c) => c.isBone); if (toe && k > 0.5) { const o = new THREE.Vector3().setFromMatrixPosition(f.matrixWorld), l = o.distanceTo(new THREE.Vector3().setFromMatrixPosition(toe.matrixWorld)); r.worldToLocal(o); p.point(f, toe, r.localToWorld(new THREE.Vector3(o.x + e * l * 0.2, 0.025, o.z + l))); }
    }
  }
  hang(g, bone) { if (!g) return; this.p.root.worldToLocal(A.setFromMatrixPosition(this.p.b[bone].matrixWorld)); g.position.copy(A); }
  update(dt, eye) {
    const { p, f, s: q } = this, { act } = f, right = X.set(1, 0, 0); this.t += dt; this.duck = Math.max(0, this.duck - dt); this.bumped = Math.max(0, this.bumped - dt);
    if (this.out && act !== 'rest') { p.root.position.y = Math.max(q.y ?? 0, p.root.position.y - dt * 1.6); p.root.rotation.z *= 1 - Math.min(1, dt * 8); p.update(dt); return; }
    if (goes(f)) { const k = 1 - Math.exp(-dt * 14); p.root.position.set(q.x, p.root.position.y + ((q.y ?? 0) - p.root.position.y) * k, q.z); p.root.rotation.y = q.yaw ?? f.turn; }
    const scared = this.duck > 0 && this.mode !== 1, squat = act === 'mend' ? 0.92 : act === 'mop' ? 1 : 0; this.low += ((scared ? 1 : squat) - this.low) * (1 - Math.exp(-dt * (scared ? 9 : 3))); const still = this.sits || act === 'rest';
    const pace = f.kid ? this.speed / this.small : this.speed; p.update(dt, { speed: still ? 0 : pace, ahead: pace, run: this.mode === 1, crouch: still ? 0 : this.low }); if (f.kid) { p.b.Head.scale.setScalar(1.32); p.b.Head.updateWorldMatrix(false, true); } right.applyQuaternion(p.root.quaternion); const side = right.clone();
    const fold = (d, up, down) => { p.spin(p.b[`${d}_Thigh`], side, up); p.b[`${d}_Thigh`].updateWorldMatrix(false, true); p.spin(p.b[`${d}_Calf`], side, down); };
    if (act === 'rest') { // Propped up on her pillows, legs along the bed.
      const to = (x, y, z) => p.root.localToWorld(A.set(x, y, z)).clone(), h = p.root.worldToLocal(A.setFromMatrixPosition(p.b.Pelvis.matrixWorld)).clone(); for (const [d, e] of [['L', 1], ['R', -1]]) { p.point(p.b[`${d}_Thigh`], p.b[`${d}_Calf`], to(h.x + e * 0.1, h.y + 0.02, h.z + 0.6)); p.point(p.b[`${d}_Calf`], p.b[`${d}_Foot`], to(h.x + e * 0.1, h.y - 0.02, h.z + 1.4)); } p.b.Pelvis.updateWorldMatrix(false, true); const back = this.out ? -0.95 : -0.2 - 0.2 * this.low; this.back = (this.back ?? back) + (back - (this.back ?? back)) * (1 - Math.exp(-dt * 5)); p.spin(p.b.Spine, side, this.back); p.b.Spine.updateWorldMatrix(false, true); if (this.out) { p.spin(p.b.Head, F.set(0, 0, 1).applyQuaternion(p.root.quaternion), 0.5); return; }
    } else if (this.sits) { for (const d of ['L', 'R']) fold(d, -1.38, 1.4); p.b.Pelvis.updateWorldMatrix(false, true); }
    else if (!f.beg && this.low < 0.9) this.plant(1 - this.low);
    // The bad leg: a dip and a lean on every other step. It gets better by itself when there is shooting.
    const limp = f.beg && this.mode !== 1 ? Math.min(1, this.speed / 1.2) : 0; if (f.beg) { const a = p.phase * PI2; p.root.rotation.z = limp * (0.07 + 0.09 * Math.sin(a)); p.root.position.y = (q.y ?? 0) - limp * 0.03 * (1 + Math.sin(a)); p.spin(p.b.L_Calf, side, 0.32 * Math.max(limp, this.mode === 1 ? 0 : 0.5)); p.root.updateMatrixWorld(true); }
    const bend = this.sits ? 0.12 + this.low * 0.7 : { sweep: 0.35, sort: 0.2, stir: 0.12, sew: 0.22, fan: 0.12, naan: 0.24, mop: 0.62, beg: this.mode === 1 ? 0 : 0.26, sack: 0.2 }[act] ?? 0.04, laughs = act === 'laugh' ? clamp(Math.sin(this.t * 0.7) * 2 - 0.4, 0, 1) : 0;
    if (!scared || this.sits) {
      if (act !== 'rest') { p.spin(p.b.Spine, side, bend - laughs * 0.22 + laughs * 0.05 * Math.sin(this.t * 11)); p.b.Spine.updateWorldMatrix(false, true); } let to = 0.28 * Math.sin(this.t * 0.45) * (act === 'talk' ? 1.5 : 0.7);
      // They look at you when you come close.
      if (eye && !laughs) { const dx = eye.x - this.x, dz = eye.z - this.z, a = Math.atan2(dx, dz) - p.root.rotation.y, b = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.hypot(dx, dz) < 3.6 && Math.abs(b) < 1.7) to = clamp(b, -1.05, 1.05); } this.look += (to - this.look) * (1 - Math.exp(-dt * 5));
      p.spin(p.b.Head, side, (act === 'rest' ? 0.12 : 0.1 - bend * 0.5) + 0.05 * Math.sin(this.t * 0.7) - laughs * 0.3); p.spin(p.b.Head, F.set(0, 1, 0), this.look); if (act === 'sing') p.spin(p.b.Head, F.set(0, 0, 1).applyQuaternion(p.root.quaternion), 0.13 * Math.sin(this.t * 1.35)); p.b.Head.updateWorldMatrix(false, true);
    }
    const busy = !scared && this.mode !== 1; this.show(busy);
    if (scared) { const h = p.root.worldToLocal(A.setFromMatrixPosition(p.b.Head.matrixWorld)).clone(); this.reach('R', [h.x - 0.11, h.y + 0.13, h.z + 0.03], true); this.reach('L', [h.x + 0.11, h.y + 0.13, h.z + 0.03], true); }
    else if (busy) { const [r, l] = ACTS[act](this.t); if (this.bumped > 0) this.reach('R', [-0.26, 1.3 + 0.08 * Math.sin(this.t * 9), 0.4]); else if (r) this.reach('R', r); if (l) this.reach('L', l); this.hang(this.tool, 'R_Finger2'); this.hang(this.left, 'L_Finger2'); }
  }
}
export function bazaarFolk(group, { calm, small, ...tools }) {
  detail = small ? 256 : 512; const all = folk.map((f, n) => { const l = new Local(f, n, tools); group.add(l.p.root); l.update(0.5); return l; }), view = new THREE.Frustum(), m = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 2.2), FAR = small ? 17 : 30; let turn = 0;
  return {
    all,
    /** Takes everyone's places from the match (online.js), or puts them back when there is none. */
    follow(list) { for (const l of all) { l.s = list?.[l.n] ?? l.f; l.speed = 0; l.mode = 0; l.duck = 0; if (l.out && !l.s.down) l.rise(); else l.stand(); if (l.s.down && !l.out) { l.fall(); l.p.update(3); } } },
    hit(n, what) { const l = all[n]; if (!l) return; if (what === 'out') { l.p.hurt(); l.fall(); } else if (what === 'hurt') { l.p.hurt(); if (!l.f.beg) l.duck = 3; } else if (what === 'up') l.rise(); },
    /** Somebody walked into them. */
    bump(l) { l.bumped = 1.6; },
    update(dt, _, camera) {
      turn++; if (camera) view.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      all.forEach((l, i) => {
        const q = l.s, d = camera ? Math.hypot(q.x - camera.position.x, q.z - camera.position.z) : 0; l.speed += ((goes(l.f) ? q.speed ?? 0 : 0) - l.speed) * Math.min(1, dt * 9); l.mode = q.mode === 1 ? 1 : 0; if (q.mode === 2) l.duck = Math.max(l.duck, 0.2);
        ball.center.set(q.x, (q.y ?? 0) + 0.9, q.z); const seen = !q.gone && d < FAR && (d < 5 || view.intersectsSphere(ball)); l.p.root.visible = seen; for (const o of l.shadow) o.castShadow = d < 10;
        l.owed += dt; if (!seen || (calm && !l.out && !goes(l.f) && !l.duck && l.low < 0.01 && l.t > 1) || (d > 13 && (turn + i) % (d > 20 ? 4 : 3))) { if (!seen) { l.duck = Math.max(0, l.duck - dt); l.owed = Math.min(l.owed, 0.1); } return; } l.update(Math.min(l.owed, 0.1), d < 6 ? camera?.position : null); l.owed = 0;
      });
    },
    /** Something loud at x, z: whoever is close covers their head for a few seconds. */
    scare(x, z) { for (const l of all) { const d = Math.hypot(l.s.x - x, l.s.z - z); if (d < 9 && !l.out && !l.f.beg) l.duck = Math.max(l.duck, 2.6 + (9 - d) * 0.2); } },
  };
}
