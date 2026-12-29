// The people of the bazaar: shopkeepers, a cook, a tyre man, an old man on his charpai. They are the same bodies the
// players use, in shalwar kameez painted over their clothes. Drawn only: nobody can hit them and the match never
// knows about them. When something loud happens nearby they duck, then go back to work.
import * as THREE from 'three';
import { pictureOf } from './assets.js';
import { Make, seeded } from './make.js';
import { Person } from './people.js';
import { folk } from '@/lib/office-live/arena/map.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), Q = Math.PI / 2;
/** body: whose body it is. vest: a waistcoat over the kameez. beard: 1 moustache, 2 beard, 3 white beard. */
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
};
// Where the hands start in each body's picture, going down the sleeve.
const WRIST = { '07': 0.835, '08': 0.732, 10: 0.835, '04': 0.835 }, SKIN = { '07': [0.8, 0.68, 0.58], '08': [0.8, 0.68, 0.6], 10: [0.84, 0.74, 0.66], '04': [0.96, 0.92, 0.88] };

const pictures = {};
const texture = (key, name, size, draw) => (pictures[key] ??= (() => { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true }), im = pictureOf(name)?.image; if (im) x.drawImage(im, 0, 0, size, size); draw(x, size); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })());
/** The clothes, in new colours but with their own folds. */
const clothes = (k, L) => texture(`${k}-body`, `${L.body}-body-c`, 512, (x, n) => {
  const d = x.getImageData(0, 0, n, n), p = d.data, hex = (h) => { const v = parseInt(h.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }, to = [null, hex(L.shalwar), hex(L.kameez), hex(L.vest ?? L.kameez), [92, 62, 40]], sum = [0, 0, 0, 0, 0], many = [0, 0, 0, 0, 0], kind = new Uint8Array(n * n), skin = SKIN[L.body];
  for (let i = 0; i < n * n; i++) {
    const u = (i % n) / n, v = Math.floor(i / n) / n, side = Math.abs(u - 0.5), r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2], red = r > g * 1.35 && r > b * 1.35; let z;
    if (side > (v < 0.41 ? 0.215 : 0.29) && v < 0.43) z = 1; else if (side > 0.17 && side < 0.29 && v > 0.76) z = 4; else if (side > 0.19 && v > 0.43) z = v < WRIST[L.body] ? 2 : 0; else z = L.vest && !(L.body === '07' ? red || v > 0.8 : v > 0.8 || (side < 0.07 && v > 0.33 && v < 0.62)) ? 3 : 2;
    kind[i] = z; const l = (r + g + b) / 3; if (l > 8) { sum[z] += l; many[z]++; }
  }
  for (let i = 0; i < n * n; i++) { const z = kind[i], j = i * 4; if (!z) { for (let c = 0; c < 3; c++) p[j + c] *= skin[c]; continue; } const l = (p[j] + p[j + 1] + p[j + 2]) / 3 / Math.max(12, sum[z] / Math.max(1, many[z])), k = clamp(0.35 + l * 0.65, 0.5, 1.16); for (let c = 0; c < 3; c++) p[j + c] = to[z][c] * k; }
  x.putImageData(d, 0, 0);
});
const face = (k, L) => texture(`${k}-head`, `${L.body}-head-c`, 512, (x, n) => {
  const d = x.getImageData(0, 0, n, n), p = d.data, skin = SKIN[L.body]; for (let i = 0; i < p.length; i += 4) { if (i / 4 / n > n * 0.6) break; for (let c = 0; c < 3; c++) p[i + c] *= skin[c]; } x.putImageData(d, 0, 0); if (!L.beard || !/07|08/.test(L.body)) return;
  // Hair by hair: a moustache, and along the jaw for a beard.
  const r = seeded(k.length * 31 + 7), white = L.beard === 3, hair = (u, v, lean) => { const l = (0.008 + r() * 0.012) * n; x.strokeStyle = white ? `rgba(${215 + r() * 35},${210 + r() * 35},${200 + r() * 35},.7)` : `rgba(${22 + r() * 22},${15 + r() * 14},${12 + r() * 10},.62)`; x.lineWidth = 1 + r(); x.beginPath(); x.moveTo(u * n, v * n); x.lineTo(u * n + lean * l, v * n + l); x.stroke(); };
  for (let i = 0; i < 260; i++) { const s = r() * 2 - 1; hair(0.497 + s * 0.068, 0.376 + Math.abs(s) * 0.016 + r() * 0.012, s * 1.4); }
  if (L.beard > 1) for (let i = 0; i < 3400; i++) { const s = r() * 2 - 1, a = Math.abs(s), low = 0.535 - a ** 2.2 * 0.1, top = a > 0.34 ? 0.44 - (a - 0.34) * 0.14 : 0.43; hair(0.497 + s * 0.225, top + (low - top) * r(), s * 0.5); }
});

