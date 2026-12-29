// The back street you fight in. Pure data, no three.js, so a server could load the same file.
// x runs west to east, z north to south, y up, in metres. The place reaches HALF in each direction.
export const HALF = 22;
export const solids = [];    // what stops people and shots (physics.js); `thru` ones let shots and looks past
export const spawns = [];
export const items = [];
export const modules = [];   // building pieces: { m, x, y, z, turn } (turn in quarter turns)
export const props = [];     // objects: { m, x, y, z, turn, s }
export const slabs = [];     // plain boxes with a photographed surface: { mat, x0, x1, y0, y1, z0, z1, dark }
export const floors = [];    // ground: { mat, x0, x1, z0, z1, y, dark }
export const stairs = [];    // { x0, x1, z0, z1, axis, h0, h1 }
export const marks = [];     // paint on the road
export const KERB = 0.12, ROOF = 3.2;
export const place = { id: 'street', name: 'Back street', stage: { x: 2.6, y: 0, z: 2.2 }, board: { x: -6, y: 5.5, z: -11.33, w: 5.5 } };

const box = (x0, x1, z0, z1, y0, y1, o = {}) => solids.push({ kind: 'box', x0, x1, z0, z1, y0, y1, ...o });
const slab = (mat, x0, x1, z0, z1, y0, y1, o = {}) => { slabs.push({ mat, x0, x1, y0, y1, z0, z1, ...o }); if (!o.soft) box(x0, x1, z0, z1, y0, y1); };
const ramp = (x0, x1, z0, z1, axis, h0, h1) => { stairs.push({ x0, x1, z0, z1, axis, h0, h1 }); solids.push({ kind: 'ramp', x0, x1, z0, z1, y0: 0, y1: Math.max(h0, h1), axis, h0, h1 }); };
const level = (x, z) => (z < 0 || z > 6.5 ? KERB : 0);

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

