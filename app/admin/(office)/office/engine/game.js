// Draws laser tag. The game itself (bolts, hits, score, bots) runs in lib/office-live/laser.mjs on the live
// service; here everyone but you follows what it sends, and you move straight away.
import * as THREE from 'three';
import { ARENA } from '@/lib/office-live/layout.mjs';
import { BOLT, BOLT_LIFE, clearShot, confine, COOL, RUN, solidAt, SPEED } from '@/lib/office-live/laser.mjs';
import { play } from './sound.js';

const COLORS = ['#8fb0ff', '#ff9ed2'];

/** `avatarFor(fighter)` gives the avatar to use for one of the four; `send` passes a message to the service. */
export function createGame({ scene, still, send, avatarFor, onHud, onCount, onEnd }) {
  const bolts = [], puffs = [], geo = new THREE.CapsuleGeometry(0.07, 0.55, 3, 8); geo.rotateX(Math.PI / 2);
  const mats = COLORS.map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const glow = COLORS.map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false }));
  for (let i = 0; i < 40; i++) { const g = new THREE.Group(), a = new THREE.Mesh(geo, mats[0]), b = new THREE.Mesh(geo, glow[0]); b.scale.set(3, 3, 1.35); g.add(a, b); g.visible = false; scene.add(g); bolts.push({ g, a, b, on: false }); }
  const ball = new THREE.IcosahedronGeometry(0.3, 1);
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.visible = false; scene.add(m); puffs.push({ m, t: 0 }); }
  const S = { on: false, phase: 'off', score: [0, 0], left: 0, fighters: [], me: null }; let last = 9, sent = 0, cool = 0;

  const find = (id) => S.fighters.find((f) => f.id === id);
  function puff(x, z, team, big) { const p = puffs.find((q) => q.t <= 0); if (!p || still()) return; p.t = p.d = big ? 0.5 : 0.22; p.big = big; p.m.material.color.set(COLORS[team]); p.m.position.set(x, 0.85, z); p.m.visible = true; }
  function endBolt(b, big) { puff(b.g.position.x, b.g.position.z, b.team, big); b.on = b.g.visible = false; }
  function dress(f, on) { const { av } = f; av.aim = on; av.blaster.visible = on; av.shield.visible = false; if (on) { av.sitting = false; av.mug.visible = false; av.shield.material.color.set(COLORS[f.team]); } }
  function spot(f, { x, z, r }) { f.av.pos.set(x, 0.06, z); f.av.root.rotation.y = f.rot = r; f.to = { x, z }; }
  function setPhase(phase) {
    if (phase === S.phase) return; S.phase = phase;
    if (phase === 'count') last = 9;
    if (phase === 'play') { onCount(0); play.count(true); }
    if (phase === 'done') onEnd(S);
  }

  return Object.assign(S, {
    /** Who is playing. `m.reset` says whose place on screen should jump: everyone's, one person's or nobody's. */
    team(m, myId) {
      const before = S.fighters; S.on = true; S.score = m.score; S.left = m.left;
      S.fighters = m.team.map((t) => {
        const old = before.find((f) => f.id === t.id), f = old ?? { id: t.id, bot: t.bot, speed: 0, look: 0, out: false };
        f.name = t.name; f.team = t.team; f.me = t.id === myId; f.av = old?.av ?? avatarFor(t); dress(f, true);
        if (!old || m.reset === 'all' || m.reset === t.id) spot(f, t);
        return f;
      });
      for (const f of before) if (!S.fighters.includes(f)) { dress(f, false); if (f.bot) avatarFor(f, true); }
      S.me = S.fighters.find((f) => f.me); setPhase(m.phase); onHud(S);
    },
    snapshot(m) {
      S.left = m.left; S.score = m.score;
      for (const [id, x, z, r, lift, out] of m.f) {
        const f = find(id); if (!f) continue; f.out = Boolean(out); f.av.shield.visible = f.out;
        if (f.me) { if (Math.hypot(x - f.av.pos.x, z - f.av.pos.z) > 2.5) spot(f, { x, z, r }); continue; }
        f.to = { x, z }; f.rot = r; if (lift > 0.05 && !f.av.lift) f.av.jump();
      }
      if (m.phase === 'count') { const n = Math.ceil(m.left - 0.4); if (n !== last && n > 0) { last = n; onCount(n); play.count(false); } }
      setPhase(m.phase); onHud(S);
    },
    bolt(m) {
      const b = bolts.find((q) => !q.on), f = find(m.by); if (!b) return;
      Object.assign(b, { on: true, n: m.n, team: m.team, vx: m.dx * BOLT, vz: m.dz * BOLT, life: BOLT_LIFE }); b.a.material = mats[m.team]; b.b.material = glow[m.team];
      b.g.position.set(m.x, 0.82, m.z); b.g.rotation.y = Math.atan2(m.dx, m.dz); b.g.visible = true;
      if (f) { f.look = 0.4; f.rot = b.g.rotation.y; } play.laser(Boolean(f?.me));
    },
    hit(m) {
      const b = bolts.find((q) => q.on && q.n === m.n), by = find(m.by), to = find(m.to); if (b) endBolt(b, false); puff(m.x, m.z, m.team, true);
      if (to) { to.out = true; to.av.shield.visible = true; } S.score = m.score; play.tag(m.team === S.me?.team);
      onHud(S, `${by?.me ? 'You' : by?.name ?? 'Someone'} tagged ${to?.me ? 'you' : to?.name ?? 'someone'}`);
    },
    stop() {
      for (const f of S.fighters) { dress(f, false); if (f.bot) avatarFor(f, true); }
      S.fighters = []; S.me = null; S.on = false; S.phase = 'off'; onCount(-1);
      for (const b of bolts) b.on = b.g.visible = false; for (const p of puffs) { p.t = 0; p.m.visible = false; }
    },
    /** input: { x, z } the way to go, run, fire, aim: { x, z } | null */
    update(dt, input) {
      const live = S.phase === 'play', me = S.me; cool -= dt;
      for (const f of S.fighters) {
        const { pos } = f.av; f.look -= dt;
        if (f.me) {
          const sp = live && !f.out ? SPEED * (input.run ? RUN : 1) : 0; pos.x += input.x * sp * dt; pos.z += input.z * sp * dt; confine(pos, f.team);
          f.speed = Math.hypot(input.x, input.z) * sp; if (f.look <= 0 && f.speed > 0.3) f.rot = Math.atan2(input.x, input.z);
        } else {
          const dx = f.to.x - pos.x, dz = f.to.z - pos.z, d = Math.hypot(dx, dz), k = d > 3 ? 1 : 1 - Math.exp(-dt * 14); pos.x += dx * k; pos.z += dz * k; f.speed = Math.min(6, (d * k) / dt);
        }
        f.av.face(f.rot, dt, 18); f.av.update(dt, f.speed, still());
      }
      if (me && live) {
        const { pos } = me.av; if ((sent -= dt) <= 0) { sent = 0.06; send({ t: 'gm', x: pos.x, z: pos.z, r: me.rot, l: me.av.lift }); }
        if (input.fire && cool <= 0 && !me.out) {
          let aim = input.aim;
          if (!aim) { const away = (f) => Math.hypot(f.av.pos.x - pos.x, f.av.pos.z - pos.z), foes = S.fighters.filter((f) => f.team !== me.team && !f.out).sort((a, b) => away(a) - away(b)); aim = (foes.find((f) => clearShot(pos, f.av.pos)) ?? foes[0])?.av.pos ?? { x: ARENA.cx + (ARENA.cx - pos.x), z: pos.z }; }
          cool = COOL; send({ t: 'gf', dx: aim.x - pos.x, dz: aim.z - pos.z });
        }
      }
      for (const b of bolts) {
        if (!b.on) continue; const steps = Math.max(1, Math.ceil((BOLT * dt) / 0.25)), at = b.g.position; b.life -= dt;
        for (let s = 0; s < steps && b.on; s++) { at.x += (b.vx * dt) / steps; at.z += (b.vz * dt) / steps; if (b.life <= 0 || at.x < ARENA.x0 || at.x > ARENA.x1 || at.z < ARENA.z0 || at.z > ARENA.z1 || solidAt(at.x, at.z, 0)) endBolt(b, false); }
      }
      for (const p of puffs) if (p.t > 0) { p.t -= dt; const k = 1 - p.t / p.d; p.m.scale.setScalar((p.big ? 1 : 0.5) + k * (p.big ? 3 : 1)); p.m.material.opacity = 0.7 * (1 - k); if (p.t <= 0) p.m.visible = false; }
    },
  });
}
