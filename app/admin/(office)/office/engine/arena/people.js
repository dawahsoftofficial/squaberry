// Real people: scanned-looking bodies moved by recorded movement, with arms that reach for whatever gun they hold.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { material, model } from './assets.js';
import { gunModel, HOLD } from './guns-view.js';
import { LOOKS } from '@/lib/office-live/arena/data.mjs';

const B = (n) => `Bip01_${n}`, UP = new THREE.Vector3(0, 1, 0), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vd = new THREE.Vector3(), ve = new THREE.Vector3(), vf = new THREE.Vector3(), vg = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ma = new THREE.Matrix4(), pole = new THREE.Vector3(), fw = new THREE.Vector3(), up = new THREE.Vector3(), rt = new THREE.Vector3(), tr = new THREE.Vector3(), tl = new THREE.Vector3();
const sources = {}; let clips = {}, SPEED = {};
// How many recorded frames apart the kept frames are, so every movement plays at its real speed.
const STEP = { idle: 2, walk: 1, jog: 1, sprint: 1, low: 2, sneak: 1, air: 2, fall: 1, dance: 1, cheer: 2, clap: 2 };

export async function loadPeople() {
  const [moves, ...all] = await Promise.all([model('moves'), ...LOOKS.map((l) => model(`person-${l.id}`))]);
  for (const c of moves.animations) clips[c.name] = c;
  LOOKS.forEach((l, i) => { sources[l.id] = all[i].scene; }); measure();
}
/** Works out how fast the ground goes by in each walk, so feet don't slide. */
function measure() {
  const o = clone(sources[LOOKS[0].id]), mix = new THREE.AnimationMixer(o), foot = o.getObjectByName(B('L_Foot'));
  for (const k of ['walk', 'jog', 'sprint', 'sneak']) { const a = mix.clipAction(clips[k]); a.play(); const d = clips[k].duration, p = []; for (let i = 0; i <= 60; i++) { mix.setTime(d * i / 60); o.updateMatrixWorld(true); p.push(foot.getWorldPosition(new THREE.Vector3())); } a.stop(); const low = Math.min(...p.map((v) => v.y)); let s = 0, n = 0; for (let i = 0; i < 60; i++) if (p[i].y < low + 0.035 && p[i + 1].z < p[i].z) { s += (p[i].z - p[i + 1].z) / (d / 60); n++; } SPEED[k] = n ? s / n / STEP[k] : 2; }
  return SPEED;
}
export const speeds = () => SPEED;

/** Keeps only the arms of a body, for the view through your own eyes. */
function armsOnly(mesh) {
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ok = mesh.skeleton.bones.map((b) => /UpperArm|Forearm|Hand|Finger/.test(b.name)), keep = [], idx = g.index.array;
  const isArm = (v) => { let s = 0, t = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); t += w; if (ok[si.getComponent(v, k)]) s += w; } return s > t * 0.55; };
  const arm = Array.from({ length: g.attributes.position.count }, (_, i) => isArm(i)); for (let i = 0; i < idx.length; i += 3) if (arm[idx[i]] && arm[idx[i + 1]] && arm[idx[i + 2]]) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  const n = g.clone(); n.setIndex(keep); return n;
}