export const PLACES = [{ id: 'street', name: 'Back street' }];
let built = false;
export function useMap() {
  if (built) return; built = true;
  /* Ground: a road from west to east, raised pavements either side. */
  floors.push({ mat: 'road', x0: -23, x1: 23, z0: 0, z1: 6.5, y: 0 }, { mat: 'paving', x0: -23, x1: 23, z0: -3, z1: -0.16, y: KERB }, { mat: 'paving', x0: -23, x1: 23, z0: 6.66, z1: 9, y: KERB }, { mat: 'yard', x0: -23, x1: -11.5, z0: -23, z1: -3, y: KERB }, { mat: 'yard', x0: 0.5, x1: 23, z0: -23, z1: -3, y: KERB }, { mat: 'yard', x0: -11.5, x1: 0.5, z0: -23, z1: -12, y: KERB }, { mat: 'yard', x0: -11.5, x1: 0.5, z0: -12, z1: -3, y: KERB, dark: 0.42, inside: true }, { mat: 'yard', x0: -23, x1: 23, z0: 9, z1: 23, y: KERB });
  box(-22.5, 22.5, -22.5, 0, 0, KERB); box(-22.5, 22.5, 6.5, 22.5, 0, KERB);
  slabs.push({ mat: 'kerb', x0: -23, x1: 23, z0: -0.16, z1: 0, y0: 0, y1: KERB + 0.004 }, { mat: 'kerb', x0: -23, x1: 23, z0: 6.5, z1: 6.66, y0: 0, y1: KERB + 0.004 });
  for (let x = -21; x < 22; x += 4) marks.push({ x, z: 3.25, w: 2, d: 0.12 }); marks.push({ x: 0, z: 0.42, w: 45, d: 0.1 }, { x: 0, z: 6.08, w: 45, d: 0.1 });

  /* The buildings all round. */
  edge('f', 's', -22.5, ['win2 door win2 win2 win win2', 'win win2 win2 win2 win win2', 'win win2 win2 win2 win win2']);
  edge('a', 's', -4.5, ['win2 win door2 win win2', 'win2 win win2 win win2', 'win2 win win2 win win2', 'win3 win1 win3 win1 win3']);
  edge('f', 's', 10.5, ['garage win3 door', 'win4 win4 win3 win3', 'win4 win4 win3 win3']);
  edge('a', 'e', 22.5, ['win2 door win win2 win', 'win2 win1 win win2 win', 'win2 win1 win win2 win']);
  edge('f', 'e', 7.5, ['garage win2 door2 win2', 'win4 win4 win2 win win2', 'win4 win4 win2 win win2', 'win4 win4 win2 win win2']);
  edge('a', 'e', -7.5, ['win door2 win2 win1 win2', 'win win2 win2 win1 win2', 'win win2 win2 win1 win2']);
  edge('f', 'w', -22.5, ['win2 win2 door win2 win', 'win2 win2 win win2 win']);
  edge('a', 'w', -7.5, ['win2 win1 door2 win1 win2', 'win2 win1 win2 win1 win2', 'win2 win1 win2 win1 win2', 'win3 win1 win3 win1 win3']);
  edge('f', 'w', 7.5, ['garage win3 win2 door', 'win4 win3 win3 win2 win', 'win4 win3 win3 win2 win']);
  edge('f', 'n', 22.5, ['win2 win garage win2 win', 'win2 win win4 win4 win2 win']);
  edge('a', 'n', 4.5, ['win2 door win2 win', 'win2 win1 win2 win', 'win2 win1 win2 win']);
  edge('f', 'n', -7.5, ['win door2 win2 win2 win', 'win win win2 win2 win', 'win win win2 win2 win']);

  /* The garage: walk in, and climb either stair to its roof. */
  const G = { x0: -11.5, x1: 0.5, z0: -12, z1: -3 }, T = 0.4;
  wall('f', 's', G.x0, G.z1, ['open6 win open3'], { corners: true, crown: true }); wall('f', 'n', G.x1, G.z0, ['open3 win2 wall win2'], { corners: true }); wall('f', 'e', G.x1, G.z1, ['wall win3 wall'], { corners: true }); wall('f', 'w', G.x0, G.z0, ['wall wall wall'], { corners: true });
  const inner = (x0, x1, z0, z1, y0, y1) => slab('brick', x0, x1, z0, z1, y0, y1, { inside: true, dark: 0.5 }), S = [G.z1 - T, G.z1 - 0.02], N = [G.z0 + 0.02, G.z0 + T];
  for (const [a, b, z, y0] of [[-11.5, -10.05, S, 0], [-6.95, -1.75, S, 0], [-0.25, 0.5, S, 0], [-10.05, -6.95, S, 2.6], [-1.75, -0.25, S, 2.14], [-11.5, -1.75, N, 0], [-0.25, 0.5, N, 0], [-1.75, -0.25, N, 2.14]]) inner(a + 0.02, b - 0.02, ...z, y0, 3);
  inner(G.x0 + 0.02, G.x0 + T, G.z0 + T, G.z1 - T, 0, 3); inner(G.x1 - T, G.x1 - 0.02, G.z0 + T, G.z1 - T, 0, 3);
  slab('roof', G.x0 + 0.01, G.x1 - 0.01, G.z0 + 0.01, G.z1 - 0.01, 3, ROOF, { under: 'concrete' }); inner(-5.7, -5.3, -7.7, -7.3, 0, 3);
  ramp(-13.5, -11.62, -9.4, -4.2, 'z', ROOF, KERB); slab('concrete', -13.5, -11.62, -11.6, -9.4, 0, ROOF);
  ramp(0.62, 2.5, -11.2, -6, 'z', KERB, ROOF); slab('concrete', 0.62, 2.5, -6, -4, 0, ROOF);

  /* Two solid blocks: flats across the alley, a workshop over the road. */
  const block = (kind, x0, x1, z0, z1, rows) => { const L = { s: [x0, z1], e: [x1, z1], n: [x1, z0], w: [x0, z0] }; for (const k of 'senw') wall(kind, k, ...L[k], rows[k], { corners: true }); const h = rows.s.length * 3; slabs.push({ mat: kind === 'f' ? 'brick' : 'render', x0: x0 + 0.4, x1: x1 - 0.4, z0: z0 + 0.4, z1: z1 - 0.4, y0: 0, y1: h }, { mat: 'roof', x0: x0 + 0.02, x1: x1 - 0.02, z0: z0 + 0.02, z1: z1 - 0.02, y0: h - 0.1, y1: h + 0.05 }); box(x0, x1, z0, z1, 0, h + 0.5); };
  block('a', 6, 12, -12, -3, { s: ['win2 door2', 'win2 win2', 'win3 win3'], e: ['win door win', 'win win1 win', 'win3 win1 win3'], n: ['door win2', 'win1 win2', 'win1 win3'], w: ['win wall win', 'win win1 win', 'win3 win1 win3'] });
  block('f', -15, -6, 9, 15, { s: ['win2 door win2', 'win2 win win2'], e: ['garage', 'win4 win4'], n: ['win2 door2 win2', 'win2 win2 win2'], w: ['win win', 'win win'] });

  /* ---------- Objects ---------- */
  const SIZE = { car: [1.76, 4.2, 1.36], barrel: 0.29, barrel2: 0.25, bag: null, tyre: null, box1: [0.52, 0.44, 1.12], box2: [0.92, 0.43, 1.12], crate1: [0.82, 0.4, 0.35], crate2: [0.52, 1.16, 0.46], crate3: [1.24, 0.52, 0.46], crate4: [0.82, 0.54, 0.3], barrier: [1.56, 0.44, 1.11], lamp: 0.13, bin: [0.66, 0.56, 0.91], aircon: [0.8, 0.38, 0.93], hydrant: 0.17, planter: [1.26, 0.47, 0.45], carton: [0.38, 0.52, 0.34], tree: 0.62, manhole: null, fencepost: null, shrub: null, camera: null, walllamp: null, shutter: null, 'fire-escape': null };
  const put = (m, x, z, turn = 0, o = {}) => {
    const y = o.y ?? level(x, z), s = o.s ?? 1, size = SIZE[m]; props.push({ m, x, y, z, turn, s }); if (!size || o.soft) return y;
    if (typeof size === 'number') { const r = size * s, h = m === 'lamp' ? 3.8 : m === 'tree' ? 3.2 : m === 'hydrant' ? 0.8 : 0.88 * s; solids.push({ kind: 'round', x, z, r, y0: y, y1: y + h, x0: x - r, x1: x + r, z0: z - r, z1: z + r }); return y + h; }
    const c = Math.abs(Math.cos(turn)), n = Math.abs(Math.sin(turn)), w = (size[0] * c + size[1] * n) * s, d = (size[0] * n + size[1] * c) * s; box(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + size[2] * s); return y + size[2] * s;
  };
  const Q = Math.PI / 2, pile = (m, x, z, turn, n, s = 1) => { let y = level(x, z); for (let i = 0; i < n; i++) y = put(m, x + (i % 2 ? 0.04 : 0), z, turn + (i % 2 ? 0.06 : 0), { y, s }); return y; };
  // Road: parked cars, road blocks, drain covers.
  put('car', -16.5, 1.35, Q + 0.02); put('car', -4.2, 5.2, Q - 0.03); put('car', 13.6, 1.35, Q); put('car', 18.4, 12.2, 0.02); put('car', -18.4, -14.2, 0.03);
  for (const [x, z, t] of [[7.4, 3.9, 0.12], [9, 4.1, -0.05], [-10.4, 2.3, Q + 0.1], [-10.3, 3.95, Q], [19.6, 3.2, Q], [-21, 3.4, Q]]) put('barrier', x, z, t);
  put('manhole', 1.2, 4.9); put('manhole', -13.2, 4.6); put('manhole', 16.4, 3.6);
  // Pavements.
  for (const [x, z] of [[-17.6, -0.62], [-3, -0.62], [9.4, -0.62], [-18, 7.2], [2.4, 7.2], [15.2, 7.2]]) put('lamp', x, z, z < 3 ? 0 : Math.PI);
  for (const [x, z, t] of [[-13.4, -1.1, 0.4], [4.4, -1.15, 2.1], [17.6, -1.2, 4], [-1.6, 7.9, 1.2], [9.6, 7.9, 3]]) put('tree', x, z, t, { s: 0.92 });
  put('hydrant', 6.6, -0.7, 0.5); put('hydrant', -8.6, 7.2, 2); put('bin', -0.4, -1.1, 0.1); put('bin', 12.9, -2.5, 1.4); put('bin', -5.2, 8.4, 0.2); put('box2', 13.6, -2.7, 0); put('box1', -15.9, -2.4, 0); put('box2', -16.8, -2.4, 0);
  for (const [x, z, t] of [[20.4, -1.2, 0], [21.2, 8, 0], [5.6, 8.2, 0], [-19.6, 8.2, 0]]) { put('planter', x, z, t); put('shrub', x - 0.5, z, t, { y: KERB + 0.38, s: 0.85 }); }
  // Inside the garage.
  put('box1', -10.85, -5.4, Q); put('barrel', -7.4, -11.2); put('barrel', -6.8, -11.3); put('barrel2', -7.1, -10.7); pile('crate2', -4.4, -11.2, Q, 2); put('crate3', -0.4, -7.2, Q); put('crate1', -0.4, -7.2, Q + 0.2, { y: KERB + 0.46 }); put('tyre', -5.2, -3.72, 0, { y: KERB + 0.31, s: 1.04 }); put('tyre', -4.4, -3.7, 0, { y: KERB + 0.31, s: 1.04 }); put('carton', -3.4, -3.8, 0.3); put('carton', -2.9, -3.85, 1); put('car', -9.9, -9, 0.02);
  // Up on its roof.
  put('aircon', -9.6, -10.2, 0, { y: ROOF }); put('aircon', -8.6, -10.2, 0, { y: ROOF }); put('aircon', -3, -5.2, Q, { y: ROOF }); put('crate3', -7, -4.1, 0, { y: ROOF }); put('crate4', -7, -4.1, 0.1, { y: ROOF + 0.46 }); put('crate3', -4.4, -8.4, Q, { y: ROOF }); put('barrel2', -10.6, -5.2, 0, { y: ROOF });
  // The alley and the yards behind.
  put('bin', 5.5, -10.4, 0.2); put('bag', 5.4, -9.6, 1); put('bag', 5.5, -9.1, 2.4); put('crate2', 5.6, -5.4, 0); put('carton', 3, -4.4, 0.6);
  pile('crate3', -17.4, -8, Q, 2); put('crate3', -16.8, -8, Q); for (const [x, z] of [[-20.8, -6], [-20.2, -6.3], [-20.7, -5.4], [15.4, -7.2], [15.9, -6.7]]) put('barrel', x, z, x + z); put('barrier', -9, -16.2, 0); put('barrier', -7.4, -16.1, 0.08); put('barrier', 2.6, -16.4, Q); put('barrier', 14.8, -15.6, 0.1); pile('crate3', 9.2, -17.6, 0.05, 2); put('crate3', 10.6, -17.5, 0); put('crate2', 9.2, -16.6, Q); put('bin', -12.6, -20.6, 0); put('bin', 6.6, -21.6, 0.1); put('box2', 18, -21.9, 0); put('car', 18.7, -14.6, 0.05); put('barrel2', -1.4, -20.8); put('barrel', -0.8, -21.1); put('bag', -13.6, -20.7, 0.4); put('tyre', -15.6, -11.4, 0.4, { y: KERB + 0.31 });
  // The fenced yard over the road. You can see and shoot through the wire, not walk through it.
  const fence = (x, z, side, n) => { const along = side === 'x'; for (let i = 0; i < n; i++) { const a = i * 1.99; props.push({ m: 'fence', x: along ? x + a + 1.97 : x, y: KERB, z: along ? z : z + a + 0.02, turn: along ? 0 : Q, s: 1 }); props.push({ m: 'fencepost', x: along ? x + a : x, y: KERB, z: along ? z : z + a, turn: 0, s: 1 }); } const e = n * 1.99; props.push({ m: 'fencepost', x: along ? x + e : x, y: KERB, z: along ? z : z + e, turn: 0, s: 1 }); box(along ? x - 0.06 : x - 0.05, along ? x + e + 0.06 : x + 0.05, along ? z - 0.05 : z - 0.06, along ? z + 0.05 : z + e + 0.06, KERB, 2.5, { thru: true }); };
  fence(0.4, 9.6, 'x', 3); fence(8.9, 9.6, 'x', 3); fence(0.4, 9.6, 'z', 2); fence(0.4, 16.1, 'z', 3); fence(14.9, 9.6, 'z', 3);
  pile('crate3', 4, 12.4, 0, 2); put('crate3', 4.2, 13.1, 0.1); pile('crate3', 10.6, 13.6, Q, 3); pile('crate3', 11.2, 13.6, Q, 2); put('crate3', 11.8, 13.6, Q); put('barrier', 7.4, 16.6, 0.04); put('barrier', 2.6, 18.2, Q); for (const [x, z] of [[13.4, 11.2], [13.9, 11.6], [13.6, 18.9], [6.2, 20.6]]) put('barrel', x, z, x); put('barrel2', 13, 18.6); put('crate2', 8.4, 20.2, Q); put('crate2', 8.4, 20.2, Q + 0.1, { y: KERB + 0.46 });
  // West yard over the road.
  put('barrier', -18.4, 12.6, 0.1); pile('crate3', -19.6, 17.6, 0, 2); put('crate3', -18.2, 17.5, 0.08); put('bin', -14.4, 15.5, 0); put('bin', -13.6, 15.5, 0.1); put('bag', -12.8, 15.5, 1); put('barrier', -9.4, 18.6, 0); put('barrier', -4, 12.8, Q); put('box1', -5.6, 9.6, Q); pile('crate2', -3.4, 18.4, 0, 2);
  // Fixed to the walls.
  put('fire-escape', 13, -7.5, Q, { y: 3.05 }); for (const [x, y, z, t] of [[-5.5, 2.2, -2.98, 0], [12.02, 2.2, -10.4, Q], [-8, 2.2, 15.02, 0]]) put('walllamp', x, z, t, { y }); for (const [x, y, z, t] of [[0.1, 2.6, -2.98, 0], [6.3, 2.75, -2.98, 0], [-6.4, 2.7, 8.98, Math.PI]]) put('camera', x, z, t, { y });
  // The score board on the garage roof.
  slab('plate', -8.9, -3.1, -11.6, -11.34, 3.75, 7.25); for (const x of [-8.2, -3.8]) slab('plate', x - 0.07, x + 0.07, -11.55, -11.41, ROOF, 3.75);

  /* ---------- Where people start and what they find ---------- */
  for (const [x, z] of [[-20, -19.5], [-3, -19], [8, -20.4], [20.4, -19.8], [20.6, -5], [-20.6, -1.6], [20.8, 5.4], [-20.8, 5.6], [-20.6, 20.4], [-3, 21], [12, 20.6], [20.6, 19.6], [4.4, -14], [-7, 20.6]]) spawns.push({ x, z });
  const gun = (g, x, z, y, every) => items.push({ kind: 'gun', gun: g, x, z, y, every }), more = (kind, every, l) => { for (const [x, z, y] of l) items.push({ kind, x, z, y, every }); };
  gun('rocket', 7.4, 14.2, undefined, 30); gun('sniper', -5.8, -10, ROOF, 22); gun('shotgun', -5, -5, undefined, 15); gun('shotgun', -4.4, 10.6, undefined, 15); gun('smg', 6.6, -1.4, undefined, 18); gun('smg', -17.2, 9.8, undefined, 18); gun('smg', 10.8, -14.6, undefined, 18);
  more('health', 18, [[-6.4, -9.4], [15.4, -10.4], [-19, -10.6], [10.6, 18.4], [-10.6, 16.6], [-2, -7.6, ROOF]]); more('ammo', 12, [[3.4, -8.2], [2, 3.4], [-13, 6.0], [17, 9.4], [-6, -14.2], [4.2, 16.4], [-19.4, 14.6], [18.4, -9]]);
}
