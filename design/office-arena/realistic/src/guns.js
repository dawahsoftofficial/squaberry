// The five guns and how they behave.
// dmg per pellet; spread and aimed in radians; gap = seconds between shots; near/far = where damage starts and stops
// falling, down to `low`; spare = ammo you get with it (the pistol never runs out); kick = how far the view jumps.
export const GUNS = {
  pistol: { slot: 1, name: 'Pistol', dmg: 20, pellets: 1, spread: 0.016, aimed: 0.004, gap: 0.21, mag: 12, spare: Infinity, reload: 1.1, zoom: 1.35, near: 16, far: 38, low: 0.5, kick: 0.014, best: [6, 20], rank: 0, color: '#b3a8ff' },
  shotgun: { slot: 2, name: 'Shotgun', dmg: 12, pellets: 8, spread: 0.075, aimed: 0.05, gap: 0.85, mag: 6, spare: 12, reload: 1.9, zoom: 1.2, near: 6, far: 18, low: 0.15, kick: 0.05, best: [2, 8], rank: 2, color: '#f58a3d' },
  smg: { slot: 3, name: 'Machine gun', dmg: 11, pellets: 1, spread: 0.03, aimed: 0.013, gap: 0.085, auto: true, mag: 32, spare: 64, reload: 1.8, zoom: 1.5, near: 14, far: 34, low: 0.45, kick: 0.008, best: [4, 18], rank: 2, color: '#3d72f5' },
  sniper: { slot: 4, name: 'Sniper', dmg: 85, pellets: 1, spread: 0.07, aimed: 0, gap: 1.2, mag: 5, spare: 10, reload: 2.3, zoom: 4.5, near: 99, far: 100, low: 1, kick: 0.045, best: [16, 60], rank: 3, color: '#58c49a' },
  rocket: { slot: 5, name: 'Rocket launcher', dmg: 105, pellets: 0, splash: 4.6, speed: 26, spread: 0.012, aimed: 0.003, gap: 0.9, mag: 1, spare: 4, reload: 1.5, zoom: 1.5, near: 99, far: 100, low: 1, kick: 0.05, best: [8, 26], rank: 4, color: '#d4479c' },
};
export const ORDER = Object.keys(GUNS);
