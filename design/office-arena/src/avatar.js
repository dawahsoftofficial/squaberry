// A soft-square person, from the Squaberry Office mock-up. No facial features on purpose. Faces +z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SKINS, TOPS } from './data.js';
import { gunModel } from './gun-models.js';
import { ORDER } from './guns.js';

const G = {
  head: new RoundedBoxGeometry(0.5, 0.46, 0.46, 3, 0.18), torso: new RoundedBoxGeometry(0.52, 0.58, 0.36, 3, 0.15), arm: new THREE.CapsuleGeometry(0.085, 0.3, 3, 8), hand: new THREE.SphereGeometry(0.095, 10, 8),
  leg: new THREE.CapsuleGeometry(0.105, 0.24, 3, 8), shoe: new RoundedBoxGeometry(0.21, 0.13, 0.31, 2, 0.06), badge: new RoundedBoxGeometry(0.13, 0.16, 0.03, 2, 0.02),
  hair: new RoundedBoxGeometry(0.55, 0.24, 0.5, 3, 0.12), hairBack: new RoundedBoxGeometry(0.53, 0.34, 0.2, 3, 0.09), fringe: new RoundedBoxGeometry(0.42, 0.13, 0.14, 2, 0.06),
  cap: new RoundedBoxGeometry(0.55, 0.22, 0.51, 3, 0.11), peak: new RoundedBoxGeometry(0.42, 0.05, 0.28, 2, 0.025), beanie: new RoundedBoxGeometry(0.55, 0.28, 0.51, 3, 0.13), rim: new RoundedBoxGeometry(0.58, 0.12, 0.54, 2, 0.06), pom: new THREE.SphereGeometry(0.09, 10, 8),
  band: new THREE.TorusGeometry(0.29, 0.035, 8, 20, Math.PI), cup: new THREE.CylinderGeometry(0.11, 0.11, 0.09, 14),
  shield: new THREE.SphereGeometry(1, 24, 16), blob: new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2),
};
const std = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
const blobTexture = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(8,4,20,.6)'); g.addColorStop(1, 'rgba(8,4,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
let blobMat;
export const blob = () => { blobMat ??= new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }); return new THREE.Mesh(G.blob, blobMat); };

