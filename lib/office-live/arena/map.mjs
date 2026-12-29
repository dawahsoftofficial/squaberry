// The places you fight in. Pure data: the live service and the page load the same files (maps/*.mjs), and useMap()
// fills the lists below with one of them. x runs west to east, z north to south, y up, in metres. A place
// reaches HALF in each direction unless it says otherwise (place.x0 to x1 and z0 to z1).
import { bazaar } from './maps/bazaar.mjs';
import { house } from './maps/house.mjs';
import { street } from './maps/street.mjs';

export const HALF = 22, KERB = 0.12, ROOF = 3.2;
export const solids = [];    // what stops people and shots (physics.mjs); `thru` ones let shots and looks past, `off` ones are gone
export const spawns = [];
export const items = [];     // what lies about at the start: { kind, gun, x, z, y }
export const barrels = [];   // red ones, which burn and burst: { x, y, z, turn, solid }
export const ladders = [];   // { x, z, nx, nz, y0, y1 }: a point on the wall and the way it faces
export const targets = [];   // for practice: { x, y, z, side }, the middle of the board and the way it faces
export const modules = [];   // building pieces: { m, x, y, z, turn } (turn in quarter turns)
export const props = [];     // objects: { m, x, y, z, turn, s }
export const slabs = [];     // plain boxes with a photographed surface: { mat, x0, x1, y0, y1, z0, z1, dark }
export const floors = [];    // ground: { mat, x0, x1, z0, z1, y, dark }
export const stairs = [];    // { x0, x1, z0, z1, axis, h0, h1, mat }
export const marks = [];     // paint on the road
export const rooms = [];     // where it is darker: { x0, x1, z0, z1, y0, y1, low, doors: [[x, z, how much light]] }
export const folk = [];      // people who live there and take no part: { x, y, z, turn, look, act, ... } (folk.mjs)
export const doors = [];     // you can open: { x, z, side, w, h, solid }, the middle of the doorway and the way it faces
const LISTS = { solids, spawns, items, barrels, ladders, targets, modules, props, slabs, floors, stairs, marks, rooms, folk, doors };
/** The place in use: `stage` is where people stand on the start screen, `board` the score screen, `air` how it is lit. */
export const place = { id: '' };

export const MAPS = [{ id: 'street', name: 'Back street' }, { id: 'bazaar', name: 'Desi bazaar' }, { id: 'house', name: 'House and lawn' }];
const BUILD = { street, bazaar, house };
export const isMap = (id) => Object.hasOwn(BUILD, id);
export function useMap(id) {
  if (place.id === id || !isMap(id)) return; for (const l of Object.values(LISTS)) l.length = 0; for (const k in place) delete place[k];
  Object.assign(SIZE, OWN_SIZE); level = () => 0; cells.clear(); Object.assign(place, { id, x0: -HALF, x1: HALF, z0: -HALF, z1: HALF, ...BUILD[id](tools) }); cells.clear();
}
// Only what is near a spot needs checking there: solids by the square they are in, worked out when first asked for.
const CELL = 2, cells = new Map();
export function around(x, z) {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = i * 1000 + j; let l = cells.get(k);
  if (!l) cells.set(k, (l = solids.filter((c) => c.x1 > i * CELL - 1 && c.x0 < (i + 1) * CELL + 1 && c.z1 > j * CELL - 1 && c.z0 < (j + 1) * CELL + 1))); return l;
}

/* ---------- What the places are made with ---------- */
let level = () => 0; // height of the ground, where things are put
const Q = Math.PI / 2;
const box = (x0, x1, z0, z1, y0, y1, o = {}) => { const s = { kind: 'box', x0, x1, z0, z1, y0, y1, ...o }; solids.push(s); return s; };
/** A plain box with a surface. `soft` ones are only drawn. */
const slab = (mat, x0, x1, z0, z1, y0, y1, o = {}) => { slabs.push({ mat, x0, x1, y0, y1, z0, z1, ...o }); if (!o.soft) box(x0, x1, z0, z1, y0, y1); };
const ramp = (x0, x1, z0, z1, axis, h0, h1, o = {}) => { stairs.push({ x0, x1, z0, z1, axis, h0, h1, ...o }); solids.push({ kind: 'ramp', x0, x1, z0, z1, y0: 0, y1: Math.max(h0, h1), axis, h0, h1 }); };

