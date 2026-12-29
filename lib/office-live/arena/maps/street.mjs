// The back street: a road, a walk-in garage with stairs to its roof, two blocks and the yards behind.
export function street({ KERB, ROOF, Q, box, slab, ramp, wall, edge, block, fence, put, pile, ladder, target, gun, more, start, solids, slabs, floors, marks, rooms, ground }) {
  ground((x, z) => (z < 0 || z > 6.5 ? KERB : 0));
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

  rooms.push({ x0: G.x0 + 0.1, x1: G.x1 - 0.1, z0: G.z0 + 0.1, z1: G.z1 - 0.1, y0: 0, y1: 3.05, low: 0.2, doors: [[-8.5, -3, 1.5], [-1, -3, 0.8], [-1, -12, 0.8]] });

  /* Two solid blocks: flats across the alley, a workshop over the road. */
  block('a', 6, 12, -12, -3, { s: ['win2 door2', 'win2 win2', 'win3 win3'], e: ['win door win', 'win win1 win', 'win3 win1 win3'], n: ['door win2', 'win1 win2', 'win1 win3'], w: ['win wall win', 'win win1 win', 'win3 win1 win3'] });
  block('f', -15, -6, 9, 15, { s: ['win2 door win2', 'win2 win win2'], e: ['garage', 'win4 win4'], n: ['win2 door2 win2', 'win2 win2 win2'], w: ['win win', 'win win'] }, true);
  ladder('w', -15, 10.5, KERB, 6.05); ladder('n', -9.4, 9, KERB, 6.05); ladder('n', -4.6, -12, KERB, ROOF);

  /* ---------- Objects ---------- */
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
  fence(0.4, 9.6, 'x', 3); fence(8.9, 9.6, 'x', 3); fence(0.4, 9.6, 'z', 2); fence(0.4, 16.1, 'z', 3); fence(14.9, 9.6, 'z', 3);
  pile('crate3', 4, 12.4, 0, 2); put('crate3', 4.2, 13.1, 0.1); pile('crate3', 10.6, 13.6, Q, 3); pile('crate3', 11.2, 13.6, Q, 2); put('crate3', 11.8, 13.6, Q); put('barrier', 7.4, 16.6, 0.04); put('barrier', 2.6, 18.2, Q); for (const [x, z] of [[13.4, 11.2], [13.9, 11.6], [13.6, 18.9], [6.2, 20.6]]) put('barrel', x, z, x); put('barrel2', 13, 18.6); put('crate2', 8.4, 20.2, Q); put('crate2', 8.4, 20.2, Q + 0.1, { y: KERB + 0.46 });
  // West yard over the road.
  put('barrier', -18.4, 12.6, 0.1); pile('crate3', -19.6, 17.6, 0, 2); put('crate3', -18.2, 17.5, 0.08); put('bin', -14.4, 15.5, 0); put('bin', -13.6, 15.5, 0.1); put('bag', -12.8, 15.5, 1); put('barrier', -9.4, 18.6, 0); put('barrier', -4, 12.8, Q); put('box1', -5.6, 9.6, Q); pile('crate2', -3.4, 18.4, 0, 2);
  // Fixed to the walls.
  put('fire-escape', 13, -7.5, Q, { y: 3.05 }); for (const [x, y, z, t] of [[-5.5, 2.2, -2.98, 0], [12.02, 2.2, -10.4, Q], [-8, 2.2, 15.02, 0]]) put('walllamp', x, z, t, { y }); for (const [x, y, z, t] of [[0.1, 2.6, -2.98, 0], [6.3, 2.75, -2.98, 0], [-6.4, 2.7, 8.98, Math.PI]]) put('camera', x, z, t, { y });
  // The shooting range along the north side: boards on the west wall, with lines 10, 20 and 30 metres away.
  target('e', -22.2, -17.3, 1.45, 10); target('e', -22.2, -18.9, 1.95, 20); target('e', -22.2, -20.5, 1.45, 30);
  for (const d of [10, 20, 30]) marks.push({ x: -22.2 + d, z: -18.9, w: 0.12, d: 4.6, y: KERB });
  // The score board on the garage roof.
  slab('plate', -8.9, -3.1, -11.6, -11.34, 3.75, 7.25); for (const x of [-8.2, -3.8]) slab('plate', x - 0.07, x + 0.07, -11.55, -11.41, ROOF, 3.75);

  /* ---------- Where people start and what they find ---------- */
  start([[-20, -19.5], [-3, -19], [8, -20.4], [20.4, -19.8], [20.6, -5], [-20.6, -1.6], [20.8, 5.4], [-20.8, 5.6], [-20.6, 20.4], [-3, 21], [12, 20.6], [20.6, 19.6], [4.4, -14], [-7, 20.6]]);
  gun('rocket', 7.4, 14.2); gun('sniper', -5.8, -10, ROOF); gun('flame', 15.4, -9.6); gun('shotgun', -5, -5); gun('shotgun', -4.4, 10.6); gun('smg', 6.6, -1.4); gun('smg', -17.2, 9.8); gun('smg', 10.8, -14.6);
  more('boots', [[-19.6, -14.4], [12.4, 8.6]]);
  more('health', [[-6.4, -9.4], [16.4, -10.4], [-19, -10.6], [10.6, 18.4], [-10.6, 16.6], [-2, -7.6, ROOF]]); more('ammo', [[3.4, -8.2], [2, 3.4], [-13, 6.0], [17, 9.4], [-6, -14.2], [4.2, 16.4], [-19.4, 14.6], [18.4, -9]]);
  return { stage: { x: 2.6, y: 0, z: 2.2 }, board: { x: -6, y: 5.5, z: -11.33, w: 5.5 } };
}
