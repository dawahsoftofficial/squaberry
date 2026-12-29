// Finds ways around the map for the simulated players: a grid of standing spots (floor and tops) joined by steps, jumps and drops.
import { around, doors, ladders, place, spawns } from './map.mjs';
import { STEP, groundAt, isFree } from './physics.mjs';

export let nodes = [], good = [];
let at = new Map(); const key = (x, z) => x * 100 + z, kept = {};
let G, from, mark, run = 0;
/** Works out every standing spot for the place in use, or brings back what it worked out before. Call after useMap(). */
export function buildNav() {
 const was = kept[place.id]; if (was) { ({ nodes, good, at, G, from, mark } = was); return; }
 nodes = []; at = new Map(); for (const d of doors) d.solid.off = true; // people open doors as they go
 for (let x = Math.ceil(place.x0 + 0.5); x <= place.x1 - 0.5; x++) for (let z = Math.ceil(place.z0 + 0.5); z <= place.z1 - 0.5; z++) {
  const levels = new Set([0]);
  for (const c of around(x, z)) if (x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3) levels.add(+groundAt(x, z, c.y1 + 0.01).toFixed(3));
  const here = [];
  for (const y of levels) if (Math.abs(groundAt(x, z, y + STEP - 0.05) - y) < 0.05 && isFree(x, z, y)) { const n = { i: nodes.length, x, z, y, to: [] }; nodes.push(n); here.push(n); }
  at.set(key(x, z), here);
 }
 link(); for (const d of doors) d.solid.off = false;
 G = new Float32Array(nodes.length); from = new Array(nodes.length); mark = new Int32Array(nodes.length); kept[place.id] = { nodes, good, at, G, from, mark };
}
const smooth = (a, b, avoid) => { // can you simply walk from a to b?
  const d = Math.hypot(b.x - a.x, b.z - a.z), k = Math.ceil(d / 0.3); let y = a.y;
  for (let i = 1; i <= k; i++) { const x = a.x + (b.x - a.x) * i / k, z = a.z + (b.z - a.z) * i / k, g = groundAt(x, z, y + STEP - 0.05); if (y - g > STEP || !isFree(x, z, g, 0.4) || avoid?.({ x, y: g, z })) return false; y = g; }
  return Math.abs(y - b.y) < 0.1;
};
function link() {
 for (const a of nodes) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
  if (!dx && !dz) continue;
  for (const b of at.get(key(a.x + dx, a.z + dz)) ?? []) {
    const h = b.y - a.y, d = Math.hypot(dx, dz);
    if (smooth(a, b)) a.to.push({ n: b, cost: d, how: 'walk' });
    else if (!dx || !dz) {
      const top = Math.max(a.y, b.y), mid = isFree(a.x + dx / 2, a.z + dz / 2, top, 0.38);
      if (h > STEP - 0.05 && h <= 1.15 && mid && isFree(a.x, a.z, b.y)) a.to.push({ n: b, cost: d + 1.6, how: 'jump' });
      else if (h < -STEP + 0.05 && mid && Math.abs(groundAt(b.x, b.z, a.y) - b.y) < 0.1) a.to.push({ n: b, cost: d + 0.4, how: 'drop' });
    }
  }
}
 // Ladders: a spot at the foot and one at the top, joined to what is around them.
 for (const l of ladders) {
  const spot = (d, y) => { const n = { i: nodes.length, x: l.x + l.nx * d, y, z: l.z + l.nz * d, to: [] }; for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const o of at.get(key(Math.round(n.x) + dx, Math.round(n.z) + dz)) ?? []) { const d2 = Math.hypot(o.x - n.x, o.z - n.z); if (Math.abs(o.y - y) > 0.5 || d2 > 1.9) continue; if (smooth(n, o)) n.to.push({ n: o, cost: d2, how: 'walk' }); if (smooth(o, n)) o.to.push({ n, cost: d2, how: 'walk' }); } nodes.push(n); return n; };
  const foot = spot(0.55, l.y0), top = spot(-0.75, l.y1); foot.to.push({ n: top, cost: (l.y1 - l.y0) * 1.8 + 1, how: 'climb' }); top.to.push({ n: foot, cost: 2, how: 'drop' });
 }
 // Keep only spots you can both reach from the first spawn point and leave again.
 const first = at.get(key(Math.round(spawns[0].x), Math.round(spawns[0].z)))[0];
 const flood = (back) => { const seen = new Set([first]), todo = [first], from = new Map(); if (back) for (const a of nodes) for (const e of a.to) (from.get(e.n) ?? from.set(e.n, []).get(e.n)).push(a); while (todo.length) { const a = todo.pop(); for (const b of back ? from.get(a) ?? [] : a.to.map((e) => e.n)) if (!seen.has(b)) { seen.add(b); todo.push(b); } } return seen; };
 const out = flood(false), home = flood(true); good = nodes.filter((n) => out.has(n) && home.has(n));
 for (const n of nodes) { n.ok = out.has(n) && home.has(n); n.to = n.to.filter((e) => out.has(e.n) && home.has(e.n)); }
}

export function nearest(p, avoid) {
  let best = null, bd = 1e9;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const n of at.get(key(Math.round(p.x) + dx, Math.round(p.z) + dz)) ?? []) {
    if (!n.ok || avoid?.(n)) continue; const h = Math.abs(n.y - p.y), d = Math.hypot(n.x - p.x, n.z - p.z) + h * (n.y > p.y + STEP ? 5 : 2); if (d < bd) { bd = d; best = n; }
  }
  if (best) return best;
  for (const n of good) { if (avoid?.(n)) continue; const d = Math.hypot(n.x - p.x, n.z - p.z, n.y - p.y); if (d < bd) { bd = d; best = n; } }
  return best;
}
/** A* from one place to another: a list of { x, y, z, how }. `foot`: no climbing, jumping or dropping. `avoid`: says
 * which spots { x, y, z } to keep out of. */
export function findPath(a, b, foot = false, avoid) {
  const s = nearest(a, avoid), e = nearest(b, avoid); if (!s || !e) return []; if (s === e) return [{ x: b.x, y: b.y, z: b.z, how: 'walk' }];
  run++; const heap = [], push = (f, n) => { let i = heap.push([f, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
  const est = (n) => Math.hypot(n.x - e.x, n.z - e.z); G[s.i] = 0; mark[s.i] = run; from[s.i] = null; push(est(s), s);
  while (heap.length) {
    const [f, n] = pop(); if (n === e) break; if (f > G[n.i] + est(n) + 1e-3) continue;
    for (const l of n.to) { if ((foot && l.how !== 'walk') || avoid?.(l.n)) continue; const g = G[n.i] + l.cost; if (mark[l.n.i] !== run || g < G[l.n.i] - 1e-4) { mark[l.n.i] = run; G[l.n.i] = g; from[l.n.i] = { n, how: l.how }; push(g + est(l.n), l.n); } }
  }
  if (mark[e.i] !== run) return [];
  const path = []; for (let n = e; n !== s; n = from[n.i].n) path.push({ x: n.x, y: n.y, z: n.z, how: from[n.i].how });
  path.reverse(); path.unshift({ x: s.x, y: s.y, z: s.z, how: 'walk' }); return path;
}
/** Drops early corners you can walk straight past. */
export function shorten(p, path, avoid) { let k = 0; for (let i = 1; i < Math.min(path.length, 7); i++) { if (path[i].how !== 'walk') break; if (smooth(p, path[i], avoid)) k = i; } if (k) path.splice(0, k); }