/* ---------- Buildings ---------- */
// Which way each side faces, and which way its pieces run when you stand in front of it.
const SIDES = { s: [0, 1, 0], e: [1, 0, -1], n: [2, -1, 0], w: [3, 0, 1] };
const piece = (m, side, x, z, y) => modules.push({ m, turn: SIDES[side][0], x, y, z });
/** One side of a building. (x, z) is its left end as you face it; `rows` lists the pieces of each floor, left to right. */
function wall(kind, side, x, z, rows, { y = 0, crown = true, dado = true, corners = false, cornice = true } = {}) {
  const [, dx, dz] = SIDES[side], at = (n) => [x + dx * n * 3, z + dz * n * 3], line = (m, n, h, trim) => { for (let i = 0; i < n; i++) { if (corners && i === n - 1) continue; const [px, pz] = at(i + 1); piece(corners && i === 0 ? `${m}-c` : m, side, px, pz, h); } if (trim) { /* ends are drawn by the caller */ } };
  let wide = 0; rows.forEach((row, r) => {
    let i = 0; for (const m of row.split(' ')) { const six = /garage|open6/.test(m), n = six ? 2 : 1; i += n; const [px, pz] = at(i); piece(`${kind}-${m}`, side, px, pz, y + r * 3); if (r === 0 && dado && !/door|open|garage/.test(m)) piece(corners && i === 1 ? `${kind}-dado-c` : `${kind}-dado`, side, px, pz, y); }
    wide = Math.max(wide, i); if (r && cornice && (kind === 'f' ? r === 1 : r % 2 === 1)) line(kind === 'f' ? 'f-cornice01' : 'a-cornice', i, y + r * 3 - 0.08);
  });
  if (crown) line(`${kind}-crown`, wide, y + rows.length * 3);
}
/** A building outside the playing area: its front, blank ends and the block behind it. */
function edge(kind, side, start, rows) {
  const [, dx, dz] = SIDES[side], n = rows[0].split(' ').reduce((a, m) => a + (/garage|open6/.test(m) ? 2 : 1), 0), E = 22.5, len = n * 3, h = rows.length * 3;
  const x = dx ? start : side === 'e' ? -E : E, z = dz ? start : side === 's' ? -E : E; wall(kind, side, x, z, rows);
  const nx = side === 'e' ? 1 : side === 'w' ? -1 : 0, nz = side === 's' ? 1 : side === 'n' ? -1 : 0, ex = x + dx * len, ez = z + dz * len, back = 9, mat = kind === 'f' ? 'brick' : 'render';
  const a = [x - nx * 0.4, z - nz * 0.4], b = [ex - nx * back, ez - nz * back]; slabs.push({ mat, x0: Math.min(a[0], b[0]) + 0.01, x1: Math.max(a[0], b[0]) - 0.01, z0: Math.min(a[1], b[1]) + 0.01, z1: Math.max(a[1], b[1]) - 0.01, y0: 0, y1: h + 0.05, far: true });
  // Short returns so the ends look finished where a taller building meets a lower one.
  for (const [px, pz] of [[x, z], [ex, ez]]) slabs.push({ mat, x0: Math.min(px - 0.02, px - nx * 0.5), x1: Math.max(px + 0.02, px - nx * 0.5), z0: Math.min(pz - 0.02, pz - nz * 0.5), z1: Math.max(pz + 0.02, pz - nz * 0.5), y0: 0, y1: h, far: true });
}

