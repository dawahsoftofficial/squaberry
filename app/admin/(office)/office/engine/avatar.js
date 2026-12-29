// A soft-square person. No facial features on purpose; the hat, badge and arms show which way they face (+z).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SKINS, TOPS } from '@/lib/office-live/layout.mjs';

const G = {
  head: new RoundedBoxGeometry(0.5, 0.46, 0.46, 4, 0.18), torso: new RoundedBoxGeometry(0.52, 0.58, 0.36, 4, 0.15), arm: new THREE.CapsuleGeometry(0.085, 0.3, 4, 10), hand: new THREE.SphereGeometry(0.095, 12, 10),
  leg: new THREE.CapsuleGeometry(0.105, 0.24, 4, 10), shoe: new RoundedBoxGeometry(0.21, 0.13, 0.31, 3, 0.06), badge: new RoundedBoxGeometry(0.13, 0.16, 0.03, 2, 0.02),
  hair: new RoundedBoxGeometry(0.55, 0.24, 0.5, 4, 0.12), hairBack: new RoundedBoxGeometry(0.53, 0.34, 0.2, 4, 0.09), fringe: new RoundedBoxGeometry(0.42, 0.13, 0.14, 3, 0.06),
  cap: new RoundedBoxGeometry(0.55, 0.22, 0.51, 4, 0.11), peak: new RoundedBoxGeometry(0.42, 0.05, 0.28, 3, 0.025), beanie: new RoundedBoxGeometry(0.55, 0.28, 0.51, 4, 0.13), rim: new RoundedBoxGeometry(0.58, 0.12, 0.54, 3, 0.06), pom: new THREE.SphereGeometry(0.09, 12, 10),
  band: new THREE.TorusGeometry(0.29, 0.035, 8, 24, Math.PI), cup: new THREE.CylinderGeometry(0.11, 0.11, 0.09, 16), mug: new THREE.CylinderGeometry(0.075, 0.06, 0.14, 14), blaster: new RoundedBoxGeometry(0.1, 0.13, 0.4, 2, 0.04),
  shield: new THREE.SphereGeometry(0.95, 24, 16), crown: new THREE.CylinderGeometry(0.27, 0.23, 0.13, 20), spike: new THREE.ConeGeometry(0.07, 0.17, 10),
};
const std = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });

export class Avatar {
  constructor(look) {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    this.m = { skin: std('#d9a577'), top: std('#7c55f7'), hair: std('#2a2230'), trousers: std('#3a3650'), shoe: std('#f4efe2'), hat: std('#fff'), badge: std('#fffffd') };
    const add = (g, m, p, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    const m = this.m, limb = (x, y) => { const l = new THREE.Group(); l.position.set(x, y, 0); this.body.add(l); return l; };
    this.legL = limb(0.13, 0.46); this.legR = limb(-0.13, 0.46);
    for (const l of [this.legL, this.legR]) { add(G.leg, m.trousers, l, 0, -0.18, 0); add(G.shoe, m.shoe, l, 0, -0.39, 0.04); }
    this.torso = add(G.torso, m.top, this.body, 0, 0.74, 0); add(G.badge, m.badge, this.body, 0.11, 0.8, 0.185);
    this.armL = limb(0.32, 0.93); this.armR = limb(-0.32, 0.93);
    for (const a of [this.armL, this.armR]) { add(G.arm, m.top, a, 0, -0.17, 0); add(G.hand, m.skin, a, 0, -0.38, 0); }
    this.mug = add(G.mug, std('#f58a3d'), this.armL, 0, -0.43, 0.1); this.mug.visible = false;
    this.blaster = add(G.blaster, std('#fffffd'), this.armR, 0, -0.44, 0.02); this.blaster.rotation.x = Math.PI / 2; this.blaster.visible = false;
    this.head = new THREE.Group(); this.head.position.set(0, 1.03, 0); this.body.add(this.head); add(G.head, m.skin, this.head, 0, 0.24, 0);
    const hats = { hair: new THREE.Group(), cap: new THREE.Group(), beanie: new THREE.Group(), headphones: new THREE.Group() }; this.hats = hats; for (const h of Object.values(hats)) this.head.add(h);
    const crop = (h) => { add(G.hair, m.hair, h, 0, 0.43, -0.02); add(G.hairBack, m.hair, h, 0, 0.3, -0.18); };
    crop(hats.hair); add(G.fringe, m.hair, hats.hair, 0.04, 0.4, 0.21); crop(hats.headphones);
    add(G.cap, m.hat, hats.cap, 0, 0.45, 0); add(G.peak, m.hat, hats.cap, 0, 0.38, 0.35); add(G.hairBack, m.hair, hats.cap, 0, 0.26, -0.17);
    add(G.beanie, m.hat, hats.beanie, 0, 0.46, 0); add(G.rim, m.badge, hats.beanie, 0, 0.36, 0); add(G.pom, m.badge, hats.beanie, 0, 0.64, 0);
    add(G.band, m.badge, hats.headphones, 0, 0.29, 0); for (const s of [-1, 1]) add(G.cup, m.hat, hats.headphones, s * 0.28, 0.26, 0).rotation.z = Math.PI / 2;
    this.crown = new THREE.Group(); this.crown.position.y = 0.6; this.crown.visible = false; this.head.add(this.crown); const gold = new THREE.MeshStandardMaterial({ color: '#ffc861', roughness: 0.35, emissive: '#6b4300' });
    add(G.crown, gold, this.crown, 0, 0, 0); for (let i = 0; i < 6; i++) add(G.spike, gold, this.crown, Math.sin(i * 1.047) * 0.21, 0.13, Math.cos(i * 1.047) * 0.21);
    this.shield = new THREE.Mesh(G.shield, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.22, depthWrite: false })); this.shield.position.y = 0.8; this.shield.visible = false; this.root.add(this.shield);
    this.t = Math.random() * 6; this.walk = 0; this.sit = 0; this.sitting = false; this.armUp = 0; this.wantArm = 0; this.vy = 0; this.lift = 0; this.aim = false; this.setLook(look);
  }
  setLook(l) {
    this.look = { ...l }; const top = new THREE.Color(TOPS[l.top].hex);
    this.m.skin.color.set(SKINS[l.skin]); this.m.top.color.copy(top); this.m.hat.color.copy(top).lerp(new THREE.Color(l.top === 5 ? '#7c55f7' : '#2a2540'), l.top === 5 ? 0.8 : 0.5);
    for (const [k, h] of Object.entries(this.hats)) h.visible = k === l.hat;
  }
  dispose() { this.root.removeFromParent(); for (const m of Object.values(this.m)) m.dispose(); this.shield.material.dispose(); }
  get pos() { return this.root.position; }
  face(rot, dt, fast = 12) { let d = (rot - this.root.rotation.y) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; this.root.rotation.y += d * (1 - Math.exp(-dt * fast)); }
  jump() { if (this.lift > 0 || this.sitting) return false; this.vy = 5.3; return true; }
  update(dt, speed, still) {
    if (this.vy || this.lift > 0) { this.lift += this.vy * dt; this.vy -= 14.5 * dt; if (this.lift <= 0) this.lift = this.vy = 0; } const air = Math.min(1, this.lift * 2.2);
    const k = 1 - Math.exp(-dt * 12); this.t += dt * (speed > 0.2 ? 5 + Math.min(speed, 7) * 1.1 : 1.7);
    this.walk += (Math.min(1, speed / 3) - this.walk) * k; this.sit += ((this.sitting ? 1 : 0) - this.sit) * (still ? 1 : k); this.armUp += (this.wantArm - this.armUp) * k;
    const s = Math.sin(this.t) * this.walk, bob = still ? 0 : this.walk > 0.1 ? Math.abs(Math.cos(this.t)) * 0.05 * this.walk : Math.sin(this.t) * 0.008;
    this.body.position.y = bob * (1 - air) + this.sit * 0.12 + this.lift;
    this.legL.rotation.x = s * 0.85 - this.sit * 1.5 - air * 0.9; this.legR.rotation.x = -s * 0.85 - this.sit * 1.5 + air * 0.5;
    const rest = -this.sit * 0.75;
    this.armL.rotation.x = -s * 0.8 + rest - (this.mug.visible ? 0.9 : 0); this.armR.rotation.x = this.aim ? -1.5 : s * 0.8 + rest - this.armUp * 2.0 + (this.armUp > 0.3 && !still ? Math.sin(this.t * 9) * 0.25 : 0);
    this.armL.rotation.z = 0.12 + air * 0.9; this.armR.rotation.z = -0.12 - (this.aim ? 0 : air * 0.9); this.head.rotation.x = this.sit * 0.12;
  }
}
