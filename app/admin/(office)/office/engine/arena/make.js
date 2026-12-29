// Builds objects out of simple shapes in code, for things there is no model of. A Make collects shapes, each with
// a surface and a colour, and hands them over in the form world-view.js joins into the place.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const E = new THREE.Euler(), M = new THREE.Matrix4(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), R = new THREE.Quaternion(), N3 = new THREE.Matrix3(), V = new THREE.Vector3(), C = new THREE.Color();

/**
 * Shapes take `o`: { mat: 'paint' | 'gloss' | 'metal' | 'cloth' | any material name, color: '#hex', at: [x, y, z],
 * turn: [x, y, z] in radians, scale: [x, y, z], uv: 'metres' (default for boxes) or [u0, v0, u1, v1] for one picture }.
 * `at` is the middle of the shape. Objects stand on y = 0, with their front towards +z.
 */
export class Make {
  constructor() { this.by = new Map(); this.stack = [new THREE.Matrix4()]; }
  /** Everything added inside `fn` is moved and turned together. */
  group(at, turn, fn, scale = 1) { const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0]))), new THREE.Vector3().setScalar(scale)); this.stack.push(this.stack.at(-1).clone().multiply(m)); fn(this); this.stack.pop(); return this; }
  add(g, { mat = 'paint', color = '#ffffff', at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], uv = null } = {}) {
    M.compose(P.set(...at), R.setFromEuler(E.set(...turn)), S.set(...scale)).premultiply(this.stack.at(-1)); N3.getNormalMatrix(M);
    const to = this.by.get(mat) ?? this.by.set(mat, { pos: [], nor: [], uv: [], idx: [], rgb: [] }).get(mat), base = to.pos.length / 3, p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, flip = M.determinant() < 0; C.set(color);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * scale[0], y = p.getY(i) * scale[1], z = p.getZ(i) * scale[2]; V.fromBufferAttribute(p, i).applyMatrix4(M); to.pos.push(V.x, V.y, V.z); const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i)); V.fromBufferAttribute(n, i).applyMatrix3(N3).normalize(); to.nor.push(V.x, V.y, V.z); to.rgb.push(C.r, C.g, C.b);
      if (uv === 'metres') { if (a >= b && a >= c) to.uv.push(z, -y); else if (b >= c) to.uv.push(x, z); else to.uv.push(x, -y); } else if (uv) { to.uv.push(uv[0] + (uv[2] - uv[0]) * t.getX(i), uv[1] + (uv[3] - uv[1]) * (1 - t.getY(i))); } else to.uv.push(t ? t.getX(i) : 0, t ? 1 - t.getY(i) : 0);
    }
    const ix = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i); for (let i = 0; i < ix.length; i += 3) to.idx.push(base + ix[i], base + ix[i + (flip ? 2 : 1)], base + ix[i + (flip ? 1 : 2)]); g.dispose(); return this;
  }
  box(w, h, d, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), { uv: 'metres', ...o }); }
  /** A box with softened edges, for anything seen close up. */
  round(w, h, d, r, o = {}) { return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), { uv: 'metres', ...o }); }
  /** Stands along y. `r1` is the top radius. */
  tube(r0, h, o = {}, r1 = r0, sides = 14, open = false) { return this.add(new THREE.CylinderGeometry(r1, r0, h, sides, 1, open), o); }
  /** A bar from one point to another. */
  bar(a, b, r, o = {}, sides = 8) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.tube(r, l, { ...o, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], turn: [e.x, e.y, e.z] }, r, sides); }
  ball(r, o = {}, a = 14, b = 10) { return this.add(new THREE.SphereGeometry(r, a, b), o); }
  /** A round shape from its outline: [[radius, height], ...] from the bottom up. */
  lathe(points, o = {}, sides = 18) { return this.add(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides), o); }
  ring(r, thick, o = {}, a = 8, b = 20, arc = Math.PI * 2) { return this.add(new THREE.TorusGeometry(r, thick, a, b, arc), o); }
  /** A flat picture or panel facing +z. */
  plane(w, h, o = {}, nx = 1, ny = 1) { return this.add(new THREE.PlaneGeometry(w, h, nx, ny), o); }
  /** A pipe or wire through points. */
  wire(points, r, o = {}, sides = 6, steps = points.length * 4) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides), o); }
  /** A flat outline [[x, y], ...] given thickness, from z = 0 to z = depth. */
  cut(outline, depth, o = {}, bevel = 0) { const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))); return this.add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }), o); }
  /** Any surface: fn(u, v) gives [x, y, z] for u and v from 0 to 1 (sagging cloth, awnings, roofs). */
  sheet(fn, nu, nv, o = {}) { const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i) + 0.5, p.getY(i) + 0.5)); g.computeVertexNormals(); return this.add(g, { mat: 'cloth', ...o }); }
  /** The finished object, as the kit's own models are. */
  get parts() { return [...this.by].map(([mat, geo]) => ({ mat, geo })); }
}
/** Repeatable random numbers, so an object looks the same on every screen. */
export const seeded = (n) => () => { n = (n * 16807 + 11) % 2147483647; return n / 2147483647; };
/** Draws a picture for a surface. `size` in pixels; `opts` go to the texture's material. */
export function painted(size, draw, { repeat = true, ...opts } = {}) {
  const c = document.createElement('canvas'); c.width = size[0] ?? size; c.height = size[1] ?? size; draw(c.getContext('2d'), c.width, c.height);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, vertexColors: true, ...opts });
}