export class Person {
  constructor(id, { arms = false } = {}) {
    this.id = id; this.arms = arms; this.root = new THREE.Group(); this.body = clone(sources[id]); this.root.add(this.body); this.mats = [];
    this.body.traverse((o) => { if (!o.isMesh) return; const base = material(`${id}-${o.material.name}`), m = base.clone(); this.mats.push(m); o.material = m; o.castShadow = !arms; o.receiveShadow = true; o.frustumCulled = false; if (arms) { if (/head|hair/.test(m.name)) o.visible = false; else o.geometry = armsOnly(o); } });
    this.b = {}; this.body.traverse((o) => { if (o.isBone) this.b[o.name.slice(6)] = o; }); this.root.updateMatrixWorld(true); this.rest();
    this.mix = new THREE.AnimationMixer(this.body); this.acts = {}; this.w = {};
    if (!arms) for (const k of Object.keys(clips)) { const a = this.mix.clipAction(clips[k]); a.play(); a.setEffectiveWeight(0); this.acts[k] = a; this.w[k] = 0; }
    if (this.acts.fall) { this.acts.fall.setLoop(THREE.LoopOnce); this.acts.fall.clampWhenFinished = true; }
    if (this.acts.idle) { this.acts.idle.time = Math.random() * 2; }
    this.guns = {}; this.gun = null; this.turn = 0; this.lean = 0; this.ready = 1; this.recoil = 0; this.load = 0; this.phase = Math.random(); this.flash = 0; this.pitch = 0;
  }
  /** Remembers how the hands lie when relaxed, and works out a closed grip for the fingers. */
  rest() {
    const b = this.b; this.hands = {}; this.fist = []; this.open = [];
    for (const s of ['L', 'R']) {
      const h = b[`${s}_Hand`], inv = new THREE.Matrix4().copy(h.matrixWorld).invert(), at = (n) => new THREE.Vector3().setFromMatrixPosition(b[n].matrixWorld).applyMatrix4(inv);
      const f = at(`${s}_Finger2`).normalize(), t = at(`${s}_Finger1`).sub(at(`${s}_Finger4`)); t.addScaledVector(f, -t.dot(f)).normalize(); const n = new THREE.Vector3().crossVectors(f, t);
      this.hands[s] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, t, n)).invert(); this.reach = at(`${s}_Finger2`).length();
      // Curl each finger towards the palm, turning about the line across the knuckles.
      const curl = s === 'R' ? -1 : 1; for (const [k, angles] of [[1, [0.75, 0.95, 0.6]], [2, [1.05, 1.15, 0.7]], [3, [1.15, 1.2, 0.75]], [4, [1.2, 1.2, 0.8]], [0, [0.15, 0.45, 0.5]]]) ['', '1', '2'].forEach((j, i) => {
        const o = b[`${s}_Finger${k}${j}`]; if (!o) return; const axisHand = k ? t.clone().multiplyScalar(-curl) : n.clone().multiplyScalar(0.2).addScaledVector(f, -0.5 * curl).addScaledVector(t, 0.9 * curl).normalize(), world = axisHand.transformDirection(h.matrixWorld), local = world.transformDirection(new THREE.Matrix4().copy(o.parent.matrixWorld).invert());
        this.open.push([o, o.quaternion.clone()]); this.fist.push([o, new THREE.Quaternion().setFromAxisAngle(local, angles[i]).multiply(o.quaternion)]);
      });
    }
  }
  /** Opens the hands again: no recorded movement turns the fingers, so they would stay closed after a gun. */
  relax() { for (const [o, q] of this.open) o.quaternion.copy(q); }
  setGun(key) { if (key === this.gun) return; for (const g of Object.values(this.guns)) g.visible = false; this.gun = key; if (!key) { this.relax(); return; } if (!this.guns[key]) { const g = gunModel(key); g.traverse((o) => { if (o.isMesh) { o.castShadow = !this.arms; o.receiveShadow = true; } }); this.root.add(g); this.guns[key] = g; } this.guns[key].visible = true; this.load = 0; }
  hurt() { this.flash = 1; }
  shoot() { this.recoil = 1; }
  /** Turns a bone about a world direction. */
  spin(bone, axis, angle) { bone.parent.getWorldQuaternion(qa); vg.copy(axis).applyQuaternion(qb.copy(qa).invert()); bone.quaternion.premultiply(qb.setFromAxisAngle(vg, angle)); }
  /** Turns a bone so the next joint points at a place. */
  point(bone, next, to) { va.setFromMatrixPosition(bone.matrixWorld); vb.setFromMatrixPosition(next.matrixWorld).sub(va).normalize(); vc.copy(to).sub(va).normalize(); qa.setFromUnitVectors(vb, vc); bone.getWorldQuaternion(qb).premultiply(qa); bone.parent.getWorldQuaternion(qa).invert(); bone.quaternion.copy(qa.multiply(qb)); bone.updateWorldMatrix(false, true); }
  /** Puts a hand at `to`, fingers along f and thumb towards t, with the elbow leaning towards `pole`. */
  arm(s, to, f, t, pole) {
    const u = this.b[`${s}_UpperArm`], l = this.b[`${s}_Forearm`], h = this.b[`${s}_Hand`]; vd.setFromMatrixPosition(u.matrixWorld); ve.setFromMatrixPosition(l.matrixWorld); vf.setFromMatrixPosition(h.matrixWorld);
    const a = vd.distanceTo(ve), b = ve.distanceTo(vf), dir = vf.copy(to).sub(vd), d = clamp(dir.length(), Math.abs(a - b) + 0.02, a + b - 0.004); dir.normalize(); const x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x));
    ve.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize(); const elbow = ve.multiplyScalar(y).addScaledVector(dir, x).add(vd), wrist = dir.multiplyScalar(d).add(vd); this.point(u, l, elbow.clone()); this.point(l, h, wrist.clone());
    vb.copy(t).addScaledVector(f, -t.dot(f)).normalize(); vc.crossVectors(f, vb); ma.makeBasis(f, vb, vc); qa.setFromRotationMatrix(ma).multiply(this.hands[s]); l.getWorldQuaternion(qb).invert(); h.quaternion.copy(qb.multiply(qa)); h.updateWorldMatrix(false, true);
  }
  /** Both hands on a gun that has already been placed in the world. */
  grip(gun, key, load = 0) {
    const H = HOLD[key], q = gun.getWorldQuaternion(new THREE.Quaternion()), k = gun.getWorldScale(vg).x, dir = (o, a) => o.set(...a).applyQuaternion(q).normalize(), at = (o, a) => o.set(...a).multiplyScalar(k).applyQuaternion(q).add(gun.getWorldPosition(vg));
    for (const [o, r] of this.fist) o.quaternion.copy(r); this.root.updateMatrixWorld(true);
    dir(fw, H.r.f); at(tr, H.r.at).addScaledVector(fw, -this.reach * 0.8); this.arm('R', tr, fw, dir(up, H.r.t), dir(pole, [0.75, -1, 0.35]));
    const m = Math.sin(Math.PI * clamp(load, 0, 1)); dir(fw, H.l.f); at(tl, H.l.at).addScaledVector(fw, -this.reach * 0.75); if (m > 0) { at(vb, H.mag ?? [0, -0.16, -0.1]); const swing = Math.sin(load * Math.PI * 4) * 0.05; vb.y += swing - 0.06; tl.lerp(vb, Math.min(1, m * 1.6)); } this.arm('L', tl, fw, dir(up, H.l.t), dir(pole, [-0.6, -1, 0.3]));
  }
  weigh(dt, want) { const k = 1 - Math.exp(-dt * 11); for (const n in this.acts) { if (n === 'fall') continue; this.w[n] += ((want[n] ?? 0) - this.w[n]) * k; this.acts[n].setEffectiveWeight(this.w[n] < 0.002 ? 0 : this.w[n]); } }
  fall() { this.down = 0; this.relax(); const a = this.acts.fall; a.reset(); a.play(); }
  stand() { this.down = undefined; this.acts.fall?.setEffectiveWeight(0); }
  /** Moves the body on. `move` is { speed, side, ahead } in metres a second against the way they face. */
  update(dt, { speed = 0, side = 0, ahead = 0, pitch = 0, crouch = 0, air = false, run = false, aim = 0, load = 0, cheer = null } = {}) {
    this.flash = Math.max(0, this.flash - dt * 7); for (const m of this.mats) m.emissive.setRGB(this.flash * 0.07, this.flash * 0.025, this.flash * 0.02);
    if (this.down !== undefined) { this.down += dt; const k = Math.min(1, this.down * 7); this.weigh(dt, {}); this.acts.fall.setEffectiveWeight(1); for (const n in this.w) if (n !== 'fall') this.acts[n].setEffectiveWeight(this.w[n] * (1 - k)); this.acts.fall.setEffectiveTimeScale(1.5); this.mix.update(dt); const g = this.guns[this.gun]; if (g) g.visible = false; return; }
    if (cheer) { this.weigh(dt, { [cheer]: 1 }); for (const n of ['cheer', 'clap', 'dance', 'idle']) this.acts[n].setEffectiveTimeScale(1 / STEP[n]); this.mix.update(dt); return; }
    // Legs: which way they go, and how fast.
    const moving = clamp(speed / 1.2, 0, 1), back = ahead < -0.25 * speed && moving > 0.3; let a = moving > 0.2 ? Math.atan2(-side, ahead) : 0; if (back) a = Math.atan2(side, -ahead); a = clamp(a, -1.45, 1.45); this.turn += (a - this.turn) * (1 - Math.exp(-dt * 9));
    const c = clamp(crouch, 0, 1), st = 1 - c, j = clamp((speed - 1.8) / 1.6, 0, 1), s = clamp((speed - 5) / 1.8, 0, 1), up1 = air ? 0 : 1; this.weigh(dt, { idle: st * (1 - moving) * up1, walk: st * moving * (1 - j) * up1, jog: st * moving * j * (1 - s) * up1, sprint: st * moving * s * up1, low: c * (1 - moving) * up1, sneak: c * moving * up1, air: air ? 1 : 0 });
    // The different walks share one stride, so blending never crosses the feet.
    const sum = this.w.walk + this.w.jog + this.w.sprint + this.w.sneak; let rate = 0; for (const k of ['walk', 'jog', 'sprint', 'sneak']) rate += this.w[k] * clamp(speed / SPEED[k], 0.4, 1.7) / (clips[k].duration * STEP[k]); if (sum > 0.01) this.phase = (this.phase + dt * rate / sum * (back ? -1 : 1) + 1) % 1; for (const k of ['walk', 'jog', 'sprint', 'sneak']) { this.acts[k].setEffectiveTimeScale(0); this.acts[k].time = this.phase * clips[k].duration; }
    for (const k of ['idle', 'low', 'air']) this.acts[k].setEffectiveTimeScale(1 / STEP[k]); this.mix.update(dt); this.root.updateMatrixWorld(true);
    // Chest: stays facing where they look, while the hips follow the feet.
    const b = this.b, R = rt.set(-1, 0, 0).applyQuaternion(this.root.quaternion), hold = this.gun ? HOLD[this.gun] : null; this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 18)); this.recoil = Math.max(0, this.recoil - dt * 7);
    this.spin(b.Pelvis, UP, this.turn); b.Pelvis.updateWorldMatrix(false, true); const blade = hold ? hold.blade ?? 0 : 0; for (const [n, k] of [['Spine', 0.34], ['Spine1', 0.33], ['Spine2', 0.33]]) { this.spin(b[n], UP, -this.turn * k + blade * k); b[n].updateWorldMatrix(false, true); this.spin(b[n], R, this.pitch * 0.24 + this.recoil * 0.03); b[n].updateWorldMatrix(false, true); }
    this.spin(b.Neck, UP, -blade * 0.5); this.spin(b.Head, UP, -blade * 0.5); this.spin(b.Head, R, this.pitch * 0.25); b.Neck.updateWorldMatrix(false, true);
    if (!hold) return; const gun = this.guns[this.gun]; gun.visible = true;
    // Gun: at the shoulder, lowered while sprinting.
    this.ready += ((run && !aim ? 0 : 1) - this.ready) * (1 - Math.exp(-dt * 9)); const low = 1 - this.ready; vd.setFromMatrixPosition(b.R_UpperArm.matrixWorld); this.root.worldToLocal(vd); const [x, y, z] = hold.at, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), out = z - this.recoil * 0.05;
    gun.position.set(vd.x - x + low * 0.03, vd.y + y * cp + out * sp - low * 0.16, vd.z - y * sp + out * cp - low * 0.06); gun.rotation.set(-this.pitch + low * 0.75 + load * 0.25, Math.PI - low * 0.75, 0, 'YXZ'); gun.rotation.x = -(-this.pitch + low * 0.75 + Math.sin(Math.PI * load) * 0.3); gun.updateMatrixWorld(true); this.grip(gun, this.gun, load);
  }
  dispose() { this.mix.stopAllAction(); this.root.removeFromParent(); for (const m of this.mats) m.dispose(); this.body.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.dispose(); if (this.arms && o.visible) o.geometry.dispose(); } }); }
}
