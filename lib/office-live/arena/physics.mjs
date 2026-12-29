// Movement and shots against the map. Shared by the live service and the page, so both agree.
import { around, place, solids } from './map.mjs';

export const RADIUS = 0.38, TALL = 1.7, LOW = 1.15, STEP = 0.45, GRAVITY = 18, JUMP = 6.7;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Height of a solid's top at a point (ramps slope, everything else is flat). */
const topAt = (c, x, z) => {
  if (c.kind !== 'ramp') return c.y1;
  const t = c.axis === 'x' ? (clamp(x, c.x0, c.x1) - c.x0) / (c.x1 - c.x0) : (clamp(z, c.z0, c.z1) - c.z0) / (c.z1 - c.z0);
  return c.h0 + (c.h1 - c.h0) * t;
};
/** How far a circle is inside a solid's outline: null when clear, else { x, z, d } to push out along. */
function overlap(c, x, z, r) {
  if (x + r <= c.x0 || x - r >= c.x1 || z + r <= c.z0 || z - r >= c.z1) return null;
  if (c.kind === 'round') {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1e-4, deep = c.r + r - d;
    return deep > 0 ? { x: dx / d, z: dz / d, d: deep } : null;
  }
  const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1), dx = x - nx, dz = z - nz, d = Math.hypot(dx, dz);
  if (d > 0) return d < r ? { x: dx / d, z: dz / d, d: r - d } : null;
  const w = x - c.x0, e = c.x1 - x, n = z - c.z0, s = c.z1 - z, m = Math.min(w, e, n, s);
  return m === w ? { x: -1, z: 0, d: w + r } : m === e ? { x: 1, z: 0, d: e + r } : m === n ? { x: 0, z: -1, d: n + r } : { x: 0, z: 1, d: s + r };
}
/** The highest thing to stand on at a point, no higher than `limit`. */
export function groundAt(x, z, limit, r = 0.28) {
  let g = 0;
  for (const c of around(x, z)) { if (c.off || c.y0 > limit || !overlap(c, x, z, r)) continue; const t = topAt(c, x, z); if (t <= limit && t > g) g = t; }
  return g;
}
/** Is there room for someone standing at this spot? */
export function isFree(x, z, y, r = 0.42, step = STEP, high = TALL) {
  if (x < place.x0 + r || x > place.x1 - r || z < place.z0 + r || z > place.z1 - r) return false;
  for (const c of around(x, z)) if (!c.off && c.y0 < y + high && topAt(c, x, z) > y + step && overlap(c, x, z, r)) return false;
  return true;
}
/** Moves a body { x, y, z, vx, vy, vz, ground } for one short step. */
export function moveBody(b, dt, tall) {
  const step = b.ground ? STEP : 0.25;
  b.x += b.vx * dt; b.z += b.vz * dt;
  for (let pass = 0; pass < 3; pass++) {
    let hit = false;
    for (const c of around(b.x, b.z)) {
      if (c.off || c.y0 >= b.y + tall - 0.2 || topAt(c, b.x, b.z) <= b.y + step) continue;
      const o = overlap(c, b.x, b.z, RADIUS); if (!o) continue;
      b.x += o.x * o.d; b.z += o.z * o.d; hit = true;
      const into = b.vx * o.x + b.vz * o.z; if (into < 0) { b.vx -= into * o.x; b.vz -= into * o.z; }
    }
    if (!hit) break;
  }
  b.x = clamp(b.x, place.x0 + RADIUS, place.x1 - RADIUS); b.z = clamp(b.z, place.z0 + RADIUS, place.z1 - RADIUS);
  const was = b.ground; b.vy -= GRAVITY * dt; let y = b.y + b.vy * dt;
  const g = groundAt(b.x, b.z, b.y + step);
  if (y <= g || (was && b.vy <= 0 && y - g < 0.4)) { b.landed = was ? 0 : -b.vy; y = g; b.vy = 0; b.ground = true; } else { b.ground = false; b.landed = 0; }
  if (b.vy > 0) for (const c of around(b.x, b.z)) if (!c.off && c.y0 > b.y + tall - 0.25 && y + tall > c.y0 && overlap(c, b.x, b.z, RADIUS - 0.06)) { y = Math.max(b.y, c.y0 - tall); b.vy = 0; }
  b.y = Math.max(0, y);
}

