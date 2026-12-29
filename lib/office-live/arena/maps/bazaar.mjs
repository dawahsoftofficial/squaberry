// The Desi bazaar: a narrow main street from north to south, a chowk in the middle, back gallis on both sides, a
// courtyard house (west), a truck yard (south west), a potters' yard (north east) and the lane where the rakshas wait
// (east). Flat roofs you can climb to. `masonry` lists the walls, which made-bazaar.js draws; what only hangs there is
// in that file too.
export const masonry = []; // { x0, x1, z0, z1, y0, y1, c, band: [height, colour], up: top colour, in: inside colour, brick, soft, far }
export const R = 3.3, HIGH = 6.6;
const T = 0.25, P = 0.18, SHOP = 2.55, DEEP = 1.35;

export function bazaar({ Q, box, ramp, put, pile, ladder, target, gun, more, start, solids, slab, floors, marks, rooms, folk, sizes }) {
  masonry.length = 0;
  sizes({ rehri: [1.95, 1.05, 0.95], 'rehri-aam': [1.95, 1.05, 0.95], 'rehri-sabzi': [1.95, 1.05, 0.95], 'rehri-challi': [1.95, 1.05, 0.95], raksha: [1.36, 2.62, 1.72], 'raksha-neela': [1.36, 2.62, 1.72], 'raksha-peela': [1.36, 2.62, 1.72], chingchi: [1.42, 3.2, 1.85], 'chingchi-hari': [1.42, 3.2, 1.85], truck: [2.4, 6.9, 3.1], bike: [0.55, 1.85, 1], 'bike-neeli': [0.55, 1.85, 1], cycle: null,
    masale: [2.3, 1.15, 0.72], boriyan: [1.5, 0.95, 1.15], bori: [0.62, 0.46, 0.7], karahi: [1.5, 0.95, 0.98], ras: [1.7, 0.95, 1.25], chulha: [2.3, 0.85, 1.02], tandoor: 0.62, degh: 0.42, bench: [1.6, 0.36, 0.46], mez: [1.3, 0.7, 0.74], charpai: [1, 1.95, 0.46], moorha: null, kursi: null, nalka: 0.2, matke: [1.7, 1.25, 1.05], matka: 0.3, bhatti: 1.15, tyres: 0.36, compressor: [1.05, 0.5, 0.8], naiki: [0.72, 0.8, 1.1], sheesha: null, thaan: [2.6, 0.55, 2.1], dupatte: null, counter: [2, 0.55, 0.96], anaj: [2.2, 0.6, 2.1], phal: [2.3, 1.2, 0.7], tokri: null, crate: [0.62, 0.42, 0.3], bottles: null, cooler: [0.62, 0.5, 1.2], cylinder: 0.17, tank: 0.6, dish: null, kabootar: [1.5, 0.9, 1.5], murghi: [0.8, 0.6, 0.55], khamba: 0.17, machine: null, eent: [1.1, 0.7, 0.62], pipe: null, sofa: null, jharoo: null, balti: null, fan: null, kapre: null, gate: null, shed: null, drum: 0.29, 'mohalla-wn': null, 'mohalla-en': null, 'mohalla-ws': null, 'mohalla-es': null });

  /* ---------- Tools for walls ---------- */
  const wall = (x0, x1, z0, z1, y0, y1, o = {}) => { masonry.push({ x0, x1, z0, z1, y0, y1, ...o }); if (!o.soft) box(x0, x1, z0, z1, y0, y1); };
  /** A shop or room you can walk into: `gaps` are openings in each side, [from, to, how high]. */
  const shell = (x0, x1, z0, z1, h, gaps, o, room = {}) => {
    const side = (name, a0, a1, put4) => { let at = a0; for (const [g0, g1, top] of (gaps[name] ?? [])) { if (g0 > at + 0.01) put4(at, g0, 0, h - 0.2); if (top < h - 0.25) put4(g0, g1, top, h - 0.2); at = g1; } if (at < a1 - 0.01) put4(at, a1, 0, h - 0.2); };
    side('n', x0, x1, (a, b, y0, y1) => wall(a, b, z0, z0 + T, y0, y1, o)); side('s', x0, x1, (a, b, y0, y1) => wall(a, b, z1 - T, z1, y0, y1, o)); side('w', z0 + T, z1 - T, (a, b, y0, y1) => wall(x0, x0 + T, a, b, y0, y1, o)); side('e', z0 + T, z1 - T, (a, b, y0, y1) => wall(x1 - T, x1, a, b, y0, y1, o));
    wall(x0, x1, z0, z1, h - 0.2, h, { ...o, band: null, brick: false }); wall(x0 + 0.02, x1 - 0.02, z0 + 0.02, z1 - 0.02, 0, P, { c: '#a89c88', up: o.floor ?? '#b3a489', in: o.floor ?? '#b3a489' });
    const doors = []; for (const k in gaps) for (const [a, b] of gaps[k]) { const m = (a + b) / 2, w = Math.min(1.5, (b - a) * 0.42 + 0.25); doors.push(k === 'n' ? [m, z0, w] : k === 's' ? [m, z1, w] : k === 'w' ? [x0, m, w] : [x1, m, w]); } rooms.push({ x0: x0 + 0.1, x1: x1 - 0.1, z0: z0 + 0.1, z1: z1 - 0.1, y0: 0, y1: h - 0.15, low: 0.24, reach: 2.9, doors, ...room });
  };
  /** A closed building. `shops` are cut into one side at street level: [from, to], with a counter across each. */
  const house = (x0, x1, z0, z1, h, o, side, shops = [], cap = 0.75) => {
    const n = side === 'e' ? 1 : side === 'w' ? -1 : 0, m = side === 's' ? 1 : side === 'n' ? -1 : 0, D = DEEP, top = SHOP;
    if (!shops.length) wall(x0, x1, z0, z1, 0, h, o); else {
      const f = n ? (n > 0 ? x1 : x0) : m > 0 ? z1 : z0, i = f - (n || m) * D, lo = Math.min(f, i), hi = Math.max(f, i), cut = (a, b, y0, y1) => (n ? wall(lo, hi, a, b, y0, y1, o) : wall(a, b, lo, hi, y0, y1, o)), a0 = n ? z0 : x0, a1 = n ? z1 : x1;
      if (n) wall(n > 0 ? x0 : i, n > 0 ? i : x1, z0, z1, 0, h, o); else wall(x0, x1, m > 0 ? z0 : i, m > 0 ? i : z1, 0, h, o);
      cut(a0, a1, top, h); let at = a0; for (const [a, b] of [...shops, [a1, a1]]) { if (a > at + 0.01) cut(at, a, 0, top); at = b; }
      for (const [a, b] of shops) { const c = f - (n || m) * 0.32, d = [c - 0.28, c + 0.28]; if (n) wall(d[0], d[1], a, b, 0, 0.92, { c: '#8a6b48', up: '#6e4a2c', counter: true }); else wall(a, b, d[0], d[1], 0, 0.92, { c: '#8a6b48', up: '#6e4a2c', counter: true }); rooms.push({ ...(n ? { x0: lo, x1: hi, z0: a, z1: b } : { x0: a, x1: b, z0: lo, z1: hi }), y0: 0, y1: top, low: 0.4, reach: 1.5, doors: [n ? [f, (a + b) / 2, 1] : [(a + b) / 2, f, 1]] }); }
    }
    if (cap) { for (const [a, b, c, d] of [[x0, x1, z0, z0 + 0.16], [x0, x1, z1 - 0.16, z1], [x0, x0 + 0.16, z0, z1], [x1 - 0.16, x1, z0, z1]]) masonry.push({ x0: a, x1: b, z0: c, z1: d, y0: h, y1: h + cap, ...o, band: null, soft: true }); box(x0, x1, z0, z1, h, h + cap); }
  };
  /** Low wall round a roof, from one point to another. */
  const parapet = (x0, x1, z0, z1, y, o, h = 0.72) => wall(x0, x1, z0, z1, y, y + h, { ...o, band: null });
  /** Raised step in front of shops. */
  const thara = (x0, x1, z0, z1) => wall(x0, x1, z0, z1, 0, P, { c: '#a3937b', up: '#b5a68c' });
  const phatta = (x0, x1, z0, z1, y = R) => { slab('walnut', x0, x1, z0, z1, y - 0.1, y, { tint: '#d8c3a5' }); };

  /* ---------- Ground ---------- */
  floors.push({ mat: 'bz-road', x0: -3, x1: 3, z0: -23, z1: 23, y: 0 }, { mat: 'bz-dirt', x0: -23, x1: -3, z0: -23, z1: 23, y: 0 }, { mat: 'bz-dirt', x0: 3, x1: 23, z0: -23, z1: 23, y: 0 });
  // What closes the place in: houses all round, which only stop shots.
  box(-31, 31, -31, -22.25, 0, 9); box(-31, 31, 22.25, 31, 0, 9); box(-31, -22.25, -22.25, 22.25, 0, 9); box(22.25, 31, -22.25, 22.25, 0, 9);

  // Walls, shopfronts, signs and everything hung up, a quarter of the bazaar in each (made-bazaar.js).
  put('mohalla-wn', -0.5, -8); put('mohalla-en', 0.5, -8); put('mohalla-ws', -0.5, 10); put('mohalla-es', 0.5, 10);

  /* ---------- North west ---------- */
  const PINK = { c: '#dba58d', band: [1.15, '#8e4f43'], up: '#b9a58a' }, TEAL = { c: '#8fbcb0', band: [1.1, '#4d7f78'], in: '#cfd9c4' }, CREAM = { c: '#e3d0a2', band: [1.1, '#a7643c'], in: '#d9d3b4' }, MINT = { c: '#a9c79a', band: [1.15, '#5f8059'], in: '#cbd8c2' }, SKY = { c: '#9dbcd2', band: [1.15, '#54789a'], in: '#c6d6de' }, LIME = { c: '#e6dfcd', band: [0.9, '#b59f80'], in: '#dcd8c8' }, YELLOW = { c: '#dfb765', band: [1.1, '#a4582f'] }, MUD = { c: '#c3a27a', up: '#b3946c', in: '#c9b08d' }, BRICK = { c: '#ffffff', brick: true, in: '#cbb79a' };
  house(-9.4, -3, -22.25, -14, 9.8, PINK, 'e', [[-21.4, -18.7], [-17.7, -14.9]]);
  house(-22.25, -9.4, -22.25, -14, 7.2, BRICK);
  shell(-9.4, -3, -11.8, -6, R, { e: [[-11.2, -8.8, SHOP], [-8.5, -6.6, SHOP]], w: [[-10.4, -9.1, 2.25]] }, TEAL);
  house(-9.4, -3, -6, -1.6, HIGH, { ...CREAM, up: '#c2b295' }, 'e', [[-5.3, -2.5]], 0);
  // The courtyard house: walls, a room with stairs up to its roof.
  const YARD = { c: '#c9a57a', band: [0.5, '#8f7354'], up: '#a88f6d' };
  wall(-17.8, -15, -11.8, -11.55, 0, 2.55, YARD); wall(-13.6, -11.6, -11.8, -11.55, 0, 2.55, YARD); wall(-15, -13.6, -11.8, -11.55, 2.2, 2.55, YARD); wall(-11.85, -11.6, -11.55, -8, 0, 2.55, YARD); wall(-11.85, -11.6, -6.6, -1.6, 0, 2.55, YARD); wall(-11.85, -11.6, -8, -6.6, 2.2, 2.55, YARD); wall(-16.4, -11.85, -1.85, -1.6, 0, 2.55, YARD); wall(-22.2, -18.8, -1.85, -1.6, 0, 2.55, YARD);
  wall(-18.95, -18.6, -1.95, -1.5, 0, 2.9, YARD); wall(-16.6, -16.25, -1.95, -1.5, 0, 2.9, YARD);
  shell(-22.2, -17.8, -11.8, -6, 3.1, { e: [[-11, -8.9, 2.4], [-8.5, -6.6, 2.4]], s: [[-20, -18.6, 2.2]] }, { ...LIME, floor: '#9d6a52' });
  ramp(-22.1, -20.85, -6, -1.9, 'z', 3.1, 0, { mat: 'bz-step' });

  /* ---------- North east ---------- */
  house(3, 9.4, -22.25, -15.6, HIGH, MINT, 'w', [[-21.5, -19.1], [-18.4, -16.3]]);
  shell(3, 9.4, -13.4, -7.4, R, { w: [[-12.7, -10.6, SHOP], [-10.3, -8, SHOP]], e: [[-12.4, -11.1, 2.25]] }, { c: '#d9b1b5', band: [1.1, '#9a5a6e'], in: '#e2d2c2' });
  shell(3, 9.4, -7.4, -1.6, R, { w: [[-6.6, -4.4, SHOP], [-4.1, -1.95, SHOP]], s: [[3.35, 5.4, SHOP], [5.7, 7.7, SHOP]], e: [[-6.6, -5.2, 2.25]] }, { ...LIME, band: [1.2, '#3f7f86'], in: '#bcd4c6' });
  house(11.6, 17, -13.4, -7, HIGH, BRICK); house(11.6, 17, -7, -1.6, R, SKY, 's', [[12.3, 14.4], [14.7, 16.5]], 0);
  // The potters' yard.
  wall(16.75, 17, -22.2, -19.4, 0, 1.15, MUD); wall(16.75, 17, -17.6, -15.6, 0, 1.15, MUD); wall(11.6, 14, -15.85, -15.6, 0, 1.15, MUD);

  /* ---------- South west ---------- */
  shell(-9.4, -3, 2.8, 8.4, R, { e: [[3.5, 5.3, SHOP], [5.7, 7.8, 2.3]], n: [[-8.6, -7.2, 2.25]], w: [[6, 7.3, 2.25]] }, { ...SKY, floor: '#c8c2b0' });
  house(-9.4, -3, 8.4, 14.6, HIGH, YELLOW, 'e', [[9, 11.3], [11.8, 14]]);
  house(-22.25, -3, 16.8, 22.25, 9.4, { c: '#d5c3a4', band: [1.1, '#7c8d73'] });
  // The truck yard and the scrap dealer's shed.
  wall(-22.2, -19, 2.8, 3.05, 0, 1.15, YARD); wall(-13.2, -11.6, 2.8, 3.05, 0, 1.15, YARD); wall(-13.5, -13.15, 2.7, 3.15, 0, 2.5, YARD); wall(-19.05, -18.7, 2.7, 3.15, 0, 2.5, YARD);
  shell(-22.2, -17.2, 11.6, 16.8, 3, { e: [[12.4, 15.6, 2.5]], n: [[-21.4, -19.6, 2.4]] }, { ...BRICK, floor: '#8b7b64' });

  /* ---------- South east ---------- */
  house(3, 9.4, 2.8, 9, HIGH, { c: '#e2b48a', band: [1.15, '#9b4436'] }, 'w', [[3.6, 5.8], [6.2, 8.4]]);
  shell(3, 9.4, 9, 14.8, R, { w: [[9.4, 11.7, SHOP], [12, 14.4, SHOP]], s: [[3.4, 5.9, SHOP], [6.4, 9, SHOP]], e: [[10.6, 12.6, SHOP]] }, { ...LIME, band: [1, '#5f8f5a'], floor: '#95866c' }, { low: 0.34 });
  house(11.6, 17, 2.8, 8.8, HIGH, { c: '#cdb7c9', band: [1.1, '#77597d'] });
  shell(11.6, 17, 8.8, 14.8, R, { e: [[9.6, 12.4, SHOP], [12.8, 14.2, 2.3]], w: [[10, 11.4, 2.25]] }, { c: '#cfc4ae', band: [1.2, '#4f6076'], in: '#b9c0b2', floor: '#837c6e' }, { low: 0.42 });
  house(3, 17, 17, 22.25, 9.6, { c: '#c9d2bf', band: [1.1, '#8a5a45'] });

  /* ---------- Roofs: low walls towards the street, ladders, planks across the gallis ---------- */
  parapet(-3.18, -3, -11.8, -6, R, TEAL); parapet(-9.4, -7.6, -11.8, -11.62, R, TEAL); parapet(-6.6, -3.2, -11.8, -11.62, R, TEAL);
  parapet(-3.18, -3, -6, -1.6, HIGH, CREAM, 0.85); parapet(-9.4, -3.2, -1.78, -1.6, HIGH, CREAM, 0.85); parapet(-9.4, -9.22, -6, -4.3, HIGH, CREAM, 0.85); parapet(-9.4, -9.22, -3.2, -1.8, HIGH, CREAM, 0.85);
  parapet(3, 3.18, -13.4, -7.4, R, { c: '#d9b1b5' }); parapet(3, 3.18, -7.4, -1.6, R, LIME, 0.5); parapet(3.2, 9.4, -1.78, -1.6, R, LIME, 0.5); parapet(6.2, 9.2, -13.4, -13.22, R, { c: '#d9b1b5' });
  parapet(11.6, 16.8, -1.78, -1.6, R, SKY); parapet(16.82, 17, -7, -5.2, R, SKY); parapet(16.82, 17, -4, -1.6, R, SKY);
  parapet(-3.18, -3, 2.8, 8.4, R, SKY); parapet(-9.4, -3.2, 2.8, 2.98, R, SKY); parapet(3, 3.18, 9, 14.8, R, LIME); parapet(4.4, 9.4, 14.62, 14.8, R, LIME); parapet(16.82, 17, 8.8, 14.8, R, { c: '#cfc4ae' }); parapet(11.6, 15, 14.62, 14.8, R, { c: '#cfc4ae' });
  parapet(-17.98, -17.8, -11.8, -7.6, 3.1, LIME, 0.5);
  ladder('n', -7.1, -11.8, 0, R); ladder('n', -5.2, -6, R, HIGH); ladder('w', -9.4, -3.75, 0, HIGH); ladder('n', 4.6, -13.4, 0, R); ladder('e', 17, -4.6, 0, R); ladder('w', -9.4, 4.4, 0, R); ladder('s', 3.8, 14.8, 0, R); ladder('s', 16, 14.8, 0, R); ladder('e', -17.2, 16.2, 0, 3);
  phatta(9.3, 11.7, -4, -3.1); phatta(9.3, 11.7, 13, 13.9); phatta(-11.7, -9.3, -9, -8.1); wall(-13.4, -11.6, -9.4, -7.7, 3.12, R, { c: '#b9a88a' }); // a landing over the courtyard door
  wall(-13.4, -13.2, -9.4, -9.2, 0, 3.12, { c: '#8a6b48' }); wall(-13.4, -13.2, -7.9, -7.7, 0, 3.12, { c: '#8a6b48' });
  // Little rooms at the top of the stairs, so the roofs have cover too.
  house(-9.4, -7, -8.4, -6, R + 2.3, { c: '#a9c9be' }, '', [], 0); house(7, 9.4, -9.9, -7.5, R + 2.3, { c: '#d9b1b5' }, '', [], 0); house(-9.4, -7.4, 5.8, 8.4, R + 2.3, SKY, '', [], 0);

  /* ---------- Steps along the shops ---------- */
  thara(-3, -2.45, -21.6, -14.6); thara(-3, -2.5, -11.5, -2); thara(2.45, 3, -21.6, -16); thara(2.5, 3, -13.1, -7.8); thara(-3, -2.5, 3.2, 14.2); thara(2.5, 3, 3.2, 8.7);

  /* ---------- What stands about ---------- */
  // Main street, from the north gate down. The middle stays clear.
  put('raksha', 1.75, -19.4, 0.04); put('rehri-aam', -1.95, -13, Q); put('chingchi', -1.65, -8.7, 0.05); put('rehri', 1.95, -14.7, Q); put('boriyan', 2, -6.2, Q);
  put('rehri-sabzi', 1.95, -11.4, Q); put('ras', -1.95, -4, Q); put('rehri-challi', -1.95, 1.7, Q); put('karahi', 1.95, 7.2, -Q); put('chulha', 4.4, -2.7, Q, { y: P }); put('tandoor', 6.6, -0.85); put('khamba', 2.7, 2.3); put('khamba', -2.7, -12.6); put('khamba', -2.7, 15.2); put('bike-neeli', -2.05, 4.4, Math.PI + 0.3);
  put('phal', 1.85, 10.6, -Q); put('phal', 1.85, 13.3, -Q); put('rehri-aam', -1.95, 12.9, Q); put('raksha-neela', 1.7, 18, Math.PI); put('boriyan', -2.1, 18.6, Q); put('tokri', 1, 9.4, 0.2); put('tokri', 1.05, 12.1, 1);
  // The chai hotel: benches inside and out.
  put('bench', 6.6, -5.9, 0, { y: P }); put('mez', 6.6, -5.35, 0, { y: P }); put('charpai', 9.6, 0.1, Q + 0.05); put('kursi', 8.2, 1.3, Math.PI, { soft: true }); put('cooler', 8.8, -6.8, -Q, { y: P }); put('counter', 8.3, -2.2, 0, { y: P }); put('bottles', 8.3, -2.2, 0, { y: P + 0.96 }); put('cylinder', 3.5, -4.25, 0, { y: P });
  // The cloth shop, the grocer, the barber, the vegetable shed, the tyre shop.
  put('thaan', 5.9, -12.85, 0, { y: P }); put('thaan', 7.3, -7.95, Math.PI, { y: P }); put('counter', 5.6, -10.4, Q, { y: P }); put('dupatte', 3.5, -10.45, Q, { y: 0.85 }); put('dupatte', 8.7, -9.6, Q, { y: 1 });
  put('anaj', -6.4, -11.25, 0, { y: P }); put('anaj', -7, -6.6, Math.PI, { y: P }); put('counter', -5.6, -8.4, Q, { y: P }); put('bori', -8.7, -7.4, 0.3, { y: P }); put('bottles', -5.6, -8.5, Q, { y: P + 0.96 });
  put('naiki', -6.6, 4.2, Math.PI, { y: P }); put('naiki', -5, 4.2, Math.PI, { y: P }); put('sheesha', -5.8, 3.07, 0, { y: P + 0.9 }); put('bench', -4.6, 7.9, 0, { y: P }); put('counter', -8.75, 5.1, Q, { y: P }); put('bottles', -8.75, 5, Q, { y: P + 0.96 });
  put('phal', 7.9, 13.6, 0, { y: P }); put('crate', 8.6, 9.75, 0.05, { y: P }); put('bori', 6.1, 9.7, 0.2, { y: P }); put('tokri', 5.2, 12.2, 0, { y: P });
  put('tyres', 12.3, 14.2, 0, { y: P }); put('tyres', 13.05, 14.2, 1, { y: P }); put('compressor', 15.8, 9.35, 0, { y: P }); put('counter', 13.2, 9.35, 0, { y: P }); put('balti', 15.4, 12.6, 0, { y: P }); put('tyres', 17.5, 14.4, 0.4); put('bike', 14.6, 13.95, Q + 0.05, { y: P });
  // Cross street and back gallis.
  put('chingchi-hari', -14, 1.9, Q); put('rehri', -7.3, -0.8, 0); put('masale', -4.75, -0.85, 0); put('raksha-peela', 14.2, 1.9, -Q); put('kursi', 11.4, -1.1, 0.6, { soft: true }); put('murghi', 11.2, -12.6, Q); put('eent', 9.9, 4.4, Q); put('crate', 9.8, -14.9, 0); put('bori', -4.4, 16.4, 0.2); put('crate', 8.8, 16.6, 0);
  // The courtyard house.
  put('charpai', -14.4, -10, 0.1); put('charpai', -13.1, -4.4, Q); put('charpai', -20.6, -9.5, 0, { y: P }); put('nalka', -12.4, -2.5); put('tandoor', -19.3, -2.6, 0); put('tree', -15.6, -5.2, 1.4, { s: 0.92 }); put('moorha', -14.2, -5.8, 0, { soft: true }); put('moorha', -13, -9.4, 0, { soft: true }); put('murghi', -14.9, -2.4, 0); put('matka', -12.3, -11); put('kapre', -16.2, -8.2, 0.1, { y: 0.6 }); put('sofa', -21.6, -7.4, Q, { y: P });
  // The truck yard.
  put('truck', -15.6, 9.3, 0.02); put('boriyan', -10.2, 13.2, Q); put('boriyan', -20.9, 8.2, Q); put('charpai', -19.6, 5, 0.1); put('tyres', -18, 7, 0); put('tyres', -13.4, 14.2, 1); put('crate', -12.3, 6.2, 0.1); put('eent', -14.2, 16.3, 0); put('compressor', -21.6, 14.2, Q, { y: P }); put('tyres', -21.6, 16.1, 0, { y: P }); put('drum', -20.4, 16.2, 0, { y: P }); put('cycle', -9.62, 10.6, Q, { soft: true });
  // The potters' yard.
  put('bhatti', 10.9, -20.8, 0); put('matke', 13.5, -21.5, 0); put('matke', 15.7, -21.4, 0); put('matke', 10.6, -16.3, 0); put('matke', 16, -16.6, Q); put('charpai', 14.3, -18.5, 1.5); for (const [x, z] of [[13, -16.3], [15.6, -19.9]]) put('matka', x, z, x);
  // The raksha lane: parked along the shops, so the practice lines stay clear.
  put('raksha', 17.95, -11.6, 0.02); put('raksha-neela', 17.95, -8.4, -0.02); put('chingchi', 18, 4.9, 0.02); put('raksha-peela', 18.4, 17.6, 0.05); put('chingchi-hari', 20.9, 12.4, Math.PI); put('rehri-challi', 21.1, 16.4, Q); put('tree', 21, 20.6, 0.4, { s: 0.9 }); put('bench', 21.4, 9.2, Q); put('khamba', 17.35, 7.4); put('khamba', 17.35, -14.6);
  // Up on the roofs.
  put('tank', -8.4, -10.8, 0, { y: R }); put('kabootar', -4, -9.6, Q, { y: R }); put('tank', -8.5, -5.2, 0, { y: HIGH }); put('charpai', -4.1, -3, 0, { y: HIGH }); put('kapre', 6.1, -11.9, 0, { y: R }); put('tank', 8.5, -12.5, 0, { y: R }); put('charpai', 4.3, -9.4, 0, { y: R }); put('eent', 8.6, -5.4, Q, { y: R }); put('dish', 8.6, -2.4, 0.3, { y: R }); put('tank', 15.8, -6, 0, { y: R }); put('charpai', 14.2, -3, Q, { y: R });
  put('tank', -6.2, 3.8, 0, { y: R }); put('charpai', -4.1, 4.8, 0, { y: R }); put('kapre', -5.2, 7.1, 0, { y: R }); put('tank', 8.4, 10, 0, { y: R }); put('kabootar', 7.4, 13.9, 0, { y: R }); put('tank', 16, 9.7, 0, { y: R }); put('tank', -21.4, -11, 0, { y: 3.1 }); put('charpai', -19, -8.6, 0, { y: 3.1 });
  // Red barrels.
  for (const [x, z] of [[-2.1, -16.6], [2.15, -8.9], [9.8, -7.8], [-11.2, -1.1], [-16.9, 13.7], [-11.2, 9.2], [9.8, 9.8], [17.5, 10.2], [12.2, -14.1], [2.15, 15.4]]) put('barrel', x, z, x + z);

  /* ---------- The score screen: a hoarding on the chai hotel's roof ---------- */
  slab('plate', 3.55, 8.85, -7.44, -7.2, 5.15, 8.4); for (const x of [3.7, 6.2, 8.7]) slab('plate', x - 0.06, x + 0.06, -7.42, -7.3, R, 5.15);

  /* ---------- Practice: boards at the north end of the raksha lane, with lime lines at 10, 20 and 30 metres ---------- */
  target('s', 19.55, -22.1, 1.45, 10); target('s', 20.6, -22.1, 2, 20); target('s', 21.5, -22.1, 1.4, 30); for (const d of [10, 20, 30]) marks.push({ x: 20.4, z: -22.1 + d, w: 3, d: 0.12, y: 0.004 });

  /* ---------- Where people start and what they find ---------- */
  start([[0, -21], [-20.4, -12.9], [-10.5, -3.6], [-18, -4.2], [-20.8, 0.6], [-11.8, 15.4], [-20.8, 6.2], [-0.2, 20.6], [19.4, 20.4], [20.6, 0.6], [19.8, -16.4], [12.6, -19.6], [10.6, 7.2], [15, 15.9]]);
  gun('rocket', -19.4, 14.2, P); gun('sniper', -7, -3.4, HIGH); gun('flame', 7.6, -4, P); gun('shotgun', -5.8, 6.4, P); gun('shotgun', 14.2, 11.4, P); gun('smg', -0.2, -15.6); gun('smg', 10.5, -9.8); gun('smg', -10.5, 5.4);
  more('health', [[-6.8, -9.2, P], [12.4, -18.2], [20.4, 7.6], [-7.4, 15.7], [6.4, 11.6, P], [6.2, -9.4, R]]); more('ammo', [[0.2, -10.6], [-10.5, -10.6], [-15.4, 0.2], [10.8, 12.2], [20.6, -5.6], [-13, 4.4], [0, 5.6], [14.2, -4.6, R]]);
  more('boots', [[0.4, 0.4], [10.5, 13.45, R]]); // in the open middle of the chowk, and on the plank over the east galli

  /* ---------- Who lives there ---------- */
  folk.push(
    { x: 5.15, z: -2.7, y: P, turn: -Q, look: 'chai', act: 'pour' }, { x: 2.72, z: 7.2, y: P, turn: -Q, look: 'halwai', act: 'stir' }, { x: -2.85, z: 1.7, y: 0, turn: Q, look: 'challi', act: 'fan' }, { x: 2.72, z: 10.8, y: 0, turn: -Q, look: 'phal', act: 'sort' },
    { x: 6.4, z: -10.3, y: P, turn: -Q, look: 'bazaz', act: 'talk' }, { x: 14.7, z: 12.7, y: P, turn: Q, look: 'ustad', act: 'mend' }, { x: -4.05, z: -16.3, y: 0, turn: Q, look: 'darzi', act: 'sew' }, { x: 9.5, z: 0.35, y: 0, turn: 0.1, look: 'baba', act: 'sit' },
    { x: -5.0, z: 5.1, y: P, turn: Math.PI, look: 'hajjam', act: 'comb' }, { x: -13.9, z: -3.4, y: 0, turn: 0.8, look: 'safai', act: 'sweep' }, { x: -3.9, z: 12.9, y: 0, turn: Q, look: 'dukan', act: 'talk' });
  return { stage: { x: 0.1, y: 0, z: 9.6 }, board: { x: 6.2, y: 6.78, z: -7.18, w: 5 }, air: { sun: '#ffe2b4', power: 3.9, fog: ['#dcc7a4', 26, 165], fill: 0.88, sky: 1.05, exposure: 1.1 } };
}
