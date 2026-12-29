// The Squaberry Office's fixed plan, shared by the 3D page (app/admin/(office)) and the live service
// (scripts/office-live.mjs), so both agree on which room a spot belongs to. Units are roughly metres;
// +z is the front of the building.

export const BUILDING = { x0: -14, x1: 14, z0: -8.5, z1: 8.5 };
export const START = { x: -2.5, z: 13.2 };
export const RADIUS = 0.34;

const room = (n, x0, z0, z1, accent, treat) => {
  const cx = x0 + 2.7;
  return {
    id: `r${n}`, number: n, x0, x1: x0 + 7, z0, z1, accent, treat,
    seat: { x: cx, z: z0 + 2.02, rot: 0, stand: { x: cx - 1.55, z: z0 + 1.8 } },
    visit: { x: cx + 0.1, z: z0 + 5.05, rot: Math.PI },
  };
};
/** Five offices. Who has which one is in the office_people table. */
export const ROOMS = [
  room(1, -14, -8.5, -2, '#b3a8ff', 'globe'),
  room(2, -7, -8.5, -2, '#ffb38a', 'trophy'),
  room(3, 0, -8.5, -2, '#9fe6b8', 'football'),
  room(4, 7, -8.5, -2, '#8fd3e8', 'servers'),
  room(5, -14, 1.5, 8.5, '#f5a8d4', 'arcade'),
];
export const MEETING = { id: 'meeting', x0: 2, x1: 14, z0: 1.5, z1: 8.5, visit: { x: 4, z: 3.4, rot: 0 } };
export const HALL = { x: -2.5, z: 0 };

/** The reception desk in the lobby. The receptionist hears whoever stands within `reach` of it. */
export const DESK = { x: -2.5, z: 2.6, person: { x: -2.5, z: 1.78, rot: 0 }, visit: { x: -2.5, z: 3.75, rot: Math.PI }, reach: 4 };
export const atDesk = (x, z) => z > 1.5 && spaceAt(x, z) === 'hall' && Math.hypot(x - DESK.x, z - DESK.z) < DESK.reach;

/** Laser Yard: blue plays on the left half, pink on the right. */
export const ARENA = { x0: 19, x1: 41, z0: -7, z1: 7, cx: 30 };
export const COVERS = [[2.9, -3.7, 0.9, 1.9], [2.9, 3.7, 0.9, 1.9], [5.6, 0, 1.3, 1.3], [8, -4.6, 1.2, 0.9], [8, 4.6, 1.2, 0.9]]
  .flatMap(([dx, dz, w, d]) => [-1, 1].map((side) => {
    const x = ARENA.cx + dx * side;
    return { x, z: dz, w, d, side, x0: x - w / 2, x1: x + w / 2, z0: dz - d / 2, z1: dz + d / 2 };
  }));

/** Which part of the office a spot is in: r1 to r5, meeting, hall, arena or outside. */
export function spaceAt(x, z) {
  if (x > ARENA.x0 && x < ARENA.x1 && z > ARENA.z0 && z < ARENA.z1) return 'arena';
  if (x < BUILDING.x0 || x > BUILDING.x1 || z < BUILDING.z0 || z > BUILDING.z1) return 'outside';
  if (z < -2) return ROOMS[Math.min(3, Math.floor((x + 14) / 7))].id;
  if (z > 1.5 && x < -7) return 'r5';
  if (z > 1.5 && x > 2) return 'meeting';
  return 'hall';
}
export const isRoom = (space) => /^r[1-5]$/.test(space);

export const SKINS = ['#f0c9a4', '#d9a577', '#b57f53', '#8a5a3a', '#5c3a26'];
export const TOPS = [
  { name: 'Violet', hex: '#7c55f7' }, { name: 'Blue', hex: '#3d72f5' }, { name: 'Pink', hex: '#d4479c' },
  { name: 'Orange', hex: '#f58a3d' }, { name: 'Mint', hex: '#58c49a' }, { name: 'Cream', hex: '#f4efe2' },
];
export const HATS = [
  { id: 'hair', name: 'Hair' }, { id: 'cap', name: 'Cap' }, { id: 'beanie', name: 'Beanie' }, { id: 'headphones', name: 'Headphones' },
];
export const DEFAULT_LOOK = { skin: 1, top: 0, hat: 'hair' };
/** Any value into a valid look. */
export function cleanLook(value) {
  const pick = (n, max, fallback) => (Number.isInteger(n) && n >= 0 && n < max ? n : fallback);
  return {
    skin: pick(value?.skin, SKINS.length, DEFAULT_LOOK.skin),
    top: pick(value?.top, TOPS.length, DEFAULT_LOOK.top),
    hat: HATS.some((hat) => hat.id === value?.hat) ? value.hat : DEFAULT_LOOK.hat,
  };
}
