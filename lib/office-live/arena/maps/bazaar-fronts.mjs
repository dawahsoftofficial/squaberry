// What hangs on the bazaar's walls: windows, bays, balconies, coolers, boards and awnings. The page draws them
// (made-bazaar.js) and the rules let you stand on them, so both read these lists.
const HIGH = 6.6, R = 3.3;

/** Things in equal bays along a wall: side it faces, from, to, the wall, how high, what is in each bay, look. */
export const ROWS = [
  ['e', -22.2, -14, -3, 3.45, 'win jhar win', 1],
  ['e', -22.2, -14, -3, 6.55, 'balc two win', 3],
  ['e', -6, -1.6, -3, 3.4, 'jhar', 4],
  ['e', 8.4, 14.6, -3, 3.45, 'balc jhar', 2],
  ['e', 16.8, 22.2, -3, 1.5, 'shut:masala shut:bartan', 5],
  ['e', 16.8, 22.2, -3, 3.45, 'win balc win', 3],
  ['e', 16.8, 22.2, -3, 6.4, 'win win win', 5],
  ['w', -22.2, -15.6, 3, 3.45, 'jhar balc', 0],
  ['w', 2.8, 9, 3, 3.45, 'win jhar', 2],
  ['w', 17, 22.2, 3, 1.5, 'shut:kitab shut:chappal', 1],
  ['w', 17, 22.2, 3, 3.45, 'two jhar', 4],
  ['w', 17, 22.2, 3, 6.5, 'win win', 2],
  ['s', -9.4, -3, -1.6, 1.5, 'shut:ras door shut:mobile', 1],
  ['s', -9.4, -3, -1.6, 3.55, 'ad:ad-chai win', 3],
  ['n', 3, 9.4, 2.8, 1.5, 'shut:samosa door', 2],
  ['n', 3, 9.4, 2.8, 3.6, 'win ad:ad-lassi', 3],
  ['n', 11.6, 17, 2.8, 1.5, 'ink:parking door', 2],
  ['n', 11.6, 17, 2.8, 3.5, 'balc win', 4],
  ['s', -22, -9.4, -14, 1.5, 'door ink:kachra shut: door', 2],
  ['s', -22, -9.4, -14, 3.5, 'win balc two win', 3],
  ['s', -9.4, -3, -14, 1.5, 'ink:tuition door', 1],
  ['s', -9.4, -3, -14, 3.5, 'balc win', 1],
  ['s', -9.4, -3, -14, 6.6, 'win win', 2],
  ['n', -9.4, -3, -11.8, 1.6, 'slip: ink:aao', 0],
  ['w', -6, -1.6, -9.4, 3.4, 'cool win', 2],
  ['s', 3, 9.4, -15.6, 1.5, 'door ink:kachra', 3],
  ['s', 3, 9.4, -15.6, 3.5, 'win cool', 1],
  ['n', 11.6, 17, -13.4, 1.5, 'shut: door', 2],
  ['n', 11.6, 17, -13.4, 3.5, 'balc win', 5],
  ['w', -13.4, -7, 11.6, 3.4, 'win cool win', 1],
  ['w', -13.4, -7, 11.6, 1.5, 'door ink:deewar', 1],
  ['e', -15.6, -22.2, 9.4, 3.4, 'win win', 3],
  ['e', -15.6, -22.2, 9.4, 1.4, 'slip: door', 2],
  ['e', -13.4, -7, 17, 1.5, 'shut:bijli ink:parking door', 1],
  ['e', -13.4, -7, 17, 3.5, 'win balc win', 2],
  ['e', -7, -1.6, 17, 1.55, 'ink:kachra slip:', 0],
  ['e', 2.8, 8.8, 17, 1.5, 'shut:phal shut:kapra', 3],
  ['e', 2.8, 8.8, 17, 3.5, 'jhar win', 0],
  ['e', 17, 22.2, 17, 1.5, 'shut:kiryana door', 4],
  ['e', 17, 22.2, 17, 3.5, 'balc two', 1],
  ['e', 17, 22.2, 17, 6.5, 'win win', 1],
  ['n', 3, 17, 17, 1.5, 'door ink:tuition shut: door ink:kachra', 1],
  ['n', 3, 17, 17, 3.5, 'win balc cool two win', 1],
  ['n', 3, 17, 17, 6.5, 'win two win win', 1],
  ['n', -22, -3, 16.8, 1.5, 'shut:kapra door ink:kiraya shut: ink:deewar door', 2],
  ['n', -22, -3, 16.8, 3.5, 'win balc two jhar cool win', 2],
  ['n', -22, -3, 16.8, 6.4, 'win win two win win', 3],
  ['s', -9.4, -3, 14.6, 1.5, 'ink:aao door', 1],
  ['s', -9.4, -3, 14.6, 3.5, 'win cool', 1],
  ['w', 8.4, 14.6, -9.4, 1.5, 'door ink:parking', 1],
  ['w', 8.4, 14.6, -9.4, 3.5, 'win balc', 4],
  ['n', -9.4, -3, 8.4, 3.6, 'win win', 1],
  ['w', 2.8, 8.8, 11.6, 1.5, 'ink:rasta door', 3],
  ['w', 2.8, 8.8, 11.6, 3.5, 'win two', 3],
  ['e', 2.8, 9, 9.4, 1.5, 'slip: door', 2],
  ['e', 2.8, 9, 9.4, 3.5, 'cool win', 5],
  ['s', 11.6, 17, 8.8, 3.6, 'win win', 2],
  ['s', 3, 9.4, 9, 3.6, 'win win', 0],
  // East of the raksha lane: two closed houses and the family's, with the service road behind them.
  ['w', -22.2, -14.2, 22.3, 1.5, 'shut:kitab door shut:', 1], ['w', -22.2, -14.2, 22.3, 3.35, 'balc win jhar', 2], ['s', 22.3, 28.6, -14.2, 1.5, 'door ink:rishta', 2], ['s', 22.3, 28.6, -14.2, 3.35, 'win cool', 3], ['e', -22.2, -14.2, 28.6, 1.5, 'ink:shadi shut: door', 3], ['e', -22.2, -14.2, 28.6, 3.35, 'two balc win', 1],
  ['w', -11.8, -8.8, 22.4, 0.05, 'win', 2], ['w', -7.2, -3, 22.4, 0.05, 'win', 5], ['s', 22.4, 26.4, -3, 0.05, 'win', 1], ['e', -11.8, -7, 30.6, 0.05, 'win win', 3], ['n', 22.4, 28.4, -11.8, 0.05, 'win win', 0],
  ['w', 13.4, 22.2, 22.3, 1.5, 'door shut:mobile ink:shadi', 0], ['w', 13.4, 22.2, 22.3, 3.35, 'win jhar two', 4], ['n', 22.3, 28.6, 13.4, 1.5, 'ink:thook door', 1], ['n', 22.3, 28.6, 13.4, 3.35, 'balc win', 3], ['e', 13.4, 22.2, 28.6, 1.5, 'shut:bijli door ink:parking', 2], ['e', 13.4, 22.2, 28.6, 3.35, 'win win balc', 5],
  // West of the courtyard and the truck yard, along the far lane.
  ['s', -29.6, -22.3, -14, 1.5, 'ink:peshab door', 1], ['s', -29.6, -22.3, -14, 3.5, 'win balc', 2], ['w', -22.2, -14, -29.6, 1.5, 'shut:chappal door ink:thook', 2], ['w', -22.2, -14, -29.6, 3.5, 'win jhar cool', 3], ['n', -29.6, -22.3, -11.8, 1.5, 'ink:gadha door', 2], ['n', -29.6, -22.3, -11.8, 3.4, 'cool win', 1], ['w', -11.8, -7, -29.6, 1.5, 'door ink:baba', 3], ['w', -11.8, -7, -29.6, 3.4, 'win win', 0],
  ['n', -29.6, -22.3, 11.6, 1.5, 'shut:general ink:peshab', 3], ['n', -29.6, -22.3, 11.6, 3.5, 'balc win', 1], ['w', 11.6, 22.2, -29.6, 1.5, 'door shut:kapra ink:rishta door', 1], ['w', 11.6, 22.2, -29.6, 3.5, 'win two jhar win', 2],
];
/** Counters cut into a wall: side, from, to, the wall, what it sells, awning colours (true for tin). */
export const SHOPS = [
  ['e', -21.4, -18.7, -3, 'bartan', ['#c4463d', '#ead9b4']],
  ['e', -17.7, -14.9, -3, 'darzi', ['#4b7f9a', '#4b7f9a', true]],
  ['e', -5.3, -2.5, -3, 'mobile', ['#b9862f', '#b9862f', true]],
  ['e', 9, 11.3, -3, 'general', ['#ee9a2c', '#efe3c4']],
  ['e', 11.8, 14, -3, 'bijli', ['#3f7a54', '#3f7a54', true]],
  ['w', -21.5, -19.1, 3, 'kitab', ['#2d5f8f', '#ead9b4']],
  ['w', -18.4, -16.3, 3, 'chappal', ['#8a5a3a', '#8a5a3a', true]],
  ['w', 3.6, 5.8, 3, 'mithai', ['#c4201f', '#ffe9b0']],
  ['w', 6.2, 8.4, 3, 'samosa', ['#e07a2a', '#efe3c4']],
  ['s', 12.3, 14.4, -1.6, 'tandoor', ['#a8482f', '#efe3c4']],
  ['s', 14.7, 16.5, -1.6, 'ras', ['#7fb52b', '#efe3c4']],
];
/** The ledge along the top of a front: side, from, to, the wall, how high, kind. */
export const CROWNS = [
  ['e', -22.2, -14, -3, 9.8, 1],
  ['e', -11.8, -6, -3, R + 0.7, 0],
  ['e', -6, -1.6, -3, HIGH - 0.06, 0],
  ['e', 2.8, 8.4, -3, R + 0.7, 2],
  ['e', 8.4, 14.6, -3, HIGH, 1],
  ['e', 16.8, 22.2, -3, 9.4, 2],
  ['w', -22.2, -15.6, 3, HIGH, 2],
  ['w', -13.4, -7.4, 3, R + 0.7, 1],
  ['w', 2.8, 9, 3, HIGH, 1],
  ['w', 9, 14.8, 3, R + 0.7, 0],
  ['w', 17, 22.2, 3, 9.6, 1],
  ['s', 11.6, 17, -1.6, R + 0.7, 2],
  ['w', -22.25, -14.2, 22.3, 7.3, 1], ['e', -22.25, -14.2, 28.6, 7.3, 0], ['s', 22.3, 28.6, -14.2, 7.3, 2], ['w', 13.4, 22.25, 22.3, 8.1, 2], ['e', 13.4, 22.25, 28.6, 8.1, 1], ['n', 22.3, 28.6, 13.4, 8.1, 0], ['w', -11.8, -3, 22.4, 4, 0],
  ['w', -22.25, -14, -29.6, 7.2, 2], ['s', -29.6, -22.3, -14, 7.2, 0], ['w', -11.8, -7, -29.6, 6, 1], ['n', -29.6, -22.3, -11.8, 6, 1], ['w', 11.6, 22.25, -29.6, 8.6, 1], ['n', -29.6, -22.3, 11.6, 8.6, 2],
];
/** Awnings over the open shops: side, x, z on the wall, how far along, how high, wide, deep, colours, tin. */
export const AWNINGS = [
  ['e', -3, -7.5, 0, 2.6, 2.1, 1, '#2f7f72', '#efe3c4'], ['e', -3, 5.6, 1.2, 2.58, 2, 0.9, '#c4201f', '#f4efe2'], ['w', 3, -10.45, -1.2, 2.58, 2.1, 1, '#e8488b', '#ffe27a'], ['s', 5.5, -1.6, 0, 2.58, 4.6, 1.5, '#c4201f', '#f2e4bf'], ['w', 3, 11.9, -1.4, 2.58, 2.2, 1.1, '#2f8a4a', '#efe3c4'], ['w', 3, 11.9, 1.4, 2.58, 2.2, 1.1, '#2f8a4a', '#efe3c4'], ['e', 17, 11.6, 0.7, 2.6, 2.7, 1.2, '#7f8f98', '#7f8f98', true],
  ['s', -26.2, -1.6, 0, 2.58, 6.2, 1.3, '#1f7a4a', '#f4efe2'], ['w', -29.6, -4.7, 0, 2.58, 3.2, 1.1, '#1f7a4a', '#f4efe2'], ['n', -26.1, 2.8, 0, 2.58, 6.2, 1.2, '#b9862f', '#b9862f', true], ['w', -29.6, 4.8, 0, 2.58, 3, 1.1, '#c4201f', '#f4efe2'],
];
/** Boards over the open shops, which stand out from the wall a little: side, x, z, how far along, how high, wide, painting. */
export const BOARDS = [
  ['e', -3, -10, 0, 2.62, 2.7, 'masala'], ['e', -3, -7.5, 0, 2.62, 2.3, 'kiryana'], ['e', -3, 5.6, 0, 2.62, 3, 'hajjam'], ['w', 3, -10.45, 0, 2.62, 3.1, 'kapra'], ['w', 3, -4.4, 0, 2.62, 3, 'chai'], ['s', 5.5, -1.6, 0, 2.62, 3.3, 'chai'], ['w', 3, 11.9, 0, 2.62, 3.2, 'phal'], ['n', -8, 2.8, 0, 2.6, 1.9, 'hajjam'], ['e', 17, 11.6, 0, 2.62, 3.6, 'puncture'],
  ['s', -26.2, -1.6, 0, 2.62, 3.4, 'paan'], ['w', -29.6, -4.7, 0, 2.62, 2.9, 'paan'], ['n', -26.1, 2.8, 0, 2.62, 3.4, 'naan'], ['w', -29.6, 4.8, 0, 2.62, 2.9, 'naan'],
];
/** Cloth over the streets: from and to, how high at the west and east ends, colour, how far it sags. */
export const TARPS = [
  [-3, 3.05, -18.4, -15.7, 4.9, 4.5, '#3f78a8'],
  [-3, 3, -13.2, -11, 4.35, 4.15, '#d9813a'],
  [-3.1, 3.1, 4, 6, 4.3, 4.9, '#c65a4a', 0.4],
  [-3, 3, 14.9, 17.2, 4.8, 4.7, '#e0b24a'],
  [-9.4, -3.1, -14.7, -12.65, 5.2, 4.7, '#7da37a', 0.3],
  [9.4, 11.7, -11.2, -8.8, 4.2, 4.6, '#b85a78', 0.2],
  [9.35, 11.7, 9.3, 11.8, 4.1, 4.2, '#4f8a96', 0.2],
  [-11.7, -9.3, -7.2, -4.9, 3.4, 4.2, '#d8c08a', 0.18],
  [12, 16.6, -17.6, -15.7, 2.95, 3.5, '#9a7a58', 0.2],
  [17, 22.3, -20.6, -18, 4.3, 4.4, '#d9813a', 0.4],
  [17, 22.3, 14.2, 16.8, 4.2, 4.3, '#3f78a8', 0.4],
  [-34.9, -29.6, -10.6, -8.2, 4.2, 4.0, '#c65a4a', 0.4],
  [-34.9, -29.6, 13, 15.4, 4.3, 4.1, '#7da37a', 0.4],
  [-27.4, -24, -14, -11.8, 4.3, 4.3, '#e0b24a', 0.2],
];
/** The houses that close the place in: side they face, from, to, how high, colour, band, bays at street level, bays above, the wall if not the edge, far away. */
export const RING = [
  ['s', 9.4, 17, 6.9, '#d8b48c', '#8f5a3f', 'door ink:kachra shut:', 'win balc win'], ['s', 17, 22.4, 6.2, '#b9cbb4', '#5f7f62', '', 'two two'], ['s', 22.4, 29, 6.6, '#e0c9a4', '#8f6b45', '', ''], ['s', -36, -29.6, 7.6, '#d9b1b5', '#8e4f43', 'door shut:ras', 'win balc'],
  ['n', 16.8, 22.4, 7.1, '#c4d6d0', '#4f7f78', 'door shut:tandoor', 'win balc'], ['n', -3.2, 3.2, 9.6, '#e2b6a0', '#96493d', 'shut:darzi shut:general', 'jhar balc'], ['n', 22.4, 29, 7, '#cdb7c9', '#77597d', '', ''], ['n', -36, -29.6, 8.2, '#bcd0da', '#4c6e8c', 'shut:darzi door', 'jhar win'],
  // Across the far lane, with a gap where another street runs off to the west.
  ['e', -22.4, -15.6, 7.4, '#dcc58d', '#a05a35', 'ink:wickets door shut:kitab', 'balc win two', -34.9], ['e', -15.6, -9.4, 9.7, '#bcd0da', '#4c6e8c', 'shut:bartan door ink:gadha', 'win jhar win', -34.9], ['e', -9.4, -3, 6.7, '#e0a98e', '#90483c', 'door ad:ad-lassi', 'win balc', -34.9], ['e', 4, 10.4, 9.9, '#cfd8b8', '#6d8455', 'shut:chappal door', 'balc win', -34.9], ['e', 10.4, 16.4, 7, '#d9bfd0', '#7d5a78', 'door shut:general ink:baba', 'win jhar', -34.9], ['e', 16.4, 22.4, 9.4, '#e3d2a5', '#9b6b3a', 'shut:mithai door', 'balc two', -34.9],
  ['s', -45, -41.9, 7.2, '#c9b08d', '#8f7354', 'shut:mobile', 'win', -3], ['s', -54, -45, 9.4, '#c79a80', '#7a4a3a', 'shut:kapra door shut:bijli', 'balc win jhar', -3, true], ['s', -64, -54, 7, '#b7c4b8', '#5f7f62', 'door shut:phal shut:', 'win balc win', -3, true],
  ['n', -46, -41.9, 9.2, '#d9b48c', '#8f5a3f', 'shut:samosa', 'balc', 4], ['n', -55, -46, 6.8, '#dcc6a0', '#a7643c', 'door shut:kitab shut:general', 'win jhar win', 4, true], ['n', -64, -55, 9.6, '#b9c2c9', '#54789a', 'shut:mithai shut: door', 'balc win win', 4, true], ['e', -7, 9, 8.4, '#e3d0a2', '#a7643c', 'shut:masala door shut:ras', 'win jhar balc', -64, true],
];