/** What they wear that isn't painted on, built round the standing body and then hung on its bones. */
function wear(p, L, { meshOf, print }) {
  const add = (bone, fn) => { const m = new Make(); fn(m); for (const part of m.parts) { const mesh = meshOf(part); p.root.add(mesh); mesh.updateMatrixWorld(true); bone.attach(mesh); mesh.castShadow = false; } };
  const w = new THREE.Vector3(), at = (n) => w.setFromMatrixPosition(p.b[n].matrixWorld).clone(), hip = at('Pelvis'), neck = at('Neck');
  // The long tail of the kameez, front and back, open at the sides.
  add(p.b.Pelvis, (m) => { for (const s of [1, -1]) m.sheet((u, v) => { const a = (u - 0.5) * Math.PI * 0.98, y = 1 - v, rx = 0.185 + y * 0.085, rz = 0.125 + y * 0.085, f = 1 + 0.035 * y * Math.sin(u * 19 + s); return [hip.x + s * Math.sin(a) * rx * f, hip.y + 0.1 - y * 0.56, hip.z + s * Math.cos(a) * rz * f + 0.005]; }, 16, 5, { mat: 'bz-kapra', color: L.kameez }); });
  if (L.cloth !== undefined) add(p.b.Spine2, (m) => { const path = new THREE.CatmullRomCurve3([[-0.13, 1.02, 0.175], [-0.135, 1.28, 0.17], [-0.12, neck.y + 0.005, 0.07], [-0.07, neck.y + 0.045, -0.06], [0.07, neck.y + 0.045, -0.06], [0.12, neck.y + 0.005, 0.07], [0.135, 1.28, 0.17], [0.13, 1.1, 0.175]].map(([x, y, z]) => new THREE.Vector3(x + neck.x, y, z + neck.z))); m.sheet((u, v) => { const q = path.getPoint(u), f = 1 - Math.sin(u * Math.PI) * 0.35; return [q.x + (v - 0.5) * 0.13 * f * (u < 0.5 ? 1 : -1) * Math.cos(u * Math.PI) ** 2, q.y + (v - 0.5) * 0.09 * Math.sin(u * Math.PI), q.z + 0.012 * Math.sin(v * 9)]; }, 22, 4, { mat: 'bz-fabric', uv: print(L.cloth) }); });
  if (!L.hat) return; let top = 0; const v = new THREE.Vector3(), crown = { x: 0, z: 0, n: 0, r: 0 }, head = []; p.body.traverse((o) => { if (!o.isMesh || !/head/.test(o.material.name)) return; for (let i = 0; i < o.geometry.attributes.position.count; i += 2) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); head.push(v.clone()); top = Math.max(top, v.y); } }); for (const q of head) if (q.y > top - 0.09) { crown.x += q.x; crown.z += q.z; crown.n++; } crown.x /= crown.n; crown.z /= crown.n; for (const q of head) if (q.y > top - 0.09) crown.r = Math.max(crown.r, Math.hypot(q.x - crown.x, (q.z - crown.z) * 0.86));
  p.body.traverse((o) => { if (o.isMesh && /hair/.test(o.material.name)) o.visible = false; }); const R = crown.r + 0.008, y = top - 0.075, k = { scale: [1, 1, 1.13] };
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
};
const TOOL = {
  stir: (m) => { m.bar([0, 0.12, -0.05], [0.04, -0.22, 0.12], 0.009, { mat: 'metal', color: '#b9bec1' }); m.ball(0.05, { mat: 'metal', color: '#9aa0a2', at: [0.04, -0.23, 0.13], scale: [1, 0.35, 1] }, 9, 6); }, fan: (m) => { m.bar([0, 0, 0], [0, 0.02, 0.16], 0.01, { color: '#8a6b48' }); m.tube(0.13, 0.008, { mat: 'cloth', color: '#c9a765', at: [0, 0.02, 0.27], turn: [0, 0, 0.5] }, 0.13, 14); }, comb: (m) => m.box(0.13, 0.03, 0.008, { color: '#1d1d20', at: [0, 0, 0.05] }),
  pour: (m) => { m.lathe([[0, 0], [0.07, 0], [0.085, 0.05], [0.05, 0.12], [0, 0.13]], { mat: 'metal', color: '#c4c9cd', at: [0.02, -0.16, 0.08] }, 12); m.wire([[-0.03, -0.05, 0.08], [0.0, 0.02, 0.06], [0.07, -0.05, 0.08]], 0.007, { mat: 'metal', color: '#444' }, 5, 8); }, sweep: (m) => { m.bar([0.02, 0.32, -0.12], [0, -0.35, 0.12], 0.014, { color: '#8a6b48' }); m.add(new THREE.ConeGeometry(0.13, 0.5, 9), { mat: 'cloth', color: '#c9a765', at: [-0.02, -0.56, 0.2], turn: [-0.35, 0, 0], scale: [1, 1, 0.45] }); }, mend: (m) => m.bar([0, 0.03, -0.02], [0.05, -0.12, 0.12], 0.012, { mat: 'metal', color: '#888' }),
};
const A = new THREE.Vector3(), F = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), X = new THREE.Vector3();
class Local {
  constructor(f, i, tools) {
    const L = LOOK[f.look]; this.f = f; this.t = i * 1.7; this.duck = 0; this.low = 0; this.owed = 0; const p = (this.p = new Person(L.body)); this.shadow = []; p.root.updateMatrixWorld(true); const hip = new THREE.Vector3().setFromMatrixPosition(p.b.Pelvis.matrixWorld).y;
    p.body.traverse((o) => { if (!o.isMesh) return; const n = o.material.name; if (/body/.test(n)) { o.material.map = clothes(f.look, L); this.shadow.push(o); } else { if (/head/.test(n)) o.material.map = face(f.look, L); o.castShadow = false; } o.material.color.setScalar(f.y > 0 ? 0.86 : 1); });
    wear(p, L, tools); this.sits = f.act === 'sit'; p.root.position.set(f.x, (f.y ?? 0) + (this.sits ? 0.53 - hip : 0), f.z); p.root.rotation.y = f.turn;
    if (TOOL[f.act]) { const m = new Make(); TOOL[f.act](m); this.tool = new THREE.Group(); for (const q of m.parts) this.tool.add(tools.meshOf(q)); p.root.add(this.tool); }
  }
  reach(side, [x, y, z], over) { const p = this.p, e = side === 'R' ? 1 : -1, q = p.root.quaternion; p.root.localToWorld(A.set(x, y, z)); F.set(over ? e * 0.7 : e * 0.25, over ? 0.3 : -0.35, over ? -0.4 : 1).normalize().applyQuaternion(q); T.set(e, 0.5, 0).normalize().applyQuaternion(q); P.set(-e * 0.8, over ? 0.1 : -1, over ? 0.5 : -0.3).applyQuaternion(q); p.arm(side, A, F, T, P); }
  update(dt) {
    const p = this.p, f = this.f; this.t += dt; this.duck = Math.max(0, this.duck - dt); const scared = this.duck > 0; this.low += ((scared ? 1 : f.act === 'mend' ? 0.92 : 0) - this.low) * (1 - Math.exp(-dt * (scared ? 9 : 3))); p.update(dt, { crouch: this.sits ? 0 : this.low });
    const right = X.set(1, 0, 0).applyQuaternion(p.root.quaternion).clone(), bend = this.sits ? 0.12 + this.low * 0.7 : { sweep: 0.35, sort: 0.2, stir: 0.12, sew: 0.22, fan: 0.12 }[f.act] ?? 0.04;
    if (this.sits) { for (const d of ['L', 'R']) { p.spin(p.b[`${d}_Thigh`], right, -1.38); p.b[`${d}_Thigh`].updateWorldMatrix(false, true); p.spin(p.b[`${d}_Calf`], right, 1.4); } p.b.Pelvis.updateWorldMatrix(false, true); }
    if (!scared || this.sits) { p.spin(p.b.Spine, right, bend); p.b.Spine.updateWorldMatrix(false, true); p.spin(p.b.Head, right, 0.1 + 0.05 * Math.sin(this.t * 0.7)); p.spin(p.b.Head, F.set(0, 1, 0), 0.28 * Math.sin(this.t * 0.45) * (f.act === 'talk' || this.sits ? 1.5 : 0.7)); p.b.Head.updateWorldMatrix(false, true); }
    if (scared) { const h = p.root.worldToLocal(A.setFromMatrixPosition(p.b.Head.matrixWorld)).clone(); this.reach('R', [h.x - 0.11, h.y + 0.13, h.z + 0.03], true); this.reach('L', [h.x + 0.11, h.y + 0.13, h.z + 0.03], true); if (this.tool) this.tool.visible = false; }
    else { const [r, l] = ACTS[f.act](this.t); this.reach('R', r); this.reach('L', l); if (this.tool) { this.tool.visible = true; p.root.worldToLocal(A.setFromMatrixPosition(p.b.R_Finger2.matrixWorld)); this.tool.position.copy(A); } }
  }
}
export function bazaarFolk(group, { calm, small, ...tools }) {
  const all = folk.filter((_, i) => !small || i % 2 === 0).map((f, i) => { const l = new Local(f, i, tools); group.add(l.p.root); l.update(0.5); return l; }), view = new THREE.Frustum(), m = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 2.2); let turn = 0;
  return {
    update(dt, _, camera) {
      turn++; if (camera) view.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      all.forEach((l, i) => {
        const f = l.f, d = camera ? Math.hypot(f.x - camera.position.x, f.z - camera.position.z) : 0; ball.center.set(f.x, (f.y ?? 0) + 0.9, f.z); const seen = d < 25 && (d < 5 || view.intersectsSphere(ball)); l.p.root.visible = seen; for (const o of l.shadow) o.castShadow = d < 10;
        l.owed += dt; if (!seen || (calm && !l.duck && l.low < 0.01 && l.t > 1) || (d > 13 && (turn + i) % 3)) { if (!seen) { l.duck = Math.max(0, l.duck - dt); l.owed = 0; } return; } l.update(Math.min(l.owed, 0.1)); l.owed = 0;
      });
    },
    /** Something loud at x, z: whoever is close covers their head for a few seconds. */
    scare(x, z) { for (const l of all) { const d = Math.hypot(l.f.x - x, l.f.z - z); if (d < 9) l.duck = Math.max(l.duck, 2.6 + (9 - d) * 0.2); } },
  };
}
