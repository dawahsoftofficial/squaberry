// What you can fight with. Everyone always has the knife, and carries one gun at a time.
// dmg per pellet; spread and aimed in radians; gap = seconds between shots; near/far = where damage starts and stops
// falling, down to `low`; spare = ammo you get with it (the pistol never runs out); kick = how far each shot pushes
// your aim up, side = how far it may push it sideways.
export const GUNS = {
  pistol: { name: 'Pistol', dmg: 20, pellets: 1, spread: 0.009, aimed: 0.002, gap: 0.21, mag: 12, spare: Infinity, reload: 1.1, zoom: 1.35, near: 16, far: 38, low: 0.5, kick: 0.011, side: 0.004, best: [6, 20], rank: 0, color: '#b3a8ff' },
  shotgun: { name: 'Shotgun', dmg: 12, pellets: 8, spread: 0.07, aimed: 0.045, gap: 0.85, mag: 6, spare: 12, reload: 1.9, zoom: 1.2, near: 6, far: 18, low: 0.15, kick: 0.046, side: 0.01, best: [2, 8], rank: 2, color: '#f58a3d' },
  smg: { name: 'Machine gun', dmg: 11, pellets: 1, spread: 0.02, aimed: 0.005, gap: 0.085, auto: true, mag: 32, spare: 64, reload: 1.8, zoom: 1.5, near: 14, far: 34, low: 0.45, kick: 0.0075, side: 0.0045, best: [4, 18], rank: 2, color: '#3d72f5' },
  sniper: { name: 'Sniper', dmg: 85, pellets: 1, spread: 0.055, aimed: 0, gap: 1.2, mag: 5, spare: 10, reload: 2.3, zoom: 4.5, near: 99, far: 100, low: 1, kick: 0.036, side: 0.006, best: [16, 60], rank: 3, color: '#58c49a' },
  // One rocket at a time, as many as you like, but each takes `wait` seconds to get ready, even with the knife out.
  rocket: { name: 'Rocket launcher', pellets: 0, rocket: true, speed: 18, spread: 0, aimed: 0, gap: 0.9, mag: 1, spare: Infinity, wait: 7, zoom: 1.35, kick: 0.05, side: 0.008, best: [9, 26], rank: 4, color: '#d4479c' },
  // Short, wide, sets people alight. mag is fuel.
  flame: { name: 'Flamethrower', dmg: 5.5, pellets: 0, flame: true, reach: 8, spread: 0.02, aimed: 0.02, gap: 0.07, auto: true, mag: 90, spare: 90, reload: 2.2, zoom: 1.1, near: 4, far: 8, low: 0.5, kick: 0, side: 0, best: [1.5, 6], rank: 2.5, color: '#ff8a3d' },
  knife: { name: 'Combat knife', dmg: 55, behind: 110, pellets: 0, melee: true, reach: 2.1, spread: 0, aimed: 0, gap: 0.5, mag: 1, spare: Infinity, zoom: 1, near: 9, far: 10, low: 1, kick: 0, side: 0, best: [0, 1.6], rank: -1, color: '#fffffd' },
};
export const ORDER = Object.keys(GUNS);
/** Rockets fall as they fly, so aim above what you want to hit. */
export const DROP = 7;
/** What a blast does: everyone within `sure` metres is out, then it fades to `low` at `splash`. */
export const BLAST = { rocket: { splash: 6.2, sure: 3, dmg: 140, low: 28 }, barrel: { splash: 5.2, sure: 2.2, dmg: 125, low: 22 } };
/** What the list of who got whom calls it. */
export const causeName = (k) => GUNS[k]?.name ?? 'Red barrel';
/** How far up to aim, in radians, for a rocket to land `flat` metres away and `up` metres higher; null if it's too far. */
export function lob(flat, up = 0) { const v = GUNS.rocket.speed, v2 = v * v, d = v2 * v2 - DROP * (DROP * flat * flat + 2 * up * v2); return d < 0 ? null : Math.atan2(v2 - Math.sqrt(d), DROP * Math.max(0.1, flat)); }
