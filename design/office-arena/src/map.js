// The three places you can fight in. Pure data, no three.js, so a server could load the same file.
// x runs west to east, z north to south, y up, in metres. Every place reaches HALF in each direction.
export const HALF = 22;
export const things = [];   // what to draw (map-view.js)
export const solids = [];   // what stops people and shots (physics.js)
export const spawns = [];
export const items = [];
export const place = { id: '', stage: null, board: null };

const deco = (look, o) => { things.push({ look, ...o }); };
const solid = (x, z, w, d, h, y = 0) => { solids.push({ kind: 'box', x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y, y1: y + h }); };
const box = (look, x, z, w, d, h, y = 0, o = {}) => { deco(look, { x, z, w, d, h, y, ...o }); solid(x, z, w, d, h, y); };
const round = (look, x, z, r, h, o = {}) => { deco(look, { x, z, r, h, ...o }); solids.push({ kind: 'round', x, z, r, y0: 0, y1: h, x0: x - r, x1: x + r, z0: z - r, z1: z + r }); };
/** Stairs or a slope: the height goes from h0 (low x or z) to h1. */
const ramp = (look, x0, x1, z0, z1, axis, h0, h1, color) => { deco(look, { x0, x1, z0, z1, axis, h0, h1, color }); solids.push({ kind: 'ramp', x0, x1, z0, z1, y0: 0, y1: Math.max(h0, h1), axis, h0, h1 }); };
const trees = (kind, list) => { for (const [x, z, s = 1, tint = 0] of list) round(kind, x, z, 0.32 * s, 3 * s, { s, tint }); };
const GAP = { door: [0, 2.25], window: [1, 2.15] };
/** A small building you can walk into. Openings are [side, middle, kind], with side n, s, e or w. */
function house({ x0, x1, z0, z1, h = 2.8, color, trim = '#fff8ea', openings, roof = 'flat', roofColor }) {
  const t = 0.3, wall = (side, a, b, y, high) => { if (b - a < 0.05 || high < 0.05) return; const m = (a + b) / 2, l = b - a; if (side === 'n' || side === 's') box('wall', m, side === 'n' ? z0 + t / 2 : z1 - t / 2, l, t, high, y, { color }); else box('wall', side === 'w' ? x0 + t / 2 : x1 - t / 2, m, t, l, high, y, { color }); };
  for (const side of 'nsew') {
    const along = side === 'n' || side === 's', end = along ? x1 : z1; let from = along ? x0 : z0;
    for (const [, at, kind] of openings.filter((o) => o[0] === side).sort((a, b) => a[1] - b[1])) { const [lo, hi] = GAP[kind]; wall(side, from, at - 0.95, 0, h); wall(side, at - 0.95, at + 0.95, 0, lo); wall(side, at - 0.95, at + 0.95, hi, h - hi); deco('frame', { side, at, lo, hi, p: side === 'n' ? z0 : side === 's' ? z1 : side === 'w' ? x0 : x1, color: trim }); from = at + 0.95; }
    wall(side, from, end, 0, h);
  }
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0; if (roof === 'flat') box('slab', x, z, w, d, 0.2, h, { color: roofColor }); else box(roof, x, z, w + 0.5, d + 0.5, 1.9, h, { color: roofColor });
}
const VIOLET = '#7c55f7', LAV = '#b3a8ff', BLUE = '#3d72f5', PINK = '#ff7ab8', ORANGE = '#f58a3d', CREAM = '#fff3df', MINT = '#a8e6cb', PEACH = '#ffc9a8', WOOD = '#c98f5f', STONE = '#d9d2e6';
const gun = (g, x, z, y, every) => items.push({ kind: 'gun', gun: g, x, z, y, every }), health = (...l) => { for (const [x, z, y] of l) items.push({ kind: 'health', x, z, y, every: 18 }); }, ammo = (...l) => { for (const [x, z, y] of l) items.push({ kind: 'ammo', x, z, y, every: 12 }); };

