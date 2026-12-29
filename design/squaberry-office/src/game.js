// Laser tag, two against two. Everyone else is simulated. No blood, no falling over: a hit just means a short time-out.
import * as THREE from 'three';
import { ARENA } from './world.js';
import { RADIUS } from './nav.js';
import { play } from './sound.js';

const SPEED = 4.6, BOLT = 17, ROUND = 60, OUT = 1.7;
const COLORS = ['#8fb0ff', '#ff9ed2'];

export function createGame({ scene, world, still, onHud, onCount, onEnd }) {
  const bolts = [], puffs = [], geo = new THREE.CapsuleGeometry(0.07, 0.55, 3, 8); geo.rotateX(Math.PI / 2);
  const mats = COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false })), glow = COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false }));
  for (let i = 0; i < 40; i++) { const g = new THREE.Group(), a = new THREE.Mesh(geo, mats[0]), b = new THREE.Mesh(geo, glow[0]); b.scale.set(3, 3, 1.35); g.add(a, b); g.visible = false; scene.add(g); bolts.push({ g, a, b, on: false }); }
  const pg = new THREE.IcosahedronGeometry(0.3, 1); for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.visible = false; scene.add(m); puffs.push({ m, t: 0 }); }
  const A = ARENA, S = { on: false, phase: 'off', score: [0, 0], left: ROUND, fighters: [] };
  const homeX = (team, i) => A.cx + (team ? 1 : -1) * (9.6 - (i % 2) * 0.6), homeZ = (i) => (i % 2 ? 2.6 : -2.6);

  const solidAt = (x, z, pad = 0.05) => world.covers.some((b) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);
  const clearShot = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.3); for (let i = 1; i < n; i++) if (solidAt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false; return true; };
  function confine(f) {
    const p = f.av.pos; for (let k = 0; k < 2; k++) for (const b of world.covers) { const nx = Math.max(b.x0, Math.min(p.x, b.x1)), nz = Math.max(b.z0, Math.min(p.z, b.z1)), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz); if (d < RADIUS) { if (d > 1e-5) { p.x = nx + (dx / d) * RADIUS; p.z = nz + (dz / d) * RADIUS; } else p.x += f.team ? 0.5 : -0.5; } }
    const lo = f.team ? A.cx + 0.45 : A.x0 + 0.5, hi = f.team ? A.x1 - 0.5 : A.cx - 0.45; p.x = Math.max(lo, Math.min(hi, p.x)); p.z = Math.max(A.z0 + 0.5, Math.min(A.z1 - 0.5, p.z));
  }
  function fire(f, dx, dz) {
    const b = bolts.find((x) => !x.on); if (!b || f.cool > 0 || f.out > 0) return; const d = Math.hypot(dx, dz) || 1;
    b.on = true; b.team = f.team; b.by = f; b.vx = (dx / d) * BOLT; b.vz = (dz / d) * BOLT; b.life = 1.6; b.a.material = mats[f.team]; b.b.material = glow[f.team];
    b.g.position.set(f.av.pos.x + (dx / d) * 0.5, 0.82, f.av.pos.z + (dz / d) * 0.5); b.g.rotation.y = Math.atan2(dx, dz); b.g.visible = true; f.cool = f.me ? 0.34 : 0.5; f.look = 0.4; f.rot = Math.atan2(dx, dz); play.laser(f.me);
  }
  function puff(x, z, team, big) { const p = puffs.find((q) => q.t <= 0); if (!p || still()) return; p.t = p.d = big ? 0.5 : 0.22; p.big = big; p.m.material.color.set(COLORS[team]); p.m.position.set(x, 0.85, z); p.m.visible = true; }
  const foes = (f) => S.fighters.filter((o) => o.team !== f.team && o.out <= 0).sort((a, b) => dist(f, a) - dist(f, b));
  const dist = (a, b) => Math.hypot(a.av.pos.x - b.av.pos.x, a.av.pos.z - b.av.pos.z);
  function reset(f, i) { f.av.pos.set(homeX(f.team, i), 0.06, homeZ(i)); f.av.root.rotation.y = f.team ? -Math.PI / 2 : Math.PI / 2; f.rot = f.av.root.rotation.y; f.out = 0; f.cool = 0; f.look = 0; f.next = 0.8 + Math.random(); f.goal = null; f.av.shield.visible = false; }

  return Object.assign(S, {
    start(me, team) {
      const [mate, a, b] = team; S.on = true; S.phase = 'count'; S.count = 3.4; S.last = 4; S.score = [0, 0]; S.left = ROUND;
      S.fighters = [{ av: me, team: 0, me: true, i: 0, name: 'You' }, { av: mate.av, team: 0, i: 1, name: mate.p.first }, { av: a.av, team: 1, i: 0, name: a.p.first }, { av: b.av, team: 1, i: 1, name: b.p.first }];
      for (const f of S.fighters) { reset(f, f.i); f.av.sitting = false; f.av.aim = true; f.av.blaster.visible = true; f.av.mug.visible = false; f.av.shield.material.color.set(COLORS[f.team]); f.speed = 0; }
      onHud(S);
    },
    stop() { S.on = false; S.phase = 'off'; for (const f of S.fighters) { f.av.aim = false; f.av.blaster.visible = false; f.av.shield.visible = false; } S.fighters = []; for (const b of bolts) { b.on = false; b.g.visible = false; } for (const p of puffs) { p.t = 0; p.m.visible = false; } },
    /** input: {x, z} movement in world space, fire: bool, aim: {x, z} | null */
    update(dt, input) {
      if (S.phase === 'count') { S.count -= dt; const n = Math.ceil(S.count - 0.4); if (n !== S.last) { S.last = n; onCount(n); play.count(n <= 0); } if (S.count <= 0.4) { S.phase = 'play'; } }
      if (S.phase === 'play') { S.left -= dt; if (S.left <= 0) { S.left = 0; S.phase = 'done'; onEnd(S); } }
      const live = S.phase === 'play';
      for (const f of S.fighters) {
        f.cool -= dt; f.look -= dt; let vx = 0, vz = 0;
        if (f.out > 0) { f.out -= dt; f.av.shield.visible = true; if (f.out <= 0) f.av.shield.visible = false; } else if (live && f.me) {
          const sp = SPEED * (input.run ? 1.45 : 1); vx = input.x * sp; vz = input.z * sp;
          if (input.fire && f.cool <= 0) { if (input.aim) fire(f, input.aim.x - f.av.pos.x, input.aim.z - f.av.pos.z); else { const t = foes(f), o = t.find((q) => clearShot(f.av.pos, q.av.pos)) || t[0]; o ? fire(f, o.av.pos.x - f.av.pos.x, o.av.pos.z - f.av.pos.z) : fire(f, 1, 0); } }
        } else if (live) {
          f.next -= dt; if (!f.goal || Math.hypot(f.goal.x - f.av.pos.x, f.goal.z - f.av.pos.z) < 0.4 || (f.think -= dt) < 0) { f.goal = { x: A.cx + (f.team ? 1 : -1) * (1 + Math.random() * 9), z: A.z0 + 1 + Math.random() * 12 }; f.think = 1.4 + Math.random() * 1.6; }
          const dx = f.goal.x - f.av.pos.x, dz = f.goal.z - f.av.pos.z, d = Math.hypot(dx, dz) || 1; vx = (dx / d) * 2.9; vz = (dz / d) * 2.9;
          if (f.next <= 0) { const o = foes(f)[(Math.random() * 1.4) | 0] || foes(f)[0]; if (o && (clearShot(f.av.pos, o.av.pos) || Math.random() < 0.25)) { const a = Math.atan2(o.av.pos.x - f.av.pos.x, o.av.pos.z - f.av.pos.z) + (Math.random() - 0.5) * 0.34; fire(f, Math.sin(a), Math.cos(a)); } f.next = 0.9 + Math.random() * 1.1; }
        }
        f.av.pos.x += vx * dt; f.av.pos.z += vz * dt; confine(f); f.speed = Math.hypot(vx, vz);
        if (f.look <= 0 && f.speed > 0.3) f.rot = Math.atan2(vx, vz); f.av.face(f.rot, dt, 18); f.av.update(dt, f.speed, still());
      }
      for (const b of bolts) {
        if (!b.on) continue; const steps = Math.max(1, Math.ceil((BOLT * dt) / 0.25)); b.life -= dt;
        for (let s = 0; s < steps && b.on; s++) {
          b.g.position.x += (b.vx * dt) / steps; b.g.position.z += (b.vz * dt) / steps; const { x, z } = b.g.position;
          if (b.life <= 0 || x < A.x0 || x > A.x1 || z < A.z0 || z > A.z1 || solidAt(x, z, 0)) { b.on = false; puff(x, z, b.team); break; }
          const o = live && S.fighters.find((q) => q.team !== b.team && q.out <= 0 && q.av.lift < 0.62 && Math.hypot(q.av.pos.x - x, q.av.pos.z - z) < 0.46);
          if (o) { b.on = false; o.out = OUT; S.score[b.team]++; puff(x, z, b.team, true); play.tag(b.team === 0); onHud(S, `${b.by.name} tagged ${o.name === 'You' ? 'you' : o.name}`); }
        }
        if (!b.on) b.g.visible = false;
      }
      for (const p of puffs) if (p.t > 0) { p.t -= dt; const k = 1 - p.t / p.d; p.m.scale.setScalar((p.big ? 1 : 0.5) + k * (p.big ? 3 : 1)); p.m.material.opacity = 0.7 * (1 - k); if (p.t <= 0) p.m.visible = false; }
      if (live) onHud(S);
    },
  });
}