/* ---------- Where each thing is ---------- */
const across = (side) => side === 'e' || side === 'w';
/** The bays of a row: { kind, with, x, z, w }, left to right as you face the wall. */
export function bays([side, a, b, plane, y, list, look = 0]) {
  const L = list.split(' ').filter(Boolean), W = Math.abs(b - a), first = side === 's' || side === 'w', lo = Math.min(a, b), hi = Math.max(a, b), w = W / L.length;
  return L.map((t, i) => { const [kind, extra] = t.split(':'), c = first ? lo + w * (i + 0.5) : hi - w * (i + 0.5); return { kind, extra, c, w, y, side, plane, look, x: across(side) ? plane : c, z: across(side) ? c : plane }; });
}
/** The rows of one of the houses round the edge. */
export function ringRows([side, a, b, h, , , low, high, at, far], i) {
  const near = at ?? (side === 'e' || side === 's' ? -22.3 : 22.3), out = low ? [[side, a, b, near, 1.5, low, i, far]] : [];
  for (let y = 3.3, k = 0; high && y < h - 2.4; y += 3.1, k++) out.push([side, a, b, near, y, k ? high.split(' ').reverse().join(' ') : high, i + k, far]); return { near, rows: out };
}
/** A box in front of a wall: along it from `a` to `b`, and out from it from `c` to `d`. */
const front = (side, x, z, a, b, c, d) => (side === 's' ? [x + a, x + b, z + c, z + d] : side === 'n' ? [x - b, x - a, z - d, z - c] : side === 'e' ? [x + c, x + d, z - b, z - a] : [x - d, x - c, z + a, z + b]);
export const boardHigh = (w) => w * 168 / 680;
/** Everything on the fronts you can stand on. `free(x0, x1, z0, z1, y0, y1)` says whether a spot may be used (ladders keep theirs). */
export function ledges(solids, free) {
  const put = (r, y0, y1, o) => { if (free(...r, y0, y1)) solids.push({ kind: 'box', x0: r[0], x1: r[1], z0: r[2], z1: r[3], y0, y1, ...o }); }, RAIL = { thru: true };
  const slope = (side, x, z, a, b, d, y, drop, o) => { const r = front(side, x, z, a, b, 0, d); if (free(...r, y - drop, y)) solids.push({ kind: 'ramp', x0: r[0], x1: r[1], z0: r[2], z1: r[3], axis: across(side) ? 'x' : 'z', y0: y - drop - 0.06, y1: y, h0: side === 'e' || side === 's' ? y : y - drop, h1: side === 'e' || side === 's' ? y - drop : y, ...o }); };
  for (const row of [...ROWS, ...RING.filter((r) => !r[9] && !(r[8] < -40)).flatMap((r, i) => ringRows(r, i).rows)]) for (const { kind, extra, x, z, w, y, side } of bays(row)) {
    const at = (half, d, y0, y1, o, c = 0) => put(front(side, x, z, -half, half, c, d), y0, y1, o);
    if (kind === 'win' || kind === 'two') for (const [e, ww, h] of kind === 'win' ? [[0, Math.min(1.05, w - 0.6), 1.3]] : [[-w * 0.24, 0.72, 1.35], [w * 0.24, 0.72, 1.35]]) { const q = (half, y0, y1, d) => put(front(side, x, z, e - half, e + half, 0, d), y0, y1); q(ww / 2 + 0.15, y + 0.66, y + 0.75, 0.2); q(ww / 2 + 0.27, y + 0.75 + h + 0.22, y + 0.75 + h + 0.28, 0.42); }
    else if (kind === 'jhar') at(Math.min(2.7, w - 0.3) / 2 + 0.05, 0.78, y + 0.29, y + 2.76);
    else if (kind === 'balc') { const h = Math.min(2.8, w - 0.2) / 2, r = (a, b, c, d) => put(front(side, x, z, a, b, c, d), y + 0.15, y + 1.07, RAIL); at(h, 0.85, y + 0.01, y + 0.15); r(-h, h, 0.78, 0.85); r(-h, -h + 0.05, 0, 0.85); r(h - 0.05, h, 0, 0.85); at(h + 0.05, 0.6, y + 2.41, y + 2.49); }
    else if (kind === 'cool') at(0.475, 0.64, y + 1.04, y + 1.76);
    else if (kind === 'door') at(0.775, 0.4, 2.33, 2.41);
    else if (kind === 'shut') { at(Math.min(2.5, w - 0.45) / 2 + 0.12, 0.21, 2.25, 2.55); if (extra) { const b = Math.min(w - 0.15, 3); at(b / 2, 0.15, 2.62, 2.62 + boardHigh(b)); } }
  }
  for (const [side, a, b, plane, , top] of SHOPS) { const c = (a + b) / 2, w = b - a + 0.25, x = across(side) ? plane : c, z = across(side) ? c : plane; put(front(side, x, z, -w / 2, w / 2, 0, 0.15), 2.62, 2.62 + boardHigh(w)); if (top) slope(side, x, z, -(w - 0.05) / 2, (w - 0.05) / 2, 0.95, 2.58, 0.304, { thru: !top[2] }); }
  for (const [side, x, z, along, y, w, d, , , tin] of AWNINGS) slope(side, x, z, along - w / 2, along + w / 2, d, y, d * 0.32, { thru: !tin });
  for (const [side, x, z, along, y, w] of BOARDS) put(front(side, x, z, along - w / 2, along + w / 2, 0, 0.15), y, y + boardHigh(w));
  for (const [side, a, b, plane, y] of CROWNS) { const c = (a + b) / 2, h = Math.abs(b - a) / 2; put(front(side, across(side) ? plane : c, across(side) ? c : plane, -h, h, 0, 0.19), y - 0.15, y + 0.065); }
  // Cloth over a street gives in the middle: four slopes each.
  for (const [x0, x1, z0, z1, ya, yb, , sag = 0.35] of TARPS) { const at = (u) => ya + (yb - ya) * u - sag * Math.sin(u * Math.PI) * 0.92; for (let i = 0; i < 4; i++) { const u = i / 4, v = u + 0.25, h0 = at(u), h1 = at(v); solids.push({ kind: 'ramp', axis: 'x', x0: x0 + (x1 - x0) * u, x1: x0 + (x1 - x0) * v, z0, z1, y0: Math.min(h0, h1) - 0.05, y1: Math.max(h0, h1), h0, h1, thru: true }); } }
}
