// The five guns as real models, pointing along -z with the trigger hand at the middle, and how each is held.
import * as THREE from 'three';
import { material, model } from './assets.js';
import { plain } from './street-view.js';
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
};
const parts = {};
export async function loadGuns() {
  for (const k in solid) delete solid[k];
  const all = await Promise.all(ORDER.map((k) => model(`gun-${k}`)));
  ORDER.forEach((k, i) => { const list = []; all[i].scene.updateMatrixWorld(true); all[i].scene.traverse((o) => { if (!o.isMesh) return; const p = plain(o), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); g.setIndex(p.idx); let n = o.name; for (let q = o; q && q !== all[i].scene; q = q.parent) if (/^(gun|slide|bolt|pump|extra|rocket)$/.test(q.name)) n = q.name; list.push({ name: n, g, mat: o.material.name === 'glass' ? 'lens' : o.material.name }); }); parts[k] = list; });
}
const solid = {};
/** Guns have no baked shading, so they use their own copy of each material. */
const matOf = (k) => { if (solid[k]) return solid[k]; const m = material(k).clone(); m.vertexColors = false; return (solid[k] = m); };
/** A new copy of a gun. `moving` finds the slide, bolt, pump or loaded rocket. */
export function gunModel(key) { const g = new THREE.Group(); g.moving = {}; for (const p of parts[key]) { const m = new THREE.Mesh(p.g, matOf(p.mat)); g.add(m); if (p.name !== 'gun') (g.moving[p.name] ??= []).push(m); } return g; }
/** Slides, pumps and bolts move when fired or reloaded. `k` is 0 (shut) to 1 (open). */
export function work(g, key, k, loaded = true) { const far = { pistol: ['slide', 0.032], shotgun: ['pump', 0.085], sniper: ['bolt', 0.07] }[key]; if (far) for (const m of g.moving[far[0]] ?? []) m.position.z = far[1] * k; if (key === 'rocket') for (const m of g.moving.rocket ?? []) m.visible = loaded; }