/* ---------- Objects ---------- */
// How much room each takes: a radius, or [wide, deep, high]. null ones are only drawn. A place can add its own.
const OWN_SIZE = { car: [1.76, 4.2, 1.36], barrel: 0.29, barrel2: 0.25, bag: null, tyre: null, box1: [0.52, 0.44, 1.12], box2: [0.92, 0.43, 1.12], crate1: [0.82, 0.4, 0.35], crate2: [0.52, 1.16, 0.46], crate3: [1.24, 0.52, 0.46], crate4: [0.82, 0.54, 0.3], barrier: [1.56, 0.44, 1.11], lamp: 0.13, bin: [0.66, 0.56, 0.91], aircon: [0.8, 0.38, 0.93], hydrant: 0.17, planter: [1.26, 0.47, 0.45], carton: [0.38, 0.52, 0.34], tree: 0.62, ladder: null, manhole: null, fencepost: null, shrub: null, camera: null, walllamp: null, shutter: null, 'fire-escape': null }; const SIZE = {};
const TALL_ROUND = { lamp: 3.8, tree: 3.2, hydrant: 0.8 };
/** Stands an object somewhere and returns the height of its top. */
function put(m, x, z, turn = 0, o = {}) {
  const y = o.y ?? level(x, z), s = o.s ?? 1, size = SIZE[m]; if (m === 'barrel' && !o.soft) return barrel(x, z, turn, y);
  props.push({ m, x, y, z, turn, s, ...(o.tint ? { tint: o.tint } : null) }); if (!size || o.soft) return y;
  if (typeof size === 'number') { const r = size * s, h = TALL_ROUND[m] ?? 0.88 * s; solids.push({ kind: 'round', x, z, r, y0: y, y1: y + h, x0: x - r, x1: x + r, z0: z - r, z1: z + r }); return y + h; }
  const c = Math.abs(Math.cos(turn)), n = Math.abs(Math.sin(turn)), w = (size[0] * c + size[1] * n) * s, d = (size[0] * n + size[1] * c) * s; box(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + size[2] * s); return y + size[2] * s;
}
/** A red barrel: shots and fire set it off. */
function barrel(x, z, turn = 0, y = level(x, z)) { const r = 0.29, solid = { kind: 'round', x, z, r, y0: y, y1: y + 0.88, x0: x - r, x1: x + r, z0: z - r, z1: z + r, barrel: barrels.length }; solids.push(solid); barrels.push({ x, y, z, turn, solid }); return y + 0.88; }
const pile = (m, x, z, turn, n, s = 1) => { let y = level(x, z); for (let i = 0; i < n; i++) y = put(m, x + (i % 2 ? 0.04 : 0), z, turn + (i % 2 ? 0.06 : 0), { y, s }); return y; };
/** Wire you can see and shoot through, not walk through. */
const fence = (x, z, side, n) => { const along = side === 'x'; for (let i = 0; i < n; i++) { const a = i * 1.99; props.push({ m: 'fence', x: along ? x + a + 1.97 : x, y: KERB, z: along ? z : z + a + 0.02, turn: along ? 0 : Q, s: 1 }); props.push({ m: 'fencepost', x: along ? x + a : x, y: KERB, z: along ? z : z + a, turn: 0, s: 1 }); } const e = n * 1.99; props.push({ m: 'fencepost', x: along ? x + e : x, y: KERB, z: along ? z : z + e, turn: 0, s: 1 }); box(along ? x - 0.06 : x - 0.05, along ? x + e + 0.06 : x + 0.05, along ? z - 0.05 : z - 0.06, along ? z + 0.05 : z + e + 0.06, KERB, 2.5, { thru: true }); };
/** A solid block of flats or a workshop. With `roof`, people can stand on top. */
const block = (kind, x0, x1, z0, z1, rows, roof = false) => { const L = { s: [x0, z1], e: [x1, z1], n: [x1, z0], w: [x0, z0] }; for (const k of 'senw') wall(kind, k, ...L[k], rows[k], { corners: true }); const h = rows.s.length * 3; slabs.push({ mat: kind === 'f' ? 'brick' : 'render', x0: x0 + 0.4, x1: x1 - 0.4, z0: z0 + 0.4, z1: z1 - 0.4, y0: 0, y1: h }, { mat: 'roof', x0: x0 + 0.02, x1: x1 - 0.02, z0: z0 + 0.02, z1: z1 - 0.02, y0: h - 0.1, y1: h + 0.05 }); box(x0, x1, z0, z1, 0, roof ? h + 0.05 : h + 0.5); };
/** A ladder up a wall. `side` is the way the wall faces: s, e, n or w; (x, z) a point on the wall. */
const ladder = (side, x, z, y0, y1) => { const [turn, dx, dz] = SIDES[side], nx = -dz, nz = dx; ladders.push({ x, z, nx, nz, y0, y1 }); props.push({ m: 'ladder', x: x + nx * 0.09, y: y0, z: z + nz * 0.09, turn: turn * Q, s: 1, high: y1 - y0 + 0.9 }); };
/** A round board to practise on, `far` metres from where you're meant to stand. */
const target = (side, x, z, y, far) => { const [, dx, dz] = SIDES[side], nx = -dz, nz = dx, h = 0.45, t = 0.04; box(x - (nx ? t : h), x + (nx ? t : h), z - (nz ? t : h), z + (nz ? t : h), y - h, y + h, { target: targets.length }); targets.push({ x, y, z, side, nx, nz, turn: SIDES[side][0] * Q, far, foot: level(x, z) }); };
const gun = (g, x, z, y) => items.push({ kind: 'gun', gun: g, x, z, y }), more = (kind, l) => { for (const [x, z, y] of l) items.push({ kind, x, z, y }); };
/** A door you can open, `w` wide, in a wall that faces `side`. */
const door = (side, x, z, w, h, y = 0) => { const along = side === 's' || side === 'n', t = 0.05; doors.push({ x, z, y, side, w, h, solid: box(x - (along ? w / 2 : t), x + (along ? w / 2 : t), z - (along ? t : w / 2), z + (along ? t : w / 2), y, y + h, { door: doors.length }) }); };
const start = (l) => { for (const [x, z] of l) spawns.push({ x, z }); };
const tools = {
  HALF, KERB, ROOF, Q, box, slab, ramp, wall, edge, block, fence, put, barrel, pile, ladder, target, gun, more, start, door, solids, ladders, modules, props, slabs, floors, marks, rooms, folk,
  /** Sizes for objects only this place has. */
  sizes: (o) => Object.assign(SIZE, o), ground: (fn) => { level = fn; }, level: (x, z) => level(x, z),
};