export class Avatar {
  constructor(look) {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.body.scale.setScalar(1.12); this.root.add(this.body);
    this.m = { skin: std('#d9a577'), top: std('#7c55f7'), hair: std('#2a2230'), trousers: std('#57507a'), shoe: std('#f4efe2'), hat: std('#fff'), badge: std('#fffffd') };
    const add = (g, m, p, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
    const m = this.m, limb = (x, y) => { const l = new THREE.Group(); l.position.set(x, y, 0); this.body.add(l); return l; };
    this.legL = limb(0.13, 0.46); this.legR = limb(-0.13, 0.46);
    for (const l of [this.legL, this.legR]) { add(G.leg, m.trousers, l, 0, -0.18, 0); add(G.shoe, m.shoe, l, 0, -0.39, 0.04); }
    add(G.torso, m.top, this.body, 0, 0.74, 0); add(G.badge, m.badge, this.body, 0.11, 0.8, 0.185);
    this.armL = limb(0.3, 0.9); this.armR = limb(-0.3, 0.9);
    for (const a of [this.armL, this.armR]) { add(G.arm, m.top, a, 0, -0.17, 0); add(G.hand, m.skin, a, 0, -0.38, 0); }
    this.head = new THREE.Group(); this.head.position.set(0, 1.03, 0); this.body.add(this.head); add(G.head, m.skin, this.head, 0, 0.24, 0);
    const hats = { hair: new THREE.Group(), cap: new THREE.Group(), beanie: new THREE.Group(), headphones: new THREE.Group() }; this.hats = hats; for (const h of Object.values(hats)) this.head.add(h);
    const crop = (h) => { add(G.hair, m.hair, h, 0, 0.43, -0.02); add(G.hairBack, m.hair, h, 0, 0.3, -0.18); };
    crop(hats.hair); add(G.fringe, m.hair, hats.hair, 0.04, 0.4, 0.21); crop(hats.headphones);
    add(G.cap, m.hat, hats.cap, 0, 0.45, 0); add(G.peak, m.hat, hats.cap, 0, 0.38, 0.35); add(G.hairBack, m.hair, hats.cap, 0, 0.26, -0.17);
    add(G.beanie, m.hat, hats.beanie, 0, 0.46, 0); add(G.rim, m.badge, hats.beanie, 0, 0.36, 0); add(G.pom, m.badge, hats.beanie, 0, 0.64, 0);
    add(G.band, m.badge, hats.headphones, 0, 0.29, 0); for (const s of [-1, 1]) add(G.cup, m.hat, hats.headphones, s * 0.28, 0.26, 0).rotation.z = Math.PI / 2;
    // The gun hangs from the shoulders so it can tilt up and down with the aim.
    this.hold = new THREE.Group(); this.hold.position.set(-0.14, 0.88, 0); this.body.add(this.hold);
    this.guns = Object.fromEntries(ORDER.map((k) => { const g = gunModel(k); g.rotation.y = Math.PI; g.scale.setScalar(1.35); g.position.set(0, 0.02, k === 'rocket' ? 0.3 : 0.46); g.visible = false; this.hold.add(g); return [k, g]; }));
    this.shield = new THREE.Mesh(G.shield, new THREE.MeshBasicMaterial({ color: '#c49bff', transparent: true, opacity: 0.22, depthWrite: false })); this.shield.position.y = 0.9; this.shield.visible = false; this.root.add(this.shield);
    this.blob = blob(); this.root.add(this.blob);
    this.t = Math.random() * 6; this.walk = 0; this.low = 0; this.flash = 0; this.setLook(look);
  }
  setLook(l) {
    this.look = { ...l }; const top = new THREE.Color(TOPS[l.top].hex);
    this.m.skin.color.set(SKINS[l.skin]); this.m.top.color.copy(top); this.m.hat.color.copy(top).lerp(new THREE.Color(l.top === 5 ? '#7c55f7' : '#ffffff'), l.top === 5 ? 0.8 : 0.3);
    for (const [k, h] of Object.entries(this.hats)) h.visible = k === l.hat;
  }
  setGun(key) { for (const [k, g] of Object.entries(this.guns)) g.visible = k === key; }
  hurt() { this.flash = 1; }
  update(dt, speed, { pitch = 0, crouch = 0, air = false, still = false, cheer = 0 } = {}) {
    const k = 1 - Math.exp(-dt * 12); this.t += dt * (speed > 0.3 ? 6 + speed * 0.9 : 1.7);
    this.walk += (Math.min(1, speed / 4) - this.walk) * k; this.low += (crouch - this.low) * k;
    const s = air ? 0.7 : Math.sin(this.t) * this.walk;
    this.body.position.y = still ? 0 : this.walk > 0.1 && !air ? Math.abs(Math.cos(this.t)) * 0.05 * this.walk : 0; this.body.scale.y = 1.12 * (1 - this.low * 0.3);
    this.legL.rotation.x = s * 0.9; this.legR.rotation.x = -s * 0.9;
    this.hold.rotation.x = -pitch; this.armR.rotation.set(-1.45 - pitch, 0, 0.32); this.armL.rotation.set(-1.4 - pitch, 0, -0.62); this.head.rotation.x = -pitch * 0.6;
    if (cheer) { const up = still ? 0 : Math.sin(this.t * 4.5) * 0.18; this.armR.rotation.set(-0.2, 0, -2.5 * cheer - up); this.armL.rotation.set(-0.2, 0, 2.5 * cheer + up); if (!still) this.body.position.y = Math.abs(Math.sin(this.t * 2.6)) * 0.12 * cheer; }
    this.flash = Math.max(0, this.flash - dt * 6); for (const n of ['top', 'skin', 'hat']) this.m[n].emissive.setScalar(this.flash * 0.7);
  }
}
