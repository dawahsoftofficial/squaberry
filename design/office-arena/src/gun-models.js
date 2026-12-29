// A toy model of each gun, pointing along -z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GUNS } from './guns.js';

/** Paints a geometry one colour so many can be merged into one mesh. */
export function paint(g, color) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const b = (w, h, d, x, y, z, color, r = 0.02, tilt = 0) => { const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.05, h / 2.05, d / 2.05)); if (tilt) g.rotateX(tilt); g.translate(x, y, z); return paint(g, color); };
const tube = (r, len, x, y, z, color, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, len, 20); g.rotateX(-Math.PI / 2); g.translate(x, y, z); return paint(g, color); };
const DARK = '#3b3650', CREAM = '#fff8ea', SKY = '#a9d4ff';

const parts = {
  pistol: (c) => [b(0.075, 0.09, 0.3, 0, 0.03, -0.08, c, 0.03), b(0.06, 0.16, 0.08, 0, -0.07, 0.03, DARK, 0.025, 0.2), tube(0.022, 0.06, 0, 0.035, -0.25, DARK), b(0.016, 0.02, 0.03, 0, 0.085, -0.2, CREAM, 0.005)],
  shotgun: (c) => [tube(0.032, 0.5, 0.0, 0.05, -0.32, DARK), tube(0.028, 0.42, 0, -0.005, -0.28, CREAM), b(0.085, 0.085, 0.17, 0, -0.005, -0.3, c, 0.035), b(0.08, 0.12, 0.22, 0, 0.02, 0, c, 0.035), b(0.065, 0.11, 0.24, 0, -0.03, 0.2, DARK, 0.03, 0.14), b(0.05, 0.12, 0.06, 0, -0.08, 0.06, DARK, 0.02, 0.25)],
  smg: (c) => [b(0.085, 0.12, 0.34, 0, 0.03, -0.06, c, 0.035), tube(0.022, 0.2, 0, 0.04, -0.32, DARK), tube(0.036, 0.09, 0, 0.04, -0.25, CREAM), b(0.05, 0.2, 0.075, 0, -0.1, -0.1, CREAM, 0.02, -0.14), b(0.05, 0.13, 0.06, 0, -0.08, 0.07, DARK, 0.02, 0.25), b(0.045, 0.06, 0.18, 0, 0.04, 0.19, DARK, 0.02), b(0.03, 0.035, 0.14, 0, 0.105, -0.06, DARK, 0.012)],
  sniper: (c) => [b(0.07, 0.09, 0.4, 0, 0.02, 0, c, 0.03), tube(0.02, 0.62, 0, 0.035, -0.48, DARK), tube(0.032, 0.08, 0, 0.035, -0.8, CREAM), tube(0.036, 0.26, 0, 0.125, -0.03, DARK), tube(0.044, 0.05, 0, 0.125, -0.17, SKY), tube(0.042, 0.04, 0, 0.125, 0.11, CREAM), b(0.06, 0.12, 0.24, 0, -0.02, 0.28, c, 0.03, 0.1), b(0.05, 0.12, 0.06, 0, -0.07, 0.09, DARK, 0.02, 0.25)],
  rocket: (c) => [tube(0.085, 0.78, 0, 0.07, -0.12, c), tube(0.1, 0.08, 0, 0.07, -0.5, CREAM, 0.115), tube(0.115, 0.1, 0, 0.07, 0.28, CREAM, 0.09), tube(0.085, 0.02, 0, 0.07, 0.325, DARK), tube(0.06, 0.1, 0, 0.07, -0.53, '#f58a3d', 0.01), b(0.055, 0.15, 0.065, 0, -0.08, 0.02, DARK, 0.02, 0.2), b(0.055, 0.12, 0.06, 0, -0.06, -0.24, DARK, 0.02), b(0.04, 0.08, 0.1, -0.1, 0.13, -0.1, SKY, 0.015)],
};
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), cache = {};
export const gunShape = (key) => (cache[key] ??= mergeGeometries(parts[key](GUNS[key].color)));
export const gunModel = (key) => new THREE.Mesh(gunShape(key), mat);
export const MUZZLE = { pistol: [0, 0.035, -0.3], shotgun: [0, 0.05, -0.6], smg: [0, 0.04, -0.45], sniper: [0, 0.035, -0.86], rocket: [0, 0.07, -0.6] };