const places = {
  park() {
    // Bandstand in the middle, with the rocket launcher.
    box('stone', 0, 0, 7, 7, 1, 0, { color: STONE }); ramp('steps', -1.3, 1.3, 3.5, 6.5, 'z', 1, 0, STONE); ramp('steps', -1.3, 1.3, -6.5, -3.5, 'z', 0, 1, STONE);
    for (const x of [-3.1, 3.1]) for (const z of [-3.1, 3.1]) box('post', x, z, 0.32, 0.32, 3, 1, { color: CREAM }); box('dome', 0, 0, 7.6, 7.6, 1.8, 4, { color: VIOLET });
    // Treehouse: the sniper rifle's lookout.
    round('bigtree', -13, -13, 1, 6.6); box('deck', -13, -13, 7, 6, 0.25, 2.6, { color: WOOD }); for (const x of [-16.2, -9.8]) for (const z of [-15.7, -10.3]) box('post', x, z, 0.3, 0.3, 2.6, 0, { color: '#9a6a45' });
    ramp('steps', -9.5, -2.9, -14.2, -11.8, 'x', 2.85, 0, WOOD); box('crate', -15.7, -10.8, 1, 1, 0.9, 2.85, { color: PEACH });
    // Pond with a footbridge.
    deco('water', { x: 13, z: -12, r: 5.6 }); ramp('steps', 5.6, 9, -13.2, -10.8, 'x', 0, 1.3, WOOD); box('deck', 13, -12, 8, 2.4, 0.2, 1.1, { color: WOOD }); ramp('steps', 17, 20.4, -13.2, -10.8, 'x', 1.3, 0, WOOD);
    for (const z of [-13.1, -10.9]) deco('rail', { x: 13, z, w: 8, y: 1.3, color: CREAM });
    for (const [x, z, r, h] of [[8.4, -7.4, 0.9, 1], [18.4, -17, 1.1, 1.2], [9, -17.6, 0.8, 0.9]]) round('rock', x, z, r, h);
    // A grassy mound in two steps.
    box('mound', -13, 12, 9, 8, 1, 0); box('mound', -14, 12, 5, 4.6, 1, 1); ramp('slope', -8.5, -5.6, 10, 14, 'x', 1, 0);
    // A cottage you can go into.
    house({ x0: 10, x1: 17, z0: 10, z1: 16, color: CREAM, openings: [['w', 13, 'door'], ['e', 13, 'window'], ['n', 12, 'window'], ['n', 15, 'door'], ['s', 13.5, 'window']], roof: 'gable', roofColor: PINK }); box('crate', 15.9, 14.9, 1.2, 1.2, 0.9, 0, { color: WOOD });
    // Hedges, benches, tables and a log.
    for (const [x, z, w, d, h] of [[-7.2, -3.4, 1.2, 5, 1.3], [7.4, 3.6, 1.2, 5, 1.3], [5.2, 9, 4.6, 1.1, 1.3], [-4.8, -8.6, 4.6, 1.1, 1.3], [0, 15.6, 6, 1.2, 2.3], [18.6, -3.4, 1.2, 6, 2.3], [-18.6, -1.4, 1.2, 5, 2.3], [6.6, -6, 1.2, 3, 1.3], [-4.6, 7.4, 1.2, 3, 1.3]]) box('hedge', x, z, w, d, h);
    box('bench', 11, -3.6, 2.4, 0.8, 0.5, 0, { color: WOOD }); box('bench', -11.4, 3, 0.8, 2.4, 0.5, 0, { color: WOOD }); box('table', 13, 4.4, 2.4, 1.6, 0.85, 0, { color: WOOD }); box('table', -13, -5.6, 2.4, 1.6, 0.85, 0, { color: WOOD }); box('log', 5.4, 18.6, 3.8, 0.9, 0.9);
    trees('tree', [[-19, -19, 1.3], [-6, -18.5, 1.1, 1], [3.5, -17.5, 1.2, 2], [19.6, -7.6, 1.1], [11.5, 0.6, 1.2, 1], [19.6, 6.8, 1.3, 2], [19.6, 19.4, 1.2], [8, 14.4, 1.1, 1], [-4.4, 19.4, 1.3], [-19.6, 6.4, 1.1, 2], [-10.4, -0.6, 1.2], [-19.4, 19.4, 1.2, 1], [-7.6, 18, 1, 2], [2.6, -11, 1, 1]]);
    for (const p of [[0, 0, 3.4, 44], [0, 0, 44, 3.2]]) deco('path', { x: p[0], z: p[1], w: p[2], d: p[3], color: '#efdcb8' }); deco('flowers', { list: [[-9, -7.4], [9.4, 7], [-3, 11.6], [17.6, 2.4], [-16.6, 5.4], [6, -9.4], [3.4, 13], [-12.6, 18.6]] });
    box('rim', 0, -22.5, 46, 1, 1.4); box('rim', 0, 22.5, 46, 1, 1.4); box('rim', -22.5, 0, 1, 44, 1.4); box('rim', 22.5, 0, 1, 44, 1.4);
    gun('rocket', 0, 0, 1, 30); gun('sniper', -14.8, -14.6, 2.85, 22); gun('shotgun', 13, -12, 1.3, 15); gun('shotgun', -15.4, 1.4, 0, 15); gun('smg', -14, 12, 2, 18); gun('smg', 13, 13, 0, 18);
    health([-19, -9], [19.4, 3], [0, 18.6], [9, -19.5], [-9.6, 7]); ammo([8.6, -1.8], [-9, -9.6], [5.6, 6.6], [18.8, 15], [-18.8, 15.6], [-3.4, -17]);
    spawns.push([-20, -16], [17, -19.8], [-20.4, 20.6], [20.6, 11], [0, 20.4], [-20.6, 3.4], [20.6, -1], [0.6, -20], [5.4, 16.4], [-9.6, -18.6], [8, -14.8], [-8.8, 17]);
    return { stage: { x: 0, y: 0, z: 7.6 }, board: { x: 0, z: -21.6, y: 3.1, w: 8 } };
  },
  town() {
    // Square with a fountain; the rocket launcher is on top of it.
    box('stone', 0, 0, 9, 9, 0.35, 0, { color: STONE }); round('fountain', 0, 0, 1.7, 1.4);
    // Two buildings with roofs you can walk on, joined by a footbridge with the sniper rifle.
    box('building', -13, -12, 9, 8, 3, 0, { color: PEACH, flat: true }); ramp('steps', -17.5, -10.5, -8, -5.6, 'x', 0, 3, STONE);
    house({ x0: 8.5, x1: 17.5, z0: -16, z1: -8, color: LAV, openings: [['w', -12, 'door'], ['n', 13, 'door'], ['n', 10.4, 'window'], ['n', 15.7, 'window'], ['e', -12, 'window']], roofColor: '#8d83c9' }); ramp('steps', 10.5, 17.5, -8, -5.6, 'x', 3, 0, STONE);
    box('deck', 0, -12, 17, 2, 0.2, 2.85, { color: WOOD }); for (const z of [-13, -11]) deco('bunting', { x: 0, z, w: 17, y: 3.05 }); box('crate', -14.6, -13, 1.2, 1.2, 1, 3, { color: MINT }); box('crate', 14.4, -13.6, 1.2, 1.2, 1, 3, { color: PEACH });
    // The bakery, and a corner shop you can go into.
    box('building', -15, 13, 8, 9, 5.4, 0, { color: PINK, roof: VIOLET }); house({ x0: 9.5, x1: 16.5, z0: 9.5, z1: 16.5, color: MINT, openings: [['w', 13, 'door'], ['n', 13, 'door'], ['e', 13, 'window'], ['s', 11.6, 'window'], ['s', 14.6, 'window']], roof: 'gable', roofColor: ORANGE }); box('crate', 15.4, 15.4, 1.2, 1.2, 0.9, 0, { color: WOOD });
    // Market stalls, parked cars, crates and barrels.
    for (const [x, z, c] of [[-5.6, 7.2, ORANGE], [4.6, 7.8, BLUE], [-7.4, -2.6, VIOLET]]) { box('stall', x, z, 3, 1.2, 1, 0, { color: c }); solid(x, z, 3.4, 2, 0.2, 2.5); }
    box('car', 8.4, 1.4, 2, 4.2, 1.15, 0, { color: BLUE }); box('car', -8.6, 17.6, 2, 4.2, 1.15, 0, { color: ORANGE }); box('car', 1.4, -17.6, 4.2, 2, 1.15, 0, { color: PINK }); box('car', 18.4, 4.4, 2, 4.2, 1.15, 0, { color: CREAM });
    for (const [x, z, s, y, c] of [[5.8, -6.6, 1.1, 0, WOOD], [6.9, -6.4, 1.1, 0, PEACH], [6.3, -6.5, 0.9, 1.1, WOOD], [-19, -3, 1.1, 0, WOOD], [-3.4, 14.4, 1.1, 0, MINT], [19.4, -17.8, 1.1, 0, WOOD], [6.4, 16.8, 1.1, 0, LAV]]) box('crate', x, z, s, s, s === 1.1 ? 1.1 : 0.9, y, { color: c });
    for (const [x, z] of [[-4.6, -6.6], [-5.6, -6.2], [12.6, 6.4], [-19.6, 4.6]]) round('barrel', x, z, 0.45, 1); for (const [x, z] of [[-4.9, 4.9], [4.9, -4.9], [4.9, 4.9], [-4.9, -4.9], [-9.6, 7.6], [19.6, 9]]) round('lamp', x, z, 0.12, 3.6);
    box('wall', -13, 3, 6, 0.6, 1.2, 0, { color: STONE }); box('wall', 13.6, -1, 0.6, 5, 1.2, 0, { color: STONE }); box('wall', 0, 18, 7, 0.6, 2.1, 0, { color: STONE }); box('planter', -14, -0.6, 2.2, 2.2, 0.7); box('planter', -2.4, 12.6, 2.2, 2.2, 0.7); trees('tree', [[-14, -0.6, 1.1, 1], [-2.4, 12.6, 1.1, 2], [20, 19.6, 1.1], [-20, -19.6, 1.1, 2]]);
    for (const p of [[0, 0, 5, 44], [0, 2, 44, 4.6]]) deco('path', { x: p[0], z: p[1], w: p[2], d: p[3], color: '#a99fc4' });
    const c = [PEACH, LAV, PINK, MINT, CREAM, '#a9c4ff'], far = (x, z, w, d, i) => box('building', x, z, w, d, 5 + (i * 7 % 5) * 0.9, 0, { color: c[i % 6], roof: [VIOLET, ORANGE, BLUE][i % 3], plain: true });
    for (let i = 0; i < 6; i++) { const u = -20 + i * 8; far(u, -25, 8, 6, i); far(u, 25, 8, 6, i + 3); if (i < 6) { far(-25, -18.3 + i * 7.32, 6, 7.32, i + 1); far(25, -18.3 + i * 7.32, 6, 7.32, i + 4); } }
    gun('rocket', 0, 0, 1.4, 30); gun('sniper', 0, -12, 3.05, 22); gun('shotgun', 13, 12, 0, 15); gun('shotgun', -9, 1.4, 0, 15); gun('smg', 13, -12, 0, 18); gun('smg', -6, 10.4, 0, 18);
    health([-19.6, -9.4], [19.6, -1.6], [-9.6, 13], [9, -19], [13, -10.4, 3]); ammo([4.6, 3], [-3.6, -8.6], [19.4, 14], [-13, 5.6], [-15.6, -18.8], [3.6, 19.6], [-13.4, -10.4, 3]);
    spawns.push([-19.6, -17.4], [20.4, -20], [-20.4, 19.6], [20.4, 17], [-20.4, 1], [20.4, 1], [-2.4, 20.4], [-3.4, -20.2], [6.4, 13], [-9.8, -19.4], [8, 19.6], [-2, 9.8]);
    return { stage: { x: 0.4, y: 0, z: 8.6 }, board: { x: 0, z: -21.8, y: 3.4, w: 7 } };
  },
  beach() {
    // A sandcastle big enough to fight over, with the rocket launcher in the keep.
    box('sand', 0, 0, 10, 10, 1, 0); box('sand', 0.6, 0, 6.2, 5, 1.4, 1, { castle: true }); ramp('slope', -1.3, 1.3, 5, 8, 'z', 1, 0, '#f0cf96'); ramp('slope', -1.3, 1.3, -8, -5, 'z', 0, 1, '#f0cf96'); ramp('slope', -4.9, -2.5, -3.6, 1, 'z', 1, 2.4, '#f0cf96');
    for (const x of [-4.4, 4.4]) for (const z of [-4.4, 4.4]) round('tower', x, z, 0.95, 2.7, { color: x * z > 0 ? VIOLET : ORANGE });
    // Boardwalk with beach huts.
    box('deck', 0, -15.6, 26, 4.2, 1, 0, { color: WOOD, solid: true }); ramp('steps', 13, 16, -17.6, -13.6, 'x', 1, 0, WOOD); ramp('steps', -16, -13, -17.6, -13.6, 'x', 0, 1, WOOD); ramp('steps', -1.4, 1.4, -13.5, -10.5, 'z', 1, 0, WOOD);
    [[-9.5, PINK], [-5.5, MINT], [5.5, '#a9c4ff'], [9.5, PEACH]].forEach(([x, c]) => box('hut', x, -16.6, 2.6, 2, 2.5, 1, { color: c }));
    // Lifeguard tower: the sniper rifle's lookout.
    box('deck', 14.6, 1.4, 4.8, 4.8, 0.2, 2.6, { color: CREAM }); for (const x of [12.5, 16.7]) for (const z of [-0.7, 3.5]) box('post', x, z, 0.28, 0.28, 2.6, 0, { color: ORANGE }); for (const x of [12.5, 16.7]) box('post', x, -0.7, 0.2, 0.2, 2.3, 2.8, { color: CREAM }); box('slab', 14.6, 0, 5, 2.4, 0.2, 5.1, { color: ORANGE }); ramp('steps', 13.4, 15.8, 3.8, 10.3, 'z', 2.8, 0, CREAM);
    // Beach bar you can go into.
    house({ x0: -18, x1: -11, z0: -7, z1: 0, color: PEACH, openings: [['e', -3.5, 'door'], ['s', -14.5, 'door'], ['n', -14.5, 'window'], ['w', -3.5, 'window']], roof: 'thatch', roofColor: '#e2b866' }); box('stall', -14.4, -5.4, 3, 1, 1, 0, { color: PINK, bare: true });
    // Boat, ice-cream van, rocks, surfboards and cool boxes.
    box('boat', -12.5, 11, 2.8, 6.4, 1.1, 0, { color: BLUE }); box('van', 7.6, 13, 5, 2.4, 2.7, 0, { color: PINK });
    for (const [x, z, r, h] of [[-19, 16.8, 1.5, 1.6], [-16.8, 18.6, 1.1, 1.1], [17.8, 17.4, 1.6, 1.9], [19.4, 15.4, 1, 1], [19.2, -8.6, 1.4, 1.5], [-19.6, 4.6, 1.2, 1.3], [7.6, -7.4, 1, 1.05]]) round('rock', x, z, r, h, { warm: true });
    for (const [x, z, c] of [[-7.6, 4.6, VIOLET], [8.8, 5.6, ORANGE], [-7.2, -8.6, PINK]]) box('surf', x, z, 1.5, 0.35, 2.3, 0, { color: c });
    for (const [x, z, c] of [[-5, 13.4, BLUE], [5.4, 16.4, MINT], [10.6, -4.4, PINK], [-8.6, 0.6, ORANGE]]) { deco('parasol', { x, z, color: c }); solids.push({ kind: 'round', x, z, r: 0.08, y0: 0, y1: 2.6, x0: x - 0.08, x1: x + 0.08, z0: z - 0.08, z1: z + 0.08 }); deco('towel', { x: x + 1.4, z: z + 0.4, turn: x, color: c }); }
    for (const [x, z, w, d, c] of [[-3.6, 14.8, 1.5, 1, ORANGE], [12, -6.6, 1.5, 1, VIOLET], [-8, 16.4, 1.1, 1.1, PEACH], [2.6, 11, 1.5, 1, PINK], [18.6, 8.6, 1.1, 1.1, WOOD]]) box('crate', x, z, w, d, 0.9, 0, { color: c }); box('log', -4.6, 9.6, 3.8, 0.9, 0.9); box('log', 9.4, 9, 3.8, 0.9, 0.9);
    trees('palm', [[-19.4, -11, 1.2], [19.2, -13.4, 1.25], [-20, 9.4, 1.1], [12.4, 18.6, 1.2], [-1.8, 19.6, 1.1], [20, 3.4, 1.15], [-10.6, 19.4, 1.25], [-9.4, -4.8, 1.1], [10.2, -9.6, 1.1]]);
    gun('rocket', 0.6, 0, 2.4, 30); gun('sniper', 14.6, 0.4, 2.8, 22); gun('shotgun', -13.4, -2.2, 0, 15); gun('shotgun', 14.4, 14.4, 0, 15); gun('smg', 0, -16, 1, 18); gun('smg', -9, 12, 0, 18);
    health([-17, 13.6], [18.6, 11.6], [0, 13.6], [18.4, -17.4], [-19.6, -14.4]); ammo([8.4, 1], [-7, -11.6], [5, 17.8], [-19.4, 1.6], [14.6, -9.6], [-7.5, -14.2, 1], [9, -1.6]);
    spawns.push([-20, -19.6], [20.4, -20], [-20.4, 20.4], [20.4, 20.4], [-20.4, -3], [20.4, -3.4], [3, 20], [-6, 20], [0, -20], [-14, 6], [10.4, 6.8], [16.8, -12]);
    return { stage: { x: -0.6, y: 0, z: 11 }, board: { x: 0, z: -20.6, y: 3.7, w: 7, posts: true } };
  },
};
export const PLACES = [{ id: 'park', name: 'Park' }, { id: 'town', name: 'Town' }, { id: 'beach', name: 'Beach' }];
/** Swaps the lists above over to another place. */
export function useMap(id) {
  for (const l of [things, solids, spawns, items]) l.length = 0; Object.assign(place, { id }, places[id]()); const s = spawns.map(([x, z]) => ({ x, y: 0, z })); spawns.length = 0; spawns.push(...s);
}