/** First solid along a ray: distance, or `max`. `hitNormal` holds the side it hit. */
export const hitNormal = { x: 0, y: 1, z: 0, solid: null };
export function castMap(ox, oy, oz, dx, dy, dz, max) {
  let best = max; const n = hitNormal; n.solid = null;
  if (dy < 0) { const t = -oy / dy; if (t < best) { best = t; n.x = 0; n.y = 1; n.z = 0; } }
  const ex = ox + dx * best, ey = oy + dy * best, ez = oz + dz * best, ax0 = Math.min(ox, ex), ax1 = Math.max(ox, ex), ay0 = Math.min(oy, ey), ay1 = Math.max(oy, ey), az0 = Math.min(oz, ez), az1 = Math.max(oz, ez);
  for (const c of solids) {
    if (c.x1 < ax0 || c.x0 > ax1 || c.z1 < az0 || c.z0 > az1 || c.y1 < ay0 || c.y0 > ay1 || c.thru || c.off) continue; // too far off, wire fences, burst barrels
    let t0 = 0, t1 = best, ax = 0, ay = 0, az = 0, ok = true;
    const slab = (o, d, lo, hi, x, y, z) => {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) ok = false; return; }
      let a = (lo - o) / d, b = (hi - o) / d, s = -1; if (a > b) { [a, b] = [b, a]; s = 1; }
      if (a > t0) { t0 = a; ax = x * s; ay = y * s; az = z * s; } if (b < t1) t1 = b; if (t0 > t1) ok = false;
    };
    slab(oy, dy, c.y0, c.y1, 0, 1, 0); if (!ok) continue;
    if (c.kind === 'round') {
      const px = ox - c.x, pz = oz - c.z, A = dx * dx + dz * dz, B = px * dx + pz * dz, C = px * px + pz * pz - c.r * c.r;
      if (A < 1e-9) { if (C > 0) continue; } else {
        const D = B * B - A * C; if (D < 0) continue; const q = Math.sqrt(D), a = (-B - q) / A, b = (-B + q) / A;
        if (a > t0) { t0 = a; ax = (px + dx * a) / c.r; ay = 0; az = (pz + dz * a) / c.r; } if (b < t1) t1 = b; if (t0 > t1) continue;
      }
    } else {
      slab(ox, dx, c.x0, c.x1, 1, 0, 0); if (!ok) continue; slab(oz, dz, c.z0, c.z1, 0, 0, 1); if (!ok) continue;
      if (c.kind === 'ramp') {
        // Clip against the sloping top: height above the slope is linear along the ray.
        const len = c.axis === 'x' ? c.x1 - c.x0 : c.z1 - c.z0, k = (c.h1 - c.h0) / len;
        const h = oy - c.h0 - k * (c.axis === 'x' ? ox - c.x0 : oz - c.z0), v = dy - k * (c.axis === 'x' ? dx : dz);
        if (Math.abs(v) < 1e-9) { if (h > 0) continue; } else { const t = -h / v; if (v < 0) { if (t > t0) { t0 = t; const l = Math.hypot(1, k); ax = c.axis === 'x' ? -k / l : 0; ay = 1 / l; az = c.axis === 'z' ? -k / l : 0; } } else if (t < t1) t1 = t; if (t0 > t1) continue; }
      }
    }
    if (t0 > 1e-4 && t0 < best) { best = t0; n.x = ax; n.y = ay; n.z = az; n.solid = c; }
  }
  return best;
}
export const canSee = (a, b) => { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z) || 1e-4; return castMap(a.x, a.y, a.z, x / d, y / d, z / d, d) >= d - 0.05; };

/** Ray against one person (a round body and a round head): { t, head } or null. */
export function castPerson(p, tall, ox, oy, oz, dx, dy, dz, max, fat = 0) {
  let best = null; const hy = p.y + tall - 0.2, hr = 0.27 + fat, px = ox - p.x, py = oy - hy, pz = oz - p.z;
  const b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - hr * hr, D = b * b - c;
  if (D > 0) { const t = -b - Math.sqrt(D); if (t > 0 && t < max) best = { t, head: true }; }
  const r = 0.36 + fat, A = dx * dx + dz * dz, B = px * dx + pz * dz, C = px * px + pz * pz - r * r, E = B * B - A * C;
  if (C < 0 && oy > p.y && oy < p.y + tall + 0.1) return { t: 0.02, head: false }; // standing right up against them
  if (A > 1e-9 && E > 0) { const t = (-B - Math.sqrt(E)) / A, y = oy + dy * t; if (t > 0 && t < max && y > p.y - fat && y < p.y + tall - 0.4 && (!best || t < best.t)) best = { t, head: false }; }
  return best;
}
