// A family house in its own walled plot: a front lawn, a driveway with a garage, two floors you can walk through, a
// terrace and a flat roof, and a back garden. The front door faces south (+z). Things named h… and ibox… are drawn in
// made-house.js; "ibox" ones throw the shadow of a plain box.
export function house({ Q, box, slab, ramp, put, ladder, target, gun, more, start, solids, floors, marks, rooms }) {
  const FL = 0.3, F1 = 3.6, RF = 6.9, C0 = 3.3, C1 = 6.6, GR = 3.25; // ground floor, first floor, roof, their ceilings, garage roof
  const OUT = '#ece5d8', BAND = '#5a5650', TRIM = '#f4f0e6', WOOD = '#7d5231', DARK = '#554d46';

  /* ---------- Tools ---------- */
  const soft = (mat, x0, x1, z0, z1, y0, y1, tint, o) => slab(mat, x0, x1, z0, z1, y0, y1, { tint, inside: true, soft: true, ...o });
  const HOME = (x, z, y) => x > -9.05 && x < 11.05 && z > -12.05 && z < 3.05 && y > 0.2 && y < 6.8 && !(x < -2.05 && z > -2.05 && y > 3.5);
  /** A drawn thing. Indoors, where hardly any sun comes, it throws the shadow of a plain box ("box" in its name does that). */
  const show = (m, x, z, turn = 0, y = 0, tint, s) => put(HOME(x, z, y) && !/box/.test(m) ? `${m}:box` : m, x, z, turn, { y, soft: true, tint, ...(s ? { s } : null) });
  /** A thing with its own shape: boxes [x0, x1, z0, z1, h0, h1] around its middle; `q` quarter turns (0 faces south, 1 east). */
  const set = (m, x, z, q, y, boxes, tint) => { show(m, x, z, q * Q, y, tint); const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q]; for (const [a, b, d, e, h0, h1, o] of boxes) { const xs = [a * c + d * s, b * c + e * s], zs = [-a * s + d * c, -b * s + e * c]; box(x + Math.min(...xs), x + Math.max(...xs), z + Math.min(...zs), z + Math.max(...zs), y + h0, y + h1, o); } };
  const solidRound = (x, z, r, y0, y1) => Object.assign(box(x - r, x + r, z - r, z + r, y0, y1), { kind: 'round', x, z, r });
  /** A round thing: a post, a tree's trunk, a beanbag. Pots and stools are light enough to brush past, as are the chairs. */
  const post = (m, x, z, r, h, turn = 0, { y = 0, tint, s = 1 } = {}) => { show(m, x, z, turn, y, tint, s); if (!/^h(plant|palmpot|pot|matka)|stool/.test(m)) solidRound(x, z, r * s, y, y + h * s); };
  const plain = (m, x, z, q, y, w, d, h, tint) => set(m, x, z, q, y, [[-w / 2, w / 2, -d / 2, d / 2, 0, h]], tint);
  /** The colour for a piece of wall over a door: rooms draw those pieces a fifth darker, so this is that much lighter. */
  const over = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 1.25; }); return { isColor: true, r, g, b }; };
  /** Trim round an opening, on both faces of the wall. */
  const frame = (axis, c, t, at, w, y0, y1, o) => {
    const col = o.trim ?? TRIM, put3 = (u0, u1, v0, v1, a, b, k = col, mat = 'hsatin') => (axis === 'x' ? soft(mat, u0, u1, v0, v1, a, b, k) : soft(mat, v0, v1, u0, u1, a, b, k)), a = at - w / 2, b = at + w / 2, d = t / 2 + 0.03, sill = o.sill > 0;
    put3(a, a + 0.045, c - d, c + d, y0, y1); put3(b - 0.045, b, c - d, c + d, y0, y1); put3(a, b, c - d, c + d, y1 - 0.045, y1);
    for (const s of [-1, 1]) { const f = c + s * (t / 2 + 0.012), v = [Math.min(f, f + s * 0.022), Math.max(f, f + s * 0.022)]; put3(a - 0.085, a, ...v, y0, y1 + 0.085); put3(b, b + 0.085, ...v, y0, y1 + 0.085); put3(a - 0.085, b + 0.085, ...v, y1, y1 + 0.085); if (sill) put3(a - 0.085, b + 0.085, ...v, y0 - 0.085, y0); }
    if (sill) put3(a - 0.05, b + 0.05, c - t / 2 - 0.09, c + t / 2 + 0.09, y0 - 0.012, y0 + 0.028, '#e9e4da', 'hmarble');
    if (o.glass) { const n = o.glass, W2 = w / 2; for (const s of [-1, 1]) { const m = `hsash:${(W2 - 0.04).toFixed(2)}:${(y1 - y0).toFixed(2)}`, u = s < 0 ? a - W2 / 2 - 0.03 : b + W2 / 2 + 0.03, v = c + n * (t / 2 + 0.05); if (o.slide && s > 0) continue; axis === 'x' ? show(m, o.slide ? a + W2 / 2 : u, o.slide ? c + n * 0.09 : v, 0, y0) : show(m, o.slide ? c + n * 0.09 : v, o.slide ? a + W2 / 2 : u, Q, y0); } }
    if (o.drape) { const n = -o.glass, v = c + n * (t / 2 + 0.11), e = w / 2 + 0.16, low = sill && !o.long ? y1 - y0 + 0.4 : y1 - o.floor + 0.05; for (const s of [-1, 1]) axis === 'x' ? show(`hcurtain:${low.toFixed(2)}`, at + s * e, v, 0, y1 + 0.14 - low, o.drape) : show(`hcurtain:${low.toFixed(2)}`, v, at + s * e, Q, y1 + 0.14 - low, o.drape); axis === 'x' ? soft('hmetal', a - 0.5, b + 0.5, v - 0.014, v + 0.014, y1 + 0.14, y1 + 0.168, '#a58a55') : soft('hmetal', v - 0.014, v + 0.014, a - 0.5, b + 0.5, y1 + 0.14, y1 + 0.168, '#a58a55'); }
  };
  /** A wall along x or z at `c`, from a to b and from floor L to `top`. Holes: { at, w, sill, h } measured from the floor. `ext` is the colour outside; `neg` and `pos` line the two sides. */
  const run = (axis, c, a, b, L, top, holes, { ext, neg, pos, t = ext ? 0.3 : 0.2, mat = 'hwall', skirt = '#f1ece1' } = {}) => {
    const lines = [[-1, neg], [1, pos]].filter(([, k]) => k), core = ext ?? neg ?? pos, at = (u0, u1, v0, v1) => (axis === 'x' ? [u0, u1, v0, v1] : [v0, v1, u0, u1]);
    const wall = (u0, u1, y0, y1) => { if (u1 - u0 > 0.02 && y1 - y0 > 0.02) box(...at(u0, u1, c - t / 2, c + t / 2), y0, y1); };
    const S = (u0, u1, y0, y1) => {
      if (u1 - u0 < 0.02 || y1 - y0 < 0.02) return; const up = y0 > L + 0.01, inn = (k) => (up ? { tint: over(k), under: 'hwall', inside: false } : { tint: k });
      if (ext) slab(mat, ...at(u0, u1, c - t / 2, c + t / 2), y0, y1, { tint: ext, under: 'hwall', soft: true }); else soft(mat, ...at(u0, u1, c - t / 2, c + t / 2), y0, y1, core, inn(core));
      for (const [s, k] of lines) { const f = c + s * t / 2; if (ext || k !== core) soft('hwall', ...at(u0, u1, Math.min(f, f + s * 0.012), Math.max(f, f + s * 0.012)), y0, y1, k, inn(k)); if (y0 < L + 0.01 && skirt) soft('hsatin', ...at(u0, u1, Math.min(f, f + s * 0.03), Math.max(f, f + s * 0.03)), L, L + 0.11, skirt); if (y1 > top - 0.01 && top > L + 2.5) soft('hsatin', ...at(u0, u1, Math.min(f, f + s * 0.06), Math.max(f, f + s * 0.06)), top - 0.06, top, '#f7f3ea'); }
    };
    const same = holes.length > 0 && holes.every((h) => h.h === holes[0].h), up = same ? L + holes[0].h : top; if (same) wall(a, b, up, top); let u = a; for (const h of [...holes].sort((p, q) => p.at - q.at)) { const l = h.at - h.w / 2, r = h.at + h.w / 2, y0 = L + (h.sill ?? 0), y1 = L + h.h; S(u, l, L, top); wall(u, l, L, up); S(l, r, L, y0); wall(l, r, L, y0); S(l, r, y1, top); if (!same) wall(l, r, y1, top); if (!h.bare) frame(axis, c, t, h.at, h.w, y0, y1, { ...h, sill: h.sill ?? 0, floor: L }); u = r; } S(u, b, L, top); wall(u, b, L, up);
  };
  /** Metal railing you can see and shoot through. */
  const rail = (axis, c, a, b, y, h = 1) => { const n = Math.max(1, Math.round((b - a) / 1.2)), w = (b - a) / n; for (let i = 0; i < n; i++) axis === 'x' ? show(`hrail:${w.toFixed(3)}`, a + w * (i + 0.5), c, 0, y) : show(`hrail:${w.toFixed(3)}`, c, a + w * (i + 0.5), Q, y); axis === 'x' ? box(a, b, c - 0.03, c + 0.03, y, y + h, { thru: true }) : box(c - 0.03, c + 0.03, a, b, y, y + h, { thru: true }); };
  /** The low wall round a roof, with its coping. */
  const parapet = (axis, c, a, b, y, tint = OUT, h = 0.85) => { const s = (m, k, y0, y1, col) => (axis === 'x' ? slab(m, a - (k ? 0.03 : 0), b + (k ? 0.03 : 0), c - 0.075 - k, c + 0.075 + k, y0, y1, { tint: col, soft: k > 0 }) : slab(m, c - 0.075 - k, c + 0.075 + k, a - (k ? 0.03 : 0), b + (k ? 0.03 : 0), y0, y1, { tint: col, soft: k > 0 })); s('hwall', 0, y, y + h, tint); s('hwall', 0.045, y + h, y + h + 0.06, BAND); };
  const floor = (mat, x0, x1, z0, z1, y, o) => floors.push({ mat, x0, x1, z0, z1, y, ...o });
  const door = (at, w, h, o) => ({ at, w, h, trim: WOOD, ...o }), win = (at, w, sill, h, glass, drape, o) => ({ at, w, sill, h, glass, drape, trim: DARK, ...o });

  /* ---------- The ground ---------- */
  floor('hgrass', -22.4, 22.4, -22.4, 22.4, 0);
  floor('hpaver', -15.6, -9.6, 2.1, 22.1, 0.014, { tint: '#d9cdb9' }); floor('hpaver', -9.6, -2.3, 3.6, 6, 0.013, { tint: '#d9cdb9' }); floor('hpaver', 11.15, 13, -12, 6, 0.013, { tint: '#d3cabb' }); floor('hpaver', 7.6, 13, 3.15, 6, 0.012, { tint: '#d3cabb' });
  floor('hpaver', -21.9, -9.15, -13.9, -5.2, 0.013, { tint: '#c9c1b4' }); floor('hpaver', -18, -16.1, -5.2, 22, 0.012, { tint: '#d3cabb' }); floor('hpaver', 14.2, 22, -16, -13.6, 0.012, { tint: '#d3cabb' });
  for (const [x, z, t] of [[2.1, 7.3, 0.1], [2.3, 8.25, 0.4], [2.7, 9.2, -0.1], [3.2, 10.1, 0.3], [3.8, 10.95, 0.8], [5.9, 14.9, 0.2], [5.6, 15.9, 0.5], [5.2, 16.9, 0], [5, 17.9, 0.4], [4.9, 18.9, 0.1], [4.9, 19.9, 0.7], [4.9, 20.9, 0.2], [9.9, 13.2, 0.1], [10.8, 13.6, 0.6], [11.7, 13.9, 0.3], [13.7, 1.2, 0.2], [2, -15.6, 0.1], [2, -16.6, 0.6], [5.8, -15.6, 0.3], [6.4, -16.5, 0], [12.6, -16.4, 0.5], [13.6, -16.8, 0.1]]) show('hstep', x, z, t, 0);
  // Outside the wall: a lane, the road in front and the neighbours' plots.
  for (const [m, x0, x1, z0, z1, y, k] of [['hgrass', -90, 90, -90, 24, -0.02, '#a9a796'], ['hgrass', -90, 90, 32, 90, -0.02, '#a9a796'], ['road', -90, 90, 24.6, 31.4, 0, '#ffffff'], ['paving', -90, 90, 22.4, 24.6, 0.1, '#cfc6b6'], ['paving', -90, 90, 31.4, 33, 0.1, '#cfc6b6']]) slab(m, x0, x1, z0, z1, -0.3, y, { tint: k, soft: true });

  /* ---------- The boundary wall ---------- */
  const W0 = 22.02, W1 = 22.3, yard = (x0, x1, z0, z1) => { slab('hwall', x0, x1, z0, z1, 0, 2.3, { tint: '#ddd3c1', soft: true }); const along = x1 - x0 > z1 - z0, g = 0.05; slab('hwall', x0 - g, x1 + g, z0 - g, z1 + g, 2.3, 2.4, { tint: BAND, soft: true }); slab('hstone', along ? x0 : x0 - 0.025, along ? x1 : x1 + 0.025, along ? z0 - 0.025 : z0, along ? z1 + 0.025 : z1, 0, 0.55, { soft: true, tint: '#c9bba6' }); };
  yard(-W1, -15.5, W0, W1); yard(-9.7, 3.9, W0, W1); yard(5.9, W1, W0, W1); yard(-W1, W1, -W1, -W0); yard(-W1, -W0, -W0, W0); yard(W0, W1, -W0, W0); for (const s of [-1, 1]) { box(-W1, W1, Math.min(s * W0, s * W1), Math.max(s * W0, s * W1), 0, 2.4); box(Math.min(s * W0, s * W1), Math.max(s * W0, s * W1), -W0, W0, 0, 2.4); }
  show('hgate:5.8:2.1', -12.6, 22.12, 2 * Q); show('hgate:2:2.1', 4.9, 22.12, 2 * Q);
  for (const x of [-15.75, -9.45, 3.65, 6.15]) { slab('hgutka', x - 0.28, x + 0.28, 21.84, 22.4, 0, 2.75, { tint: '#ffffff', soft: true }); slab('hwall', x - 0.34, x + 0.34, 21.78, 22.46, 2.75, 2.85, { tint: BAND, soft: true }); show('hgatelamp', x, 22.12, 0, 2.85); }

  /* ---------- The house: walls ---------- */
  const HALL = '#efe6d4', LOUNGE = '#e8dcc6', TEAL = '#5f7f7a', DINE = '#d49a78', KITCH = '#eeeade', STUDY = '#6d806b', GUEST = '#cdd5d3', MASTER = '#dccfc0', BATH = '#d8e4df', ROSE = '#e8c6bb', PLAY = '#e8cf96', SKY = '#b4cfdc', DRESS = '#e9dfd0', LAND = '#efe6d4', LINEN = '#e9dcc3';
  slab('hstone', -9.2, 11.2, -12.2, 3.2, 0, FL, { tint: '#b9ab97' });
  // Ground floor, outside walls.
  run('x', 3, -9.15, -2.1, FL, C0, [win(-5.5, 2.4, 0.75, 2.3, 1, '#7f8f6c')], { ext: '#ffffff', neg: STUDY, mat: 'hgutka' });
  run('x', 3, -2.1, 11.15, FL, C0, [door(0, 1.7, 2.4, { trim: '#5e3a20' }), win(5, 2.4, 0.5, 2.4, 1, LINEN, { long: true }), win(9, 2, 0, 2.4, 1, LINEN, { slide: true })], { ext: OUT, neg: LOUNGE });
  run('z', 11, -11.85, 2.85, FL, C0, [win(-1, 2.2, 0.75, 2.3, 1, LINEN), win(-9.2, 2, 0.75, 2.3, 1, '#b86f4d')], { ext: OUT, neg: LOUNGE });
  run('x', -12, -9.15, 11.15, FL, C0, [win(-4.6, 2, 1.05, 2.3, -1), door(0, 1.3, 2.3), win(7, 2.2, 0, 2.3, -1, '#b86f4d', { slide: true })], { ext: OUT, pos: KITCH });
  run('z', -9, -11.85, 2.85, FL, C0, [door(-9, 1.25, 2.2), door(-2, 1.25, 2.2)], { ext: OUT, pos: KITCH });
  // Ground floor, inside. The colours of the two rooms either side.
  run('z', -2, -11.85, 2.85, FL, C0, [door(1, 1.25, 2.2), door(-2, 1.25, 2.2), door(-8, 1.4, 2.2)], { neg: GUEST, pos: HALL });
  run('z', 3, -11.85, 2.85, FL, C0, [door(1, 1.8, 2.4), door(-8, 1.6, 2.4)], { neg: HALL, pos: TEAL });
  run('x', -1, -8.85, -2.1, FL, C0, [], { neg: GUEST, pos: STUDY }); run('x', -5, -8.85, -2.1, FL, C0, [], { neg: KITCH, pos: GUEST });
  run('x', -5, 3.1, 10.85, FL, C0, [door(7, 3, 2.6)], { neg: DINE, pos: LOUNGE });
  // Rooms whose colour differs from the wall that runs past them.
  const paintOver = (axis, c, s, a, b, y0, y1, k) => { const f = [Math.min(c, c + s * 0.008), Math.max(c, c + s * 0.008)], o = y1 - y0 < 1.1 && y0 % F1 > 1.9 ? { tint: over(k), under: 'hwall', inside: false } : null; axis === 'x' ? soft('hwall', a, b, ...f, y0, y1, k, o) : soft('hwall', ...f, a, b, y0, y1, k, o); };
  paintOver('z', 3.112, 1, -11.85, -8.9, FL + 0.11, C0, DINE); paintOver('z', 3.112, 1, -7.1, -5.1, FL + 0.11, C0, DINE); paintOver('z', 10.838, -1, -11.85, -10.3, FL + 0.11, C0, DINE); paintOver('z', 10.838, -1, -8.1, -5.1, FL + 0.11, C0, DINE); paintOver('z', 10.838, -1, -10.3, -8.1, FL + 0.11, FL + 0.66, DINE); paintOver('z', 10.838, -1, -10.3, -8.1, FL + 2.39, C0, DINE);
  paintOver('x', -11.838, 1, 3.1, 5.8, FL + 0.11, C0, DINE); paintOver('x', -11.838, 1, 8.2, 10.85, FL + 0.11, C0, DINE); paintOver('x', -11.838, 1, 5.8, 8.2, FL + 2.39, C0, DINE); paintOver('x', -11.838, 1, -1.9, -0.75, FL + 0.11, C0, HALL); paintOver('x', -11.838, 1, 0.75, 2.9, FL + 0.11, C0, HALL); paintOver('x', 2.838, -1, -1.9, -0.95, FL + 0.11, C0, HALL); paintOver('x', 2.838, -1, 0.95, 2.9, FL + 0.11, C0, HALL);
  paintOver('z', -8.838, 1, -4.9, -2.72, FL + 0.11, C0, GUEST); paintOver('z', -8.838, 1, -1.28, -1.1, FL + 0.11, C0, GUEST); paintOver('z', -8.838, 1, -2.72, -1.28, FL + 2.29, C0, GUEST); paintOver('z', -8.838, 1, -0.9, 2.85, FL + 0.11, C0, STUDY);
  paintOver('z', -2.112, -1, -0.9, 0.28, FL + 0.11, C0, STUDY); paintOver('z', -2.112, -1, 1.72, 2.85, FL + 0.11, C0, STUDY); paintOver('z', -2.112, -1, 0.28, 1.72, FL + 2.29, C0, STUDY); paintOver('z', -2.112, -1, -11.85, -8.8, FL + 0.11, C0, KITCH); paintOver('z', -2.112, -1, -7.2, -5.1, FL + 0.11, C0, KITCH); paintOver('z', -2.112, -1, -8.8, -7.2, FL + 2.29, C0, KITCH);

  /* ---------- Floors between, with a hole for the stairs ---------- */
  const deck = (x0, x1, z0, z1, y0, y1, o = {}) => slab('hwall', x0, x1, z0, z1, y0, y1, { tint: '#cfc6b8', under: 'hwall', ...o });
  deck(-9.15, 1.3, -12.15, 3.15, C0, F1); deck(1.3, 11.15, -12.15, -5.8, C0, F1); deck(1.3, 11.15, -0.6, 3.15, C0, F1); deck(2.9, 11.15, -5.8, -0.6, C0, F1);
  for (const [x0, x1, z0, z1] of [[-8.85, -2.1, -11.85, -5.1], [-8.85, -2.1, -4.9, -1.1], [-8.85, -2.1, -0.9, 2.85], [-1.9, 1.3, -11.85, 2.85], [1.3, 2.9, -11.85, -5.8], [1.3, 2.9, -0.6, 2.85], [3.1, 10.85, -11.85, -5.1], [3.1, 10.85, -4.9, 2.85]]) soft('hceiling', x0, x1, z0, z1, C0 - 0.012, C0 - 0.001, '#ffffff');
  floor('hmarble', -1.9, 2.9, -11.85, 2.85, FL + 0.006, { inside: true, tint: '#f6e8d3' }); floor('hmarble', 3, 10.85, -11.85, 2.85, FL + 0.006, { inside: true, tint: '#f6e8d3' }); floor('hmarble', -2.1, -1.9, -11.85, 2.85, FL + 0.007, { inside: true, tint: '#8d857b' }); floor('htile', -9.1, -2.1, -11.85, -5.1, FL + 0.006, { inside: true }); floor('hplank', -9.1, -2.1, -4.9, -1.1, FL + 0.006, { inside: true, tint: '#cfa983' }); floor('hplank', -8.85, -2.1, -0.9, 2.85, FL + 0.006, { inside: true, tint: '#a9764c' });
  // The porch, with the balcony over it.
  slab('hmarble', -2.3, 6.3, 3.2, 6.2, 0, FL, { tint: '#b7aa99' }); floor('hterra', -2.3, 6.3, 3.15, 6.2, FL + 0.005, { inside: true, tint: '#fff3e6' }); slab('hmarble', -1.4, 3.4, 6.2, 6.6, 0, 0.15, { tint: '#b7aa99' }); slab('hmarble', 7.7, 10.3, 3.2, 3.75, 0, 0.15, { tint: '#b7aa99' });
  deck(-2.3, 6.4, 3.15, 6.4, C0, F1, { tint: OUT }); soft('hslat', -2.2, 6.3, 3.2, 6.3, C0 - 0.03, C0 - 0.002, '#a06f45'); soft('hwall', -2.34, 6.44, 6.4, 6.44, C0 - 0.05, F1 + 0.04, BAND, { inside: false });
  for (const x of [-1.95, 2.35, 6.05]) slab('hstone', x - 0.22, x + 0.22, 5.7, 6.14, FL, C0 - 0.03, { tint: '#cdbfa9' });
  // Steps and patio at the back.
  slab('hstone', 3.2, 10.8, -15, -12.2, 0, 0.15, { tint: '#b9ab97' }); floor('hterra', 3.2, 10.8, -15, -12.2, 0.156); slab('hmarble', -1, 1, -12.9, -12.2, 0, 0.15, { tint: '#b7aa99' }); slab('hmarble', -9.75, -9.15, -9.8, -8.2, 0, 0.15, { tint: '#b7aa99' });

  /* ---------- The stairs ---------- */
  ramp(1.3, 2.9, -5.8, -0.6, 'z', F1, FL, { mat: 'hwall', tint: '#efe6d4' }); show('hstairs', 2.1, -0.62, 0, FL);
  for (let i = 0; i < 3; i++) { const z = -0.6 - (i + 1) * 1.73, y = FL + i * 1.1; box(1.27, 1.33, z, z + 1.73, y, y + 1.5, { thru: true }); }
  rail('z', 1.3, -5.8, -0.6, F1); rail('x', -0.6, 1.3, 2.9, F1);

  /* ---------- First floor ---------- */
  run('x', 3, -2.15, 11.15, F1, C1, [door(0, 1.4, 2.3), door(5, 1.5, 2.3), win(8.7, 2, 0.55, 2.3, 1, '#b9a58c', { long: true })], { ext: OUT, neg: MASTER });
  run('z', -2, -1.85, 2.85, F1, C1, [door(1, 1.25, 2.2)], { ext: '#ffffff', pos: LAND, mat: 'hgutka' }); run('x', -2, -9.15, -1.85, F1, C1, [door(-4, 1.3, 2.2)], { ext: OUT, neg: PLAY });
  run('z', 11, -11.85, 2.85, F1, C1, [win(0, 2.2, 0.75, 2.3, 1, '#b9a58c'), win(-5.5, 0.8, 1.4, 2.3, 1), win(-9.7, 2.1, 0.75, 2.3, 1, '#d58f86')], { ext: OUT, neg: MASTER });
  run('x', -12, -9.15, 11.15, F1, C1, [door(-6, 1.25, 2.3), win(0, 1.8, 0.6, 2.3, -1, LINEN), win(7, 2.2, 0.75, 2.3, -1, '#d58f86')], { ext: OUT, pos: ROSE });
  run('z', -9, -11.85, -2.15, F1, C1, [win(-5.9, 1.5, 0.75, 2.2, -1, '#c9803f'), win(-10, 1.7, 0.75, 2.2, -1, '#5f86a3')], { ext: OUT, pos: SKY });
  run('z', -2, -11.85, -2.15, F1, C1, [door(-5, 1.25, 2.2), door(-9, 1.25, 2.2)], { neg: SKY, pos: LAND }); run('x', -7, -8.85, -2.1, F1, C1, [], { neg: SKY, pos: PLAY });
  run('z', 3, -11.85, 2.85, F1, C1, [door(1, 1.25, 2.2), door(-9, 1.25, 2.2)], { neg: LAND, pos: ROSE }); run('x', -4, 3.1, 10.85, F1, C1, [door(5, 1.3, 2.2)], { neg: DRESS, pos: '#8c6f62' }); run('x', -7, 3.1, 10.85, F1, C1, [door(9, 1.25, 2.2)], { neg: ROSE, pos: BATH }); run('z', 7, -6.9, -4.1, F1, C1, [door(-5, 1.25, 2.2)], { neg: DRESS, pos: BATH });
  const U0 = F1 + 0.11;
  paintOver('x', 2.838, -1, -1.85, -0.8, U0, C1, LAND); paintOver('x', 2.838, -1, 0.8, 2.9, U0, C1, LAND); paintOver('x', -11.838, 1, -1.9, -1, U0, C1, LAND); paintOver('x', -11.838, 1, 1, 2.9, U0, C1, LAND); paintOver('x', -11.838, 1, -0.9, 0.9, U0, U0 + 0.39, LAND); paintOver('x', -11.838, 1, -8.85, -6.72, U0, C1, SKY); paintOver('x', -11.838, 1, -5.28, -2.1, U0, C1, SKY); paintOver('x', -11.838, 1, -6.72, -5.28, F1 + 2.39, C1, SKY);
  paintOver('z', -8.838, 1, -6.9, -6.75, U0, C1, PLAY); paintOver('z', -8.838, 1, -5.05, -2.15, U0, C1, PLAY); paintOver('z', -8.838, 1, -6.75, -5.05, U0, F1 + 0.66, PLAY); paintOver('z', -8.838, 1, -6.75, -5.05, F1 + 2.29, C1, PLAY); paintOver('z', -2.112, -1, -6.9, -5.72, U0, C1, PLAY); paintOver('z', -2.112, -1, -4.28, -2.15, U0, C1, PLAY); paintOver('z', -2.112, -1, -5.72, -4.28, F1 + 2.29, C1, PLAY);
  paintOver('z', 3.112, 1, -3.9, 0.28, U0, C1, MASTER); paintOver('z', 3.112, 1, 1.72, 2.85, U0, C1, MASTER); paintOver('z', 3.112, 1, 0.28, 1.72, F1 + 2.29, C1, MASTER); paintOver('z', 3.112, 1, -6.9, -4.1, U0, C1, DRESS); paintOver('x', -6.888, 1, 3.1, 6.9, U0, C1, DRESS); paintOver('z', 10.838, -1, -6.9, -5.99, U0, C1, BATH); paintOver('z', 10.838, -1, -5.01, -4.1, U0, C1, BATH); paintOver('z', 10.838, -1, -5.99, -5.01, U0, F1 + 1.31, BATH); paintOver('z', 10.838, -1, -11.85, -10.85, U0, C1, ROSE); paintOver('z', 10.838, -1, -8.55, -7.1, U0, C1, ROSE); paintOver('z', 10.838, -1, -10.85, -8.55, U0, F1 + 0.66, ROSE); paintOver('x', -4.112, -1, 7.1, 10.85, U0, C1, BATH);
  paintOver('z', 10.838, -1, -5.99, -5.01, F1 + 2.39, C1, BATH); paintOver('x', -11.838, 1, -1, 1, F1 + 2.39, C1, LAND); paintOver('z', 3.112, 1, -8.9, -7.1, FL + 2.49, C0, DINE);
  // Tiles up the walls of the bathroom and behind the hob.
  for (const [x0, x1, z0, z1] of [[7.112, 10.836, -6.9, -6.885], [7.112, 7.125, -6.9, -5.72], [7.112, 7.125, -4.28, -4.1], [10.822, 10.834, -6.9, -4.1], [7.112, 10.836, -4.124, -4.115]]) { if (z0 === -6.9 && x1 - x0 > 3) { soft('hglaze', x0, 8.28, z0, z1, F1, F1 + 1.3, '#bfd6d2'); soft('hglaze', 9.72, x1, z0, z1, F1, F1 + 1.3, '#bfd6d2'); } else soft('hglaze', x0, x1, z0, z1, F1, F1 + 1.3, '#bfd6d2'); }
  soft('hglaze', -8.83, -5.69, -11.83, -11.815, FL + 0.92, FL + 1.5, '#dfe3d6'); soft('hglaze', -3.51, -2.12, -11.83, -11.815, FL + 0.92, FL + 1.5, '#dfe3d6'); soft('hglaze', -5.69, -3.51, -11.83, -11.815, FL + 0.92, FL + 0.97, '#dfe3d6'); soft('hglaze', -8.83, -8.815, -11.85, -9.72, FL + 0.92, FL + 1.5, '#dfe3d6');
  floor('hplank', -1.9, 1.3, -11.85, 2.85, F1 + 0.006, { inside: true, tint: '#c79a6e' }); floor('hplank', 1.3, 2.9, -11.85, -5.8, F1 + 0.006, { inside: true, tint: '#c79a6e' }); floor('hplank', 1.3, 2.9, -0.6, 2.85, F1 + 0.006, { inside: true, tint: '#c79a6e' }); floor('hplank', 2.9, 10.85, -3.95, 2.85, F1 + 0.006, { inside: true, tint: '#b98a5f' }); floor('hplank', 2.9, 6.95, -6.9, -3.95, F1 + 0.006, { inside: true, tint: '#b98a5f' }); floor('htile', 6.95, 10.85, -6.95, -4.1, F1 + 0.006, { inside: true, tint: '#d5e2de' }); floor('hplank', 2.9, 10.85, -11.85, -6.95, F1 + 0.006, { inside: true, tint: '#dcb48c' }); floor('hplank', -8.85, -1.9, -11.85, -7.1, F1 + 0.006, { inside: true, tint: '#dcb48c' }); floor('hplank', -8.85, -1.9, -6.9, -2, F1 + 0.006, { inside: true, tint: '#c79a6e' });
  // Terrace, balconies.
  floor('hterra', -9.15, -2.15, -1.85, 3.15, F1 + 0.006); floor('hterra', -2.3, 6.4, 3.15, 6.4, F1 + 0.006);
  parapet('x', 3.07, -9.15, -2.3, F1, '#ffffff'); parapet('z', -9.07, -1.85, -0.7, F1); parapet('z', -9.07, 0.7, 3, F1);
  rail('x', 6.32, -2.25, 6.35, F1); rail('z', -2.25, 3.2, 6.32, F1); rail('z', 6.33, 3.2, 6.32, F1);
  deck(-9.15, -2.4, -13.8, -12.15, C0, F1, { tint: OUT }); floor('hterra', -9.15, -2.4, -13.8, -12.15, F1 + 0.006); rail('x', -13.74, -9.1, -8.55, F1); rail('x', -13.74, -7.45, -2.45, F1); rail('z', -9.1, -13.74, -12.2, F1); rail('z', -2.45, -13.74, -12.2, F1);
  for (const x of [-8.95, -2.6]) slab('hstone', x - 0.16, x + 0.16, -13.76, -13.44, 0, C0, { tint: '#cdbfa9' });
  // Stairs from the terrace to the roof: open steps, so you can walk under them.
  const RUN = 1.5, RISE = 1.1; for (let k = 0; k < 3; k++) { const x = -8.4 + k * RUN, under = k ? F1 + k * RISE - 0.1 : F1; solids.push({ kind: 'ramp', x0: x, x1: x + RUN, z0: -1.85, z1: -0.42, y0: under, y1: F1 + (k + 1) * RISE, axis: 'x', h0: F1 + k * RISE, h1: F1 + (k + 1) * RISE }); for (let i = 0; i < 5; i++) { const t = F1 + k * RISE + RISE * (i + 1) / 5; slab('hwall', x + i * 0.3, x + (i + 1) * 0.3, -1.85, -0.44, under, t - 0.05, { tint: OUT, soft: true }); slab('hmarble', x + i * 0.3 - 0.03, x + (i + 1) * 0.3, -1.85, -0.41, t - 0.05, t, { tint: '#c9bca9', soft: true }); } }
  slab('hmarble', -3.9, -2.15, -1.85, -0.42, RF - 0.12, RF, { tint: '#c9bca9' });
  show('hroofstair', -8.4, -0.42, 0, F1); for (let i = 0; i < 3; i++) box(-8.4 + i * RUN, -8.4 + (i + 1) * RUN, -0.45, -0.39, F1 + i * RISE, F1 + i * RISE + 1.6, { thru: true }); rail('x', -0.42, -3.9, -2.2, RF); box(-3.95, -3.75, -0.62, -0.42, F1, RF - 0.12);

  /* ---------- The roof ---------- */
  deck(-9.15, -2.15, -12.15, -1.85, C1, RF, { tint: OUT }); deck(-2.15, 11.15, -12.15, 3.15, C1, RF, { tint: OUT });
  for (const [x0, x1, z0, z1] of [[-8.85, -2.1, -11.85, -7.1], [-8.85, -2.1, -6.9, -2.15], [-1.9, 2.9, -11.85, 2.85], [3.1, 10.85, -11.85, -7.1], [3.1, 6.9, -6.9, -4.1], [7.1, 10.85, -6.9, -4.1], [3.1, 10.85, -3.9, 2.85]]) soft('hceiling', x0, x1, z0, z1, C1 - 0.012, C1 - 0.001, '#ffffff');
  floor('hrooftile', -9.1, 11.1, -12.1, -1.85, RF + 0.006); floor('hrooftile', -2.1, 11.1, -1.85, 3.1, RF + 0.006);
  parapet('x', -12.07, -9.15, 11.15, RF); parapet('z', -9.07, -12, -1.85, RF); parapet('x', -1.93, -9, -3.95, RF); parapet('z', -2.07, -0.35, 3, RF); parapet('x', 3.07, -2.15, 11.15, RF); parapet('z', 11.07, -12, -7.65, RF); parapet('z', 11.07, -6.35, 3, RF);
  // Bands and shades that make the outside.
  for (const [x0, x1, z0, z1] of [[-9.19, 11.19, -12.19, -12.15], [11.15, 11.19, -12.15, 3.15], [-9.19, -9.15, -12.15, 3.15], [-9.19, -2.3, 3.15, 3.19], [6.44, 11.19, 3.15, 3.19]]) slab('hwall', x0, x1, z0, z1, C0 - 0.03, F1 + 0.03, { tint: BAND, soft: true });
  for (const [x0, x1, z0, z1] of [[-9.2, 11.2, -12.2, -12.15], [11.15, 11.2, -12.15, 3.2], [-9.2, -9.15, -12.15, -1.85], [-2.2, 11.15, 3.15, 3.2]]) slab('hwall', x0, x1, z0, z1, C1, RF + 0.02, { tint: BAND, soft: true });
  const shade = (axis, c, s, a, b, y) => (axis === 'x' ? slab('hwall', a, b, Math.min(c, c + s * 0.62), Math.max(c, c + s * 0.62), y, y + 0.09, { tint: '#d8cfbf', soft: true }) : slab('hwall', Math.min(c, c + s * 0.62), Math.max(c, c + s * 0.62), a, b, y, y + 0.09, { tint: '#d8cfbf', soft: true }));
  shade('x', 3.15, 1, -7, -4, 2.8); shade('x', 3.15, 1, 6.6, 11.15, 2.95); shade('z', 11.15, 1, -2.4, 0.4, 2.9); shade('z', 11.15, 1, -10.4, -8, 2.8); shade('x', -12.15, -1, 5.6, 8.4, 2.95); shade('x', 3.15, 1, 7.4, 10, 6.15); shade('z', 11.15, 1, -1.4, 1.4, 6.05); shade('z', 11.15, 1, -11, -8.4, 6.05); shade('x', -12.15, -1, -1.2, 1.2, 6.15); shade('x', -12.15, -1, 5.6, 8.4, 6.05); shade('z', -9.15, -1, -11.1, -8.9, 5.95); shade('z', -9.15, -1, -6.9, -4.9, 5.95);
  soft('hslat', 6.9, 7.45, 3.15, 3.2, F1 + 0.03, C1, '#a87848', { inside: false }); soft('hslat', 10.55, 11.15, 3.15, 3.2, F1 + 0.03, C1, '#a87848', { inside: false }); soft('hslat', 6.9, 11.15, 3.15, 3.2, F1 + 0.03, F1 + 0.42, '#a87848', { inside: false });

  /* ---------- The garage, and the open-air cinema on its roof ---------- */
  run('x', 2, -16.15, -9.15, 0, 2.9, [{ at: -12.6, w: 5, h: 2.5, bare: true }], { ext: OUT, neg: '#d9d4c8', skirt: null }); run('x', -5, -16.15, -9.15, 0, 2.9, [door(-12, 1.3, 2.2, { trim: '#6b7074' })], { ext: OUT, pos: '#d9d4c8', skirt: null }); run('z', -16, -4.85, 1.85, 0, 2.9, [win(0, 1.6, 0.95, 2.1, -1)], { ext: OUT, pos: '#d9d4c8', skirt: null });
  paintOver('z', -9.15, -1, -4.85, -2.72, 0, 2.9, '#d9d4c8'); paintOver('z', -9.15, -1, -1.28, 1.85, 0, 2.9, '#d9d4c8'); paintOver('z', -9.15, -1, -2.72, -1.28, FL + 2.29, 2.9, '#d9d4c8');
  deck(-16.15, -9.15, -5.15, 2.15, 2.9, GR, { tint: OUT }); soft('hceiling', -15.85, -9.15, -4.85, 1.85, 2.888, 2.899, '#ffffff'); floor('hrooftile', -16, -9.15, -5, 2.14, 0.018, { inside: true, tint: '#c4beb4' }); slab('hmarble', -9.75, -9.15, -2.7, -1.3, 0, 0.15, { tint: '#b7aa99' });
  floor('hterra', -16.1, -9.15, -5.1, 2.1, GR + 0.006); slab('hwall', -16.19, -9.15, 2.15, 2.19, 2.55, GR + 0.03, { tint: BAND, soft: true }); parapet('x', 2.07, -16.15, -9.2, GR); parapet('x', -5.07, -16.15, -9.15, GR); parapet('z', -16.07, -5, -3.65, GR); parapet('z', -16.07, -2.35, 2, GR); show('hshutter:5', -12.6, 1.98, 0, 2.5);
  slab('plate', -15.15, -9.85, -4.62, -4.42, 4.0, 7.15); for (const x of [-14.6, -10.4]) slab('plate', x - 0.06, x + 0.06, -4.58, -4.46, GR, 4.0, { soft: true });

  /* ---------- The servant quarter ---------- */
  run('x', -16, 15.4, 21.9, 0, 2.7, [door(18, 1.3, 2.15, { trim: '#4f7a78' })], { ext: '#e2d2b4', neg: '#d8e0d2', skirt: '#b9c4b4' }); run('z', 15.5, -21.95, -16.15, 0, 2.7, [win(-19, 1.7, 0.7, 2, -1, '#a3593f')], { ext: '#e2d2b4', pos: '#d8e0d2', skirt: '#b9c4b4' }); soft('hwall', 15.65, 21.95, -22.02, -21.95, 0, 2.7, '#d8e0d2'); soft('hwall', 21.95, 22.02, -22, -16.15, 0, 2.7, '#d8e0d2');
  deck(15.35, 22, -22, -15.85, 2.7, 3, { tint: '#e2d2b4' }); soft('hceiling', 15.65, 22, -22, -16.15, 2.688, 2.699, '#ffffff'); floor('hterra', 15.35, 22, -22, -15.85, 0.016, { inside: true, tint: '#ecdccb' }); floor('hrooftile', 15.35, 22, -22, -15.85, 3.006); parapet('x', -15.93, 15.35, 22, 3, '#e2d2b4', 0.5); parapet('z', 15.43, -22, -18, 3, '#e2d2b4', 0.5); parapet('z', 15.43, -16.7, -16, 3, '#e2d2b4', 0.5);

  /* ---------- Ladders ---------- */
  ladder('w', -16.15, -3, 0, GR); ladder('e', 11.15, -7, 0, RF); ladder('n', -8, -13.8, 0, F1); ladder('w', 15.35, -17.35, 0, 3);

  /* ---------- How light each room is: [x, z, how much light] for doors, windows and lamps ---------- */
  const room = (x0, x1, z0, z1, y0, y1, low, doors, reach = 3.2) => rooms.push({ x0, x1, z0, z1, y0, y1, low, doors, reach });
  room(-2, 3, -12, 3, 0, 3.45, 0.5, [[0, 3, 0.9], [2, 1, 0.3], [0, -12, 0.7], [-1, -6, 0.45]]); room(3, 11, -5, 3, 0, 3.45, 0.5, [[5, 3, 0.6], [9, 3, 0.8], [11, -1, 0.6], [6, -2, 0.35]]); room(3, 11, -12, -5, 0, 3.45, 0.48, [[7, -12, 0.8], [11, -9.2, 0.6], [7, -8.5, 0.4]]); room(-9, -2, -12, -5, 0, 3.45, 0.52, [[-4.6, -12, 0.7], [-9, -9, 0.7], [-5.5, -8, 0.4]]); room(-9, -2, -5, -1, 0, 3.45, 0.5, [[-3.8, -4.5, 0.5], [-6.6, -4.5, 0.4], [-2, -2, 0.2]]); room(-9, -2, -1, 3, 0, 3.45, 0.5, [[-5.5, 3, 0.8], [-6.2, 0, 0.35]]);
  room(-2, 3, -12, 3, 3.45, 6.75, 0.54, [[0, 3, 0.7], [0, -12, 0.7], [0, -5, 0.35], [-2, 1, 0.4]]); room(3, 11, -4, 3, 3.45, 6.75, 0.5, [[9, 3, 0.7], [5, 3, 0.6], [11, 0, 0.6], [7.3, -3.4, 0.3], [9.8, -3.4, 0.3]]); room(3, 7, -7, -4, 3.45, 6.75, 0.56, [[5, -5.4, 0.5]]); room(7, 11, -7, -4, 3.45, 6.75, 0.6, [[11, -5.5, 0.5], [8.3, -4.5, 0.4]]); room(3, 11, -12, -7, 3.45, 6.75, 0.52, [[7, -12, 0.7], [11, -9.7, 0.7]]); room(-9, -2, -7, -2, 3.45, 6.75, 0.52, [[-9, -5.9, 0.6], [-4, -2, 0.6], [-6, -4.2, 0.3]]); room(-9, -2, -12, -7, 3.45, 6.75, 0.52, [[-9, -10, 0.7], [-6, -12, 0.6]]);
  room(-16, -9, -5, 2, 0, 3.05, 0.42, [[-14, 2, 1], [-11.2, 2, 1], [-12, -5, 0.5], [-16, 0, 0.4]]); room(15.4, 22, -22, -15.9, 0, 2.85, 0.5, [[18, -16, 0.8], [15.5, -19, 0.7]]); room(-2.3, 6.4, 3, 6.4, 0, 3.4, 0.62, [[-2, 6.4, 0.6], [2, 6.4, 0.7], [6.3, 6.4, 0.6]]);

  /* ---------- Furniture: ground floor ---------- */
  const pic = (n, axis, c, at, y, s = 1) => show(`hpicture:${n}`, axis === 'x' ? at : c, axis === 'x' ? c : at, axis === 'x' ? (s > 0 ? 0 : 2 * Q) : (s > 0 ? Q : -Q), y);
  const sofa = (w) => [[-w / 2, w / 2, -0.47, 0.47, 0, 0.46], [-w / 2, w / 2, -0.47, -0.22, 0.46, 0.84]], chair = [];
  // Hall.
  plain('ibox-console', -1.68, -0.5, 1, FL, 1.1, 0.34, 0.82); show('hmirror', -1.885, -0.5, Q, FL + 1.12); show('hlamptable', -1.7, -0.82, 0, FL + 0.82, '#e0b36a'); show('hbowl', -1.7, -0.3, 0, FL + 0.82); post('hplant', 2.5, 2.4, 0.2, 0.95, 0.4, { y: FL }); show('hmat', 0, 2.35, 0, FL + 0.01); show('hrug:2', -0.4, -3.4, Q, FL + 0.01); show('hrug:2', -0.4, -8.6, Q, FL + 0.01);
  plain('ibox-shoes', -1.66, 2.15, 1, FL, 0.95, 0.34, 0.75); show('hcoats', -1.885, 2.15, Q, FL + 0.9); plain('ibox-bench', 1.9, -11.55, 0, FL, 1.5, 0.42, 0.46); pic(0, 'x', -11.83, 1.9, FL + 1.65); pic(1, 'z', -1.885, -4.6, FL + 1.6); pic(2, 'z', -1.885, -5.7, FL + 1.6); show('hclock', -1.885, -10.3, Q, FL + 2); post('hpalmpot', -1.45, -11.35, 0.2, 1.0, 0, { y: FL }); show('hpendant:1', -0.4, -3.4, 0, C0 - 2.6); show('hpendant:1', -0.4, -8.6, 0, C0 - 2.6);
  // Lounge.
  show('hrug:0', 6.2, -2.1, 0, FL + 0.01); set('ibox-sofa3', 8.65, -2.1, 3, FL, sofa(2.3), '#c9b79c'); set('ibox-sofa2', 5.6, 0.62, 2, FL, sofa(1.6), '#c9b79c'); plain('ibox-coffee', 5.75, -2.1, 1, FL, 1.2, 0.7, 0.4); plain('ibox-tvunit', 3.36, -2.4, 1, FL, 2.2, 0.42, 0.5); show('htv', 3.125, -2.4, Q, FL + 0.92); post('hplant', 3.55, -4.45, 0.2, 0.95, 1.2, { y: FL }); post('hpalmpot', 10.4, -4.4, 0.2, 1.0, 0.4, { y: FL }); plain('ibox-shelf', 4.6, -4.72, 0, FL, 1.3, 0.32, 2.1);
  post('hlampfloor', 10.4, 0.75, 0.15, 1.55, 0, { y: FL }); plain('ibox-sidetable', 8.7, -0.62, 0, FL, 0.46, 0.46, 0.5); show('hlamptable', 8.7, -0.62, 0, FL + 0.5, '#d7dfe0'); show('hnewspaper', 8.62, -2.55, 0.3, FL + 0.47); pic(3, 'x', -4.885, 9.7, FL + 1.65); pic(4, 'z', 10.83, 2.05, FL + 1.65, -1); show('hswitch', 3.125, 2.15, Q, FL + 1.25); show('hfanrod', 6.6, -1.6, 0, C0);
  // Dining room.
  show('hrug:1', 7, -8.4, Q, FL + 0.01); plain('ibox-dining', 7, -8.4, 1, FL, 2.3, 1.05, 0.76); for (const [x, z, q] of [[6.25, -9.1, 1], [6.25, -7.7, 1], [7.75, -9.1, 3], [7.75, -7.7, 3], [7, -9.85, 0], [7, -6.95, 2]]) set('ibox-chair', x, z, q, FL, chair); show('htableset', 7, -8.4, Q, FL + 0.76); show('hpendant:3', 7, -8.4, 0, C0 - 2.6);
  plain('ibox-china', 3.34, -10.6, 1, FL, 1.7, 0.42, 2); plain('ibox-console', 4.1, -5.32, 2, FL, 1.1, 0.34, 0.82); show('hvase', 4.1, -5.32, 0, FL + 0.82); pic(5, 'x', -5.115, 4.1, FL + 1.75, -1); post('hplant', 10.35, -5.65, 0.2, 0.95, 2, { y: FL }); pic(6, 'z', 3.125, -6.2, FL + 1.65); post('hplant', 10.4, -11.4, 0.2, 0.95, 3, { y: FL });
  // Kitchen: units along two walls, an island in the middle.
  plain('ibox-counter:5.85:1', -5.925, -11.54, 0, FL, 5.85, 0.62, 0.92); plain('ibox-counter:1.35:0', -8.54, -10.5, 1, FL, 1.35, 0.62, 0.92); show('hsink', -4.6, -11.5, 0, FL + 0.92); show('hhob', -7.1, -11.52, 0, FL + 0.92); show('hhood', -7.1, -11.64, 0, FL + 1.55); set('ibox-upper:1', -8.34, -11.66, 0, FL + 1.5, []); set('ibox-upper:0.56', -6.02, -11.66, 0, FL + 1.5, []); set('ibox-upper:1', -2.98, -11.66, 0, FL + 1.5, []);
  plain('ibox-fridge', -2.52, -11.45, 0, FL, 0.82, 0.76, 1.85); plain('ibox-island', -5.5, -8, 0, FL, 2.3, 0.95, 0.92); show('hkitchenbits', -5.5, -8, 0, FL + 0.92); show('hkettle', -5.75, -11.5, 0.6, FL + 0.92); show('hjars', -8.5, -11.5, 0, FL + 0.92); show('hdishes', -3.45, -11.5, 0, FL + 0.92); for (const x of [-6.2, -5.5, -4.8]) post('ibox-stool', x, -7.15, 0.18, 0.66, x, { y: FL });
  plain('ibox-pantry', -8.05, -5.42, 2, FL, 1.5, 0.58, 2.2); plain('ibox-sacks', -6.4, -5.4, 2, FL, 0.9, 0.45, 0.5); show('hpendant:2', -5.5, -8, 0, C0 - 2.6); pic(7, 'x', -5.115, -4.6, FL + 1.65, -1); post('hmatka', -2.45, -5.6, 0.22, 0.62, 0, { y: FL }); show('hfanrod', -5.5, -6.4, 0, C0);
  // The grandparents' room.
  set('ibox-bed:1.6', -5.4, -3.85, 0, FL, [[-0.8, 0.8, -1, 1, 0, 0.55]], '#8f9f9a'); for (const x of [-6.55, -4.25]) { plain('ibox-bedside', x, -4.65, 0, FL, 0.46, 0.42, 0.5); show('hlamptable', x, -4.65, 0, FL + 0.5, '#d9b98a'); } plain('ibox-wardrobe:1.5', -8.53, -3.85, 1, FL, 1.5, 0.6, 2.1); plain('ibox-drawers', -5.4, -1.32, 2, FL, 1.2, 0.4, 0.85); show('hradio', -5.4, -1.3, 2 * Q, FL + 0.85); pic(8, 'x', -4.885, -5.4, FL + 1.85); pic(9, 'x', -1.115, -5.4, FL + 1.7, -1); set('ibox-armchair', -2.65, -4.4, 3, FL, [[-0.4, 0.4, -0.4, 0.4, 0, 0.5]], '#a8674a'); show('hfanrod', -5.4, -2.7, 0, C0); show('hrug:3', -5.4, -2.2, 0, FL + 0.01);
  // Study.
  show('ibox-shelf', -8.66, 0.05, Q, FL); show('ibox-shelf', -8.66, 1.36, Q, FL); box(-8.83, -8.5, -0.6, 2.01, FL, FL + 2.1); plain('ibox-desk', -5.4, -0.5, 0, FL, 1.6, 0.7, 0.75); show('hcomputer', -5.4, -0.55, 0, FL + 0.75); set('ibox-chair', -5.4, 0.15, 2, FL, chair); set('ibox-armchair', -8.15, 2.3, 1, FL, [[-0.4, 0.4, -0.4, 0.4, 0, 0.5]], '#4e6a78'); pic(10, 'x', -0.885, -3.4, FL + 1.65); show('hglobe', -4.35, -0.55, 0, FL + 0.75); show('hrug:4', -5.6, 1.5, 0, FL + 0.01); show('hfanrod', -5.6, 1.2, 0, C0); post('hplant', -2.5, 2.45, 0.2, 0.95, 5, { y: FL });

  /* ---------- Furniture: first floor ---------- */
  // Landing.
  plain('ibox-shelf', -1.73, -7, 1, F1, 1.3, 0.32, 2.1); set('ibox-armchair', 2.35, -10.9, 3, F1, [[-0.4, 0.4, -0.4, 0.4, 0, 0.5]], '#5f7f7a'); post('hpalmpot', -1.45, -11.35, 0.2, 1.0, 1, { y: F1 }); show('hrug:2', -0.4, -8.4, Q, F1 + 0.01); show('hrug:2', -0.4, -2.6, Q, F1 + 0.01); pic(11, 'z', 2.885, -7, F1 + 1.6, -1); pic(1, 'z', -1.885, -2.9, F1 + 1.6); show('hpendant:4', 2.1, -3.2, 0, C1 - 2.6); show('hpendant:1', -0.4, -8.6, 0, C1 - 2.6); post('hplant', 2.45, 2.35, 0.2, 0.95, 2, { y: F1 }); show('hcurtainwall', 2.885, -0.1, -Q, F1 + 1.1);
  // The parents' room, dressing room and bathroom.
  show('hrug:3', 8.4, -1.6, Q, F1 + 0.01); show('hrug:1', 6.4, 0.7, 0, F1 + 0.01); set('ibox-bed:1.9', 8.5, -2.82, 0, F1, [[-0.95, 0.95, -1, 1, 0, 0.55]], '#a98f86'); for (const x of [7.2, 9.8]) { plain('ibox-bedside', x, -3.65, 0, F1, 0.46, 0.42, 0.5); show('hlamptable', x, -3.65, 0, F1 + 0.5, '#e9d9b8'); } plain('ibox-bench', 8.5, -1.45, 0, F1, 1.5, 0.42, 0.46); plain('ibox-drawers', 3.34, -2.2, 1, F1, 1.2, 0.4, 0.85); show('hmirror', 3.125, -2.2, Q, F1 + 1.15); show('hperfume', 3.32, -2.4, Q, F1 + 0.85); set('ibox-armchair', 10.35, 2.3, 2, F1, [[-0.4, 0.4, -0.4, 0.4, 0, 0.5]], '#b88a5a'); pic(12, 'x', -3.885, 8.5, F1 + 1.95); show('hfanrod', 6.8, -0.4, 0, C1); post('hplant', 3.5, 2.45, 0.2, 0.95, 1, { y: F1 }); pic(4, 'z', 10.83, -2, F1 + 1.7, -1);
  show('ibox-wardrobe:1.85', 4.05, -6.58, 0, F1); show('ibox-wardrobe:1.85', 5.92, -6.58, 0, F1); box(3.12, 6.85, -6.88, -6.28, F1, F1 + 2.1); show('hpendant:2', 5, -5.2, 0, C1 - 2.6); show('hrug:4', 5, -5, 0, F1 + 0.01);
  plain('ibox-tub', 10.42, -5.75, 1, F1, 1.7, 0.78, 0.58); set('ibox-wc', 7.62, -6.5, 0, F1, [[-0.2, 0.2, -0.38, 0.32, 0, 0.44], [-0.2, 0.2, -0.38, -0.2, 0.44, 0.85]]); plain('ibox-vanity', 8.25, -4.36, 2, F1, 1.2, 0.46, 0.85); show('hmirror', 8.25, -4.13, 2 * Q, F1 + 1.15); show('htowels', 7.13, -6.05, Q, F1 + 1.2); show('hbathmat', 9.5, -5.2, 0, F1 + 0.01); show('hceilinglight', 9, -5.5, 0, C1);
  // The daughter's room.
  set('ibox-bed:1.2', 4.35, -10.8, 0, F1, [[-0.6, 0.6, -1, 1, 0, 0.55]], '#d98f8a'); plain('ibox-bedside', 5.35, -11.6, 0, F1, 0.46, 0.42, 0.5); show('hlamptable', 5.35, -11.6, 0, F1 + 0.5, '#f0c7bd'); plain('ibox-desk', 7.1, -11.45, 0, F1, 1.6, 0.7, 0.75); show('hstudybits', 7.1, -11.5, 0, F1 + 0.75); set('ibox-chair', 7.1, -10.8, 2, F1, chair); plain('ibox-wardrobe:1.5', 6.6, -7.42, 2, F1, 1.5, 0.6, 2.1); plain('ibox-shelf', 10.66, -11.15, 3, F1, 1.3, 0.32, 2.1); post('hbeanbag', 10.2, -7.75, 0.42, 0.62, 0, { y: F1, tint: '#7c9a93' }); show('hrug:5', 7.2, -9, 0, F1 + 0.01); pic(13, 'z', 3.125, -10.7, F1 + 1.7); pic(5, 'x', -7.115, 4.3, F1 + 1.7, -1); show('hfanrod', 7, -9.4, 0, C1); show('hbunting', 7, -7.13, 0, F1 + 2.5);
  // The playroom.
  set('ibox-sofa3', -8.3, -4, 1, F1, sofa(2.3), '#7d8c6a'); plain('ibox-carrom', -5.9, -4.1, 0, F1, 0.9, 0.9, 0.62); for (const z of [-5.0, -3.2]) post('ibox-stool', -5.9, z, 0.18, 0.66, z, { y: F1 }); plain('ibox-toys', -5.2, -6.7, 0, F1, 1.8, 0.34, 0.9); show('htoybits', -5.2, -6.7, 0, F1 + 0.9); show('htv', -2.125, -3.3, -Q, F1 + 0.95); plain('ibox-tvunit', -2.36, -3.2, 3, F1, 1.5, 0.42, 0.5); show('hrug:5', -5.9, -4.3, Q, F1 + 0.01); show('hfanrod', -5.8, -4.4, 0, C1); pic(14, 'x', -6.885, -7.6, F1 + 1.6); show('hbat', -2.3, -6.7, -0.4, F1);
  // The boys' room.
  set('ibox-bunk', -7.8, -7.62, 0, F1, [[-1.03, 1.03, -0.5, 0.5, 0, 0.5], [-1.03, 1.03, -0.5, 0.5, 1.4, 1.95]]); plain('ibox-desk', -3.4, -11.45, 0, F1, 1.6, 0.7, 0.75); show('hstudybits', -3.4, -11.5, 0, F1 + 0.75); set('ibox-chair', -3.4, -10.8, 2, F1, chair); plain('ibox-toys', -8.64, -10.05, 1, F1, 1.8, 0.34, 0.6); show('hrug:6', -5.2, -9.5, 0, F1 + 0.01); show('hfootball', -4, -7.6, 0.4, F1); plain('ibox-drawers', -3.3, -7.32, 2, F1, 1.2, 0.4, 0.85); pic(15, 'x', -7.115, -3.3, F1 + 1.75, -1); pic(13, 'x', -11.83, -8, F1 + 1.6); show('hfanrod', -5.2, -9.5, 0, C1);

  /* ---------- Terrace, balconies and roofs ---------- */
  const seat = [[-0.24, 0.24, -0.24, 0.24, 0, 0.45]];
  post('hroundtable', -5.4, 1.5, 0.42, 0.74, 0, { y: F1 }); set('hcane', -6.35, 1.5, 1, F1, seat); set('hcane', -4.45, 1.5, 3, F1, seat); for (const [x, z, n] of [[-8.4, 2.55, 1], [-3.1, 2.6, 0]]) post(`hpot:${n}`, x, z, 0.2, 0.5, x, { y: F1 }); show('hboug', -8.95, 2.2, Q, F1 + 0.6, null, 0.8);
  for (const [x, z, n] of [[-1.85, 5.9, 1], [5.95, 5.9, 2]]) post(`hpot:${n}`, x, z, 0.2, 0.5, z + x, { y: F1 }); set('hcane', 1.4, 4.0, 0, F1, seat); set('hcane', 2.5, 4.0, 0, F1, seat); show('hdrying', -4.6, -13.55, 0, F1);
  set('hcharpai', -13.6, 0.6, 0, GR, [[-0.95, 0.95, -0.5, 0.5, 0, 0.45]]); post('hbeanbag', -11.4, 0.9, 0.42, 0.62, 0.4, { y: GR, tint: '#b8563f' }); post('hbeanbag', -11, -0.4, 0.42, 0.62, 1.4, { y: GR, tint: '#3f6f7a' }); show('hstring:6.8', -12.65, -1.4, 0, GR + 2.6); for (const x of [-16.05, -9.25]) slab('hmetal', x - 0.03, x + 0.03, -1.43, -1.37, GR + 0.85, GR + 2.65, { tint: '#3b3d40', soft: true }); post('hpot:1', -15.6, 1.5, 0.2, 0.5, 0, { y: GR });
  set('htank', -6.6, -9.4, 0, RF, [[-0.9, 0.9, -0.9, 0.9, 0, 0.6]]); solidRound(-6.6, -9.4, 0.72, RF + 0.6, RF + 2.3);
  for (const z of [0.4, -2.6]) { show('hsolar', 5.3, z, 0, RF); show('hsolar', 7.5, z, 0, RF); box(4.25, 8.55, z - 0.8, z + 0.8, RF, RF + 0.75); }
  put('aircon', 9.8, -10.9, 0, { y: RF }); put('aircon', 8.6, -10.9, 0, { y: RF }); put('aircon', -1.2, 2.2, 0, { y: RF }); show('hdish', 2.6, -11, 0.5, RF); set('hcharpai', 1.6, -8.4, 1, RF, [[-0.95, 0.95, -0.5, 0.5, 0, 0.45]]); show('hline:4.4', -5.9, -4.4, 0, RF); post('hpost', -8.1, -4.4, 0.05, 2.1, 0, { y: RF }); post('hpost', -3.7, -4.4, 0.05, 2.1, 0, { y: RF }); post('hpot:2', 10.3, 2.3, 0.2, 0.5, 0, { y: RF }); put('crate2', 4.4, -6.6, 0.2, { y: RF }); slab('hwall', 1.2, 3.4, -4.4, -4.1, RF, RF + 1.05, { tint: OUT });

  /* ---------- Garage ---------- */
  plain('hworkbench', -15.5, -2.4, 1, 0, 2, 0.62, 0.9); plain('ibox-steelshelf', -10.3, -4.6, 0, 0, 1.6, 0.45, 1.9); set('hmotorbike', -10.2, 0.4, 0, 0, [[-0.2, 0.2, -0.95, 0.9, 0, 0.85]]); show('hbicycle', -9.4, -3.9, 0.02, 0); put('barrel', -15.4, -4.3, 0.4); put('barrel', -14.7, -4.4, 1.2); show('tyre', -13.6, -4.72, 0, 0.31); show('tyre', -13.6, -4.7, 0.2, 0.62); put('carton', -10, -3.7, 0.3); show('hstriplight', -12.6, -1.4, 0, 2.89); show('htools', -15.83, -2.4, Q, 1.3);

  /* ---------- Front garden ---------- */
  const hedge = (x0, x1, z0, z1, h) => { show(`hhedge:${(x1 - x0).toFixed(2)}:${(z1 - z0).toFixed(2)}:${h}`, (x0 + x1) / 2, (z0 + z1) / 2); box(x0, x1, z0, z1, 0, h); };
  put('car', -12.8, 9.6, 0.02); hedge(-9.3, -8.7, 7.4, 12.6, 1); hedge(-9.3, -8.7, 14.8, 20.2, 1); hedge(10.2, 14.2, 9.2, 9.8, 0.95); hedge(-5.4, -1.4, 16.6, 17.2, 0.95); hedge(8.6, 9.2, 16.2, 19.6, 1); hedge(16.2, 20.4, 12.2, 12.8, 0.95); hedge(-7.6, -4.4, 8.6, 9.2, 0.85);
  set('hfountain', 6.6, 12.2, 0, 0, []); solidRound(6.6, 12.2, 1.35, 0, 0.5); solidRound(6.6, 12.2, 0.32, 0.5, 1.7);
  set('hgardentable', 13.6, 15.6, 0, 0, []); solidRound(13.6, 15.6, 0.6, 0, 0.74); for (const [x, z, q] of [[12.4, 15.6, 1], [14.8, 15.6, 3], [13.6, 16.8, 2]]) set('hcane', x, z, q, 0, seat); show('hparasol', 13.6, 15.6);
  set('hswingframe', 18.6, 7.2, 3, 0, [[-1.25, -1.05, -0.65, 0.65, 0, 2.1, { thru: true }], [1.05, 1.25, -0.65, 0.65, 0, 2.1, { thru: true }], [-0.8, 0.8, -0.25, 0.25, 0.3, 0.55]]);
  for (const [x, z, t, s] of [[-6.6, 18.8, 0.4, 1], [18.6, 18.4, 2.1, 1.12], [-19.8, 1.6, 1.1, 1.05], [19.4, -10.8, 0.7, 1]]) post('htree', x, z, 0.26, 3.2, t, { s }); for (const [x, z, t, s] of [[-19.4, 18.6, 0, 1], [11.6, 20.4, 1.4, 1.1], [-7.4, 6.9, 2, 0.8], [20.6, 3.8, 1, 0.95], [-20.4, -14.9, 3, 0.95]]) post('hpalm', x, z, 0.2, 4, t, { s });
  put('tree', 1.8, 20.2, 1.2, { s: 0.85 }); set('hcharpai', 17, 16.4, 1, 0, [[-0.95, 0.95, -0.5, 0.5, 0, 0.45]]);
  // Flower beds with brick edges: along the front wall and either side of the porch.
  const bed = (x0, x1, z0, z1, n = 0) => { slab('hgutka', x0, x1, z0, z1, 0, 0.34, { tint: '#e9d9c8' }); show(`hflowers:${(x1 - x0).toFixed(2)}:${(z1 - z0).toFixed(2)}:${n}`, (x0 + x1) / 2, (z0 + z1) / 2, 0, 0.34); };
  bed(-8.9, -4.9, 21.2, 22.02, 0); bed(-4.5, -2.4, 6.3, 7.1, 1); bed(3.7, 6.3, 6.3, 7.1, 2); bed(13.6, 20.4, 21.2, 22.02, 1); bed(-8.9, -3.2, 3.2, 3.6, 0);
  for (const [x, z, n] of [[-2.05, 3.65, 3], [7.4, 3.65, 1], [10.75, 3.6, 2]]) post(`hpot:${n}`, x, z, 0.2, 0.5, x * 2, { y: z < 6.2 && x < 6.3 ? FL : 0 }); set('hcane', 4.6, 4.2, 0, FL, seat); set('hcane', 5.6, 4.6, 3, FL, seat); show('hboug', -22, 12, Q, 1.1); show('hboug', 22, 9.6, -Q, 1.1); show('hboug', 9.2, 22.02, 2 * Q, 1.1); show('hboug', -13.2, -22.02, 0, 1.1); show('hboug', 11.18, 2.6, Q, 2.6, null, 0.7); show('hstumps', -3.6, 11.2, 0.1); show('hbat', -4.4, 11.6, 0.5, 0.02); show('hfootball', 9.4, 7.6, 0, 0); show('hhose', 7.6, 5.4, 0, 0.012);
  put('barrier', -17.2, 14.6, 0.1); put('bin', -16.6, 21.2, 0.2); put('bin', -9.1, 21.1, 1); put('barrel', -20.8, 21.2, 0.4); put('barrel', -20.1, 21.4, 2); put('barrel', -16.6, 5.2, 1);
  for (const [x, z] of [[-9.9, 13.7], [3.5, 14.2], [16.2, 10.4]]) post('hlamppost', x, z, 0.09, 2.6);

  /* ---------- East side: a raised pool you can wade in ---------- */
  const PX = [15.2, 19.4], PZ = [-5.6, 1.8]; for (const [x0, x1, z0, z1] of [[PX[0], PX[1], PZ[0], PZ[0] + 0.35], [PX[0], PX[1], PZ[1] - 0.35, PZ[1]], [PX[0], PX[0] + 0.35, PZ[0] + 0.35, PZ[1] - 0.35], [PX[1] - 0.35, PX[1], PZ[0] + 0.35, PZ[1] - 0.35]]) slab('hstone', x0, x1, z0, z1, 0, 0.42, { tint: '#d9cdb9' });
  floor('hglaze', PX[0] + 0.3, PX[1] - 0.3, PZ[0] + 0.3, PZ[1] - 0.3, 0.012, { tint: '#8fd0da' }); floor('hdeck', 13, 21.9, -7.2, 3.2, 0.01, { tint: '#c9a27a' });
  for (const z of [-4.2, -1.4]) set('hlounger', 20.85, z, 3, 0, [[-0.35, 0.35, -0.9, 0.9, 0, 0.38]]); show('hparasol', 20.7, -2.8, 0, 0, '#5f9aa3'); put('barrel', 12.6, -3.1, 0.4); post('hpot:3', 13.6, 2.6, 0.2, 0.5, 0); show('hringfloat', 17, -3.4, 0, 0.3);

  /* ---------- Back garden and yard ---------- */
  set('hbbq', 13.4, -10.2, 3, 0, [[-0.5, 0.5, -0.3, 0.3, 0, 0.95]]); plain('hpicnic', 15.6, -11.6, 0, 0, 1.8, 1.5, 0.74); put('barrel', 12.4, -13.6, 0.8); put('barrel', 14.7, -18.4, 0.2); put('barrel', 14.6, -20.9, 2); hedge(-7.2, -3.6, -15.9, -15.3, 0.95); set('hcharpai', 4.6, -13.9, 0, 0.15, [[-0.95, 0.95, -0.5, 0.5, 0, 0.45]]); post('hpot:3', 10.3, -14.5, 0.2, 0.5, 0, { y: 0.15 }); post('hpot:1', 3.6, -12.7, 0.2, 0.5, 0, { y: 0.15 }); set('hcane', 9.6, -13.2, 3, 0.15, seat);
  show('hline:6.6', -14.6, -8.4); post('hpost', -17.9, -8.4, 0.05, 2.1); post('hpost', -11.3, -8.4, 0.05, 2.1); put('barrel', -10.2, -12.6, 0.3); put('barrel', -10.9, -12.9, 1.4); put('box2', -9.75, -6.1, Q); put('bin', -9.8, -7.2, 0.4); post('hmatka', -9.7, -10.6, 0.22, 0.62, 0); plain('hwoodpile', -14.4, -13.2, 0, 0, 2.2, 0.7, 1); set('hwheelbarrow', -20.4, -6.2, 0, 0, [[-0.35, 0.35, -0.6, 0.6, 0, 0.6]]); pileOf('crate2', -18.4, -12.8, 0.1); put('aircon', -9.6, -4.0 - 2.4, Q, { y: 0 });
  bed(-21.8, -18.6, -11.6, -9.4, 3); bed(-12.6, -9.9, -16.1, -14.7, 2); bed(11.4, 12, -11.6, -8.2, 0);
  // In the servant quarter.
  set('hcharpai', 20.9, -18.6, 1, 0, [[-0.95, 0.95, -0.5, 0.5, 0, 0.45]]); plain('ibox-steelshelf', 18.6, -21.7, 0, 0, 1.6, 0.45, 1.9); put('crate1', 16.4, -21.4, 0.2); plain('ibox-sacks', 16.3, -16.6, 2, 0, 0.9, 0.45, 0.5); show('hfanrod', 18.4, -19, 0, 2.7); pic(9, 'x', -21.94, 20.6, 1.6); show('hgardentools', 15.7, -20.9, Q, 0); post('hpot:0', 14.9, -16.3, 0.2, 0.5, 0);
  // Practice: boards on the west side of the back lawn, with lines 10, 20 and 30 metres away.
  target('e', -21.85, -17.4, 1.45, 10); target('e', -21.85, -19, 1.95, 20); target('e', -21.85, -20.6, 1.45, 30); for (const d of [10, 20, 30]) marks.push({ x: -21.85 + d, z: -19, w: 0.12, d: 4.6, y: 0.004 });

  /* ---------- Past the wall ---------- */
  const near = (n, x, z, q, tint) => show(`hneighbour:${n}`, x, z, q * Q, 0, tint);
  near(0, -14, -31, 0, '#eadfcb'); near(1, 2, -32, 0, '#dcc9b4'); near(2, 17, -31, 0, '#e8e2d6'); near(1, -33, -14, 1, '#e6d3b8'); near(0, -33, 3, 1, '#dfe0d8'); near(2, -34, 19, 1, '#e9d9c4'); near(2, 33, -15, 3, '#d9cbb8'); near(0, 33, 2, 3, '#efe3cd'); near(1, 34, 18, 3, '#e3e0d6'); near(2, -26, 41, 2, '#e4d6c0'); near(0, -9, 40, 2, '#dccfbd'); near(1, 7, 41, 2, '#efe6d6'); near(2, 23, 40, 2, '#e1cdb4');
  for (const [x, z, t, s] of [[-25.5, -8, 0, 1.2], [-25.6, 10.5, 1, 1.1], [26, -6, 2, 1.25], [26, 11, 0.5, 1.1], [-5, -26, 1, 1.2], [9.4, -26.4, 3, 1.1], [-19, 35, 1, 1.1], [15, 34.6, 2, 1.2]]) show('htree', x, z, t, 0, null, s); for (const [x, z, s] of [[-24.6, 24, 1.1], [25, 24, 1.15], [-1, 34.2, 1.2], [24.8, -20, 1.1]]) show('hpalm', x, z, x, 0, null, s);
  for (const x of [-27, -8.4, 10.2, 28.8]) show('hpole', x, 23.6, 0, 0.1); show('hpolewires', 0, 23.6, 0, 0.1);

  /* ---------- Where people start and what they find ---------- */
  start([[-20, -16], [-2, -19], [10, -20], [21, -14], [21, -8.4], [14, 4], [21, 15], [10.4, 12], [0, 19.6], [-11, 16], [-20, 12], [-20, -3.6], [7, -6], [-13, -1.6]]);
  gun('rocket', 18.4, -18.6, 0.016); gun('sniper', 0, -10, RF); gun('flame', -4, -6.3, FL); gun('shotgun', 4.2, 0.9, FL); gun('shotgun', -19, 7, 0.012); gun('smg', 1.2, 8.6, 0); gun('smg', 6, 0.6, F1); gun('smg', -15, -11, 0.013);
  more('health', [[10, -10.4, FL], [-7, -9.6, F1], [20.4, 10.6, 0], [-20, -1, 0], [13.4, -20.6, 0], [-14, -2.4, GR]]); more('ammo', [[3.6, 4.6, FL], [-7, 1.6, FL], [8.6, -13.6, 0.15], [-15.4, -18, 0], [0, -9.6, F1], [9, -8.4, F1], [12, 18.6, 0], [-6, -3.2, RF]]); more('boots', [[-3, 14, 0], [-4, -5, F1]]);
  tidy();
  return { stage: { x: 0.6, y: 0, z: 12.6 }, board: { x: -12.5, y: 5.57, z: -4.4, w: 5 }, air: { sun: '#ffeed2', power: 3.7, fog: ['#c3cdd3', 50, 230], fill: 0.98, sky: 1.05, exposure: 1.1 } };

  function pileOf(m, x, z, t) { const y = put(m, x, z, t); put(m, x + 0.04, z, t + 0.06, { y }); }
  /** Joins boxes that make one bigger box, and drops those inside another: the fewer there are, the quicker every step and shot. */
  function tidy() {
    const E = 0.03, own = (s) => s.kind === 'box' && Object.keys(s).every((k) => /^(kind|[xyz][01]|thru)$/.test(k)), axes = ['x', 'y', 'z'];
    for (let again = true; again;) {
      again = false; for (let i = 0; i < solids.length; i++) for (let j = solids.length - 1; j >= 0; j--) {
        const a = solids[i], b = solids[j]; if (i === j || !a || !own(a) || !own(b) || Boolean(a.thru) !== Boolean(b.thru)) continue;
        const same = axes.filter((k) => Math.abs(a[`${k}0`] - b[`${k}0`]) < E && Math.abs(a[`${k}1`] - b[`${k}1`]) < E), within = axes.every((k) => b[`${k}0`] > a[`${k}0`] - E && b[`${k}1`] < a[`${k}1`] + E), on = axes.find((k) => !same.includes(k));
        if (!within && !(same.length === 2 && a[`${on}0`] <= b[`${on}1`] + E && b[`${on}0`] <= a[`${on}1`] + E)) continue;
        for (const k of axes) { a[`${k}0`] = Math.min(a[`${k}0`], b[`${k}0`]); a[`${k}1`] = Math.max(a[`${k}1`], b[`${k}1`]); } solids.splice(j, 1); if (j < i) i--; again = true;
      }
    }
  }
}
