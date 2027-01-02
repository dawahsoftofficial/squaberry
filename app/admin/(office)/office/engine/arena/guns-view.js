// The guns, pointing along -z with the trigger hand at the middle, and how each is held. Five are real models; the
// knife and the flamethrower are built here.
import * as THREE from 'three';
import { material, model } from './assets.js';
import { Make } from './make.js';
import { plain } from './world-view.js';
import { ORDER } from '@/lib/office-live/arena/guns.mjs';

// at = where the grip sits from the right shoulder [right, up, forward]; r and l = trigger and support hands:
// the point in the palm, the way the fingers go and the way the thumb goes; blade = how far the chest turns side-on.
const TRIGGER = { at: [0.005, -0.045, 0.012], f: [-0.12, -0.42, -0.9], t: [-0.1, 0.9, -0.42] };
const UNDER = (y, z) => ({ at: [0, y, z], f: [0.55, 0.35, -0.72], t: [-0.8, 0.25, -0.5] });
export const HOLD = {
  pistol: { at: [-0.15, 0.02, 0.47], blade: 0, r: { ...TRIGGER }, l: { at: [-0.018, -0.06, -0.012], f: [0.5, -0.25, -0.82], t: [-0.15, 0.95, -0.3] }, mag: [0, -0.18, 0], muzzle: [0, 0.035, -0.19], fp: [0.12, -0.13, -0.42], sight: [0, -0.062, -0.36], brass: [0.02, 0.035, -0.02] },
  shotgun: { at: [-0.03, -0.04, 0.24], blade: -0.45, r: TRIGGER, l: UNDER(-0.03, -0.4), mag: [0, -0.1, -0.1], muzzle: [0, 0.03, -0.79], fp: [0.13, -0.16, -0.3], sight: [0, -0.066, -0.24], brass: [0.03, 0.02, -0.08] },
  smg: { at: [-0.03, -0.04, 0.24], blade: -0.4, r: TRIGGER, l: UNDER(-0.015, -0.3), mag: [0, -0.2, -0.14], muzzle: [0, 0.035, -0.6], fp: [0.13, -0.16, -0.27], sight: [0, -0.078, -0.2], brass: [0.03, 0.04, -0.1] },
  sniper: { at: [-0.03, -0.04, 0.25], blade: -0.5, r: TRIGGER, l: UNDER(-0.035, -0.3), mag: [0, -0.08, -0.1], muzzle: [0, 0.03, -0.92], fp: [0.13, -0.16, -0.27], sight: [0, -0.08, -0.2], brass: [0.03, 0.04, -0.06] },
  rocket: { at: [-0.02, 0.03, 0.2], blade: -0.3, r: TRIGGER, l: { at: [0, -0.03, -0.2], f: [0.3, -0.4, -0.85], t: [-0.2, 0.9, -0.3] }, mag: [0, 0.03, -0.75], muzzle: [0, 0.03, -0.98], fp: [0.23, -0.2, -0.3], sight: [0.13, -0.15, -0.26], brass: null },
  flame: { at: [-0.03, -0.06, 0.24], blade: -0.4, r: TRIGGER, l: UNDER(-0.03, -0.3), mag: [0, -0.16, -0.05], muzzle: [0, 0.035, -0.74], fp: [0.17, -0.19, -0.3], sight: [0.08, -0.13, -0.26], brass: null },
  knife: { at: [-0.1, -0.2, 0.36], blade: -0.25, r: { at: [0.014, -0.014, 0.012], f: [-0.75, -0.35, -0.5], t: [-0.35, 0.35, -0.87] }, l: { at: [-0.3, -0.16, 0.1], f: [0.4, 0.3, -0.85], t: [-0.3, 0.9, 0.2] }, mag: null, muzzle: [0, 0, -0.24], fp: [0.2, -0.17, -0.42], sight: [0.12, -0.12, -0.42], brass: null },
};
/** A pair of jump boots, standing side by side, with springs under the heels. */
export function boots() {
  const m = new Make(); for (const s of [-1, 1]) m.group([s * 0.085, 0.055, 0], [0, -s * 0.12, 0], () => {
    m.round(0.1, 0.028, 0.29, 0.012, { color: '#1a1b1e', at: [0, 0.014, 0.035] }); m.round(0.096, 0.085, 0.17, 0.034, { mat: 'gloss', color: '#e2602a', at: [0, 0.066, 0.09] }); m.round(0.092, 0.24, 0.125, 0.03, { mat: 'gloss', color: '#e2602a', at: [0, 0.15, -0.045] }); m.round(0.1, 0.035, 0.134, 0.014, { color: '#f4f1ea', at: [0, 0.262, -0.045] });
    for (let i = 0; i < 3; i++) m.round(0.102, 0.017, 0.05, 0.006, { color: '#26282b', at: [0, 0.112 + i * 0.05, 0.022 - i * 0.004] }); for (const z of [-0.07, 0.12]) { for (let i = 0; i < 4; i++) m.ring(0.03, 0.0045, { mat: 'metal', color: '#c9d2da', at: [0, -0.006 - i * 0.013, z], turn: [Math.PI / 2, 0, 0] }, 6, 14); m.tube(0.036, 0.007, { mat: 'metal', color: '#8a939b', at: [0, -0.051, z] }); }
  }); const g = new THREE.Group(); for (const { mat, geo } of m.parts) { const mesh = new THREE.Mesh(geometry(geo), material(mat)); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); } return g;
}
const geometry = (geo) => { const g = new THREE.BufferGeometry(); for (const [n, a, size] of [['position', geo.pos, 3], ['normal', geo.nor, 3], ['uv', geo.uv, 2], ['color', geo.rgb, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, size)); g.setIndex(geo.idx); return g; };
const BUILT = {
  knife() {
    const m = new Make(), edge = [0, Math.PI / 2, 0], steel = { mat: 'metal', color: '#6f767d' };
    m.cut([[0.045, -0.012], [0.19, -0.012], [0.235, 0.012], [0.205, 0.0155], [0.045, 0.0155]], 0.0035, { ...steel, at: [-0.0018, 0, 0], turn: edge }, 0.0012); m.cut([[0.05, -0.0135], [0.185, -0.0135], [0.22, 0.0], [0.05, -0.004]], 0.0012, { mat: 'metal', color: '#aab2b9', at: [-0.0006, 0, 0], turn: edge }, 0.0004);
    m.round(0.012, 0.052, 0.01, 0.003, { mat: 'metal', color: '#2a2c2f', at: [0, 0.002, -0.042] }); for (let i = 0; i < 6; i++) m.round(0.024 - (i % 2) * 0.003, 0.03 - (i % 2) * 0.003, 0.0165, 0.006, { color: i % 2 ? '#17181a' : '#26282b', at: [0, 0.001, -0.028 + i * 0.0155] }); m.round(0.022, 0.028, 0.012, 0.004, { mat: 'metal', color: '#2a2c2f', at: [0, 0.001, 0.068] }); return m;
  },
  flame() {
    const m = new Make(), dark = { mat: 'metal', color: '#34373b' }, along = [Math.PI / 2, 0, 0];
    m.tube(0.021, 0.5, { ...dark, at: [0, 0.035, -0.42], turn: along }); m.tube(0.034, 0.13, { mat: 'metal', color: '#7a6a58', at: [0, 0.035, -0.66], turn: along }, 0.028); for (let i = 0; i < 5; i++) m.tube(0.037, 0.008, { ...dark, at: [0, 0.035, -0.61 - i * 0.024], turn: along }); m.tube(0.008, 0.16, { mat: 'metal', color: '#b88a3a', at: [0.036, 0.012, -0.6], turn: along });
    m.round(0.058, 0.08, 0.3, 0.014, { color: '#2b2d30', at: [0, 0.025, -0.08] }); m.round(0.036, 0.11, 0.045, 0.012, { color: '#1b1c1e', at: [0, -0.055, 0.015], turn: [0.28, 0, 0] }); m.ring(0.024, 0.004, { ...dark, at: [0, -0.024, -0.035], turn: [0, Math.PI / 2, 0] }); m.round(0.044, 0.05, 0.12, 0.014, { color: '#1b1c1e', at: [0, -0.012, -0.3] });
    for (const x of [-0.047, 0.047]) { m.tube(0.045, 0.24, { mat: 'gloss', color: '#b3261e', at: [x, 0.03, 0.2], turn: along }); for (const [z, y] of [[0.08, 0], [0.32, 0]]) m.ball(0.045, { mat: 'gloss', color: '#b3261e', at: [x, 0.03 + y, z], scale: [1, 1, 0.55] }); m.tube(0.046, 0.02, { color: '#e8c23a', at: [x, 0.03, 0.14], turn: along }); }
    m.wire([[0.04, 0.05, 0.1], [0.075, 0.06, 0], [0.06, 0.03, -0.14], [0.03, 0.03, -0.24]], 0.009, { color: '#151617' }, 8); m.tube(0.018, 0.02, { mat: 'metal', color: '#b88a3a', at: [0, 0.075, -0.02] }); return m;
  },
};
const parts = {};
export async function loadGuns() {
  for (const k in solid) delete solid[k];
  const real = ORDER.filter((k) => !BUILT[k]), all = await Promise.all(real.map((k) => model(`gun-${k}`)));
  for (const k in BUILT) parts[k] = BUILT[k]().parts.map(({ mat, geo }) => ({ name: 'gun', g: geometry(geo), mat, own: true }));
  real.forEach((k, i) => { const list = []; all[i].scene.updateMatrixWorld(true); all[i].scene.traverse((o) => { if (!o.isMesh) return; const p = plain(o), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); g.setIndex(p.idx); let n = o.name; for (let q = o; q && q !== all[i].scene; q = q.parent) if (/^(gun|slide|bolt|pump|extra|rocket)$/.test(q.name)) n = q.name; list.push({ name: n, g, mat: o.material.name === 'glass' ? 'lens' : o.material.name }); }); parts[k] = list; });
}
const solid = {};
/** Guns have no baked shading, so they use their own copy of each material. */
const matOf = (k) => { if (solid[k]) return solid[k]; const m = material(k).clone(); m.vertexColors = false; return (solid[k] = m); };
/** A new copy of a gun. `moving` finds the slide, bolt, pump or loaded rocket. */
export function gunModel(key) { const g = new THREE.Group(); g.moving = {}; for (const p of parts[key]) { const m = new THREE.Mesh(p.g, p.own ? material(p.mat) : matOf(p.mat)); g.add(m); if (p.name !== 'gun') (g.moving[p.name] ??= []).push(m); } return g; }
/** Slides, pumps and bolts move when fired or reloaded. `k` is 0 (shut) to 1 (open). */
export function work(g, key, k, loaded = true) { const far = { pistol: ['slide', 0.032], shotgun: ['pump', 0.085], sniper: ['bolt', 0.07] }[key]; if (far) for (const m of g.moving[far[0]] ?? []) m.position.z = far[1] * k; if (key === 'rocket') for (const m of g.moving.rocket ?? []) m.visible = loaded; }
