// Pops, sparks, tracers and explosions. Everything is soft squares: no blood anywhere.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { groundAt } from './physics.js';

const BRAND = ['#3d72f5', '#7c55f7', '#d4479c', '#f58a3d', '#b3a8ff'];
export class Effects {
  constructor(scene, calm) {
    this.calm = calm; this.max = 420; this.bits = []; this.next = 0;
    this.mesh = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.28), new THREE.MeshStandardMaterial({ roughness: 0.6 }), this.max); this.mesh.frustumCulled = false;
    this.o = new THREE.Object3D(); this.c = new THREE.Color(); this.o.scale.setScalar(0); this.o.updateMatrix();
    for (let i = 0; i < this.max; i++) { this.bits.push({ life: 0 }); this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i, this.c); }
    scene.add(this.mesh);
    const line = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5); this.lines = Array.from({ length: 48 }, () => { const m = new THREE.Mesh(line, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; m.life = 0; scene.add(m); return m; }); this.li = 0;
    const ball = new THREE.SphereGeometry(1, 20, 14); this.balls = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; m.life = 0; scene.add(m); return m; }); this.bi = 0;
  }
  bit(x, y, z, vx, vy, vz, size, color, life) {
    const i = this.next; this.next = (i + 1) % this.max; const b = this.bits[i];
    Object.assign(b, { x, y, z, vx, vy, vz, size, life, full: life, rx: Math.random() * 6, ry: Math.random() * 6, spin: (Math.random() - 0.5) * 12, floor: -1 }); this.mesh.setColorAt(i, this.c.set(color)); this.mesh.instanceColor.needsUpdate = true;
  }
  /** Someone knocked out: they burst into soft squares in their own colours. */
  pop(p, colors) { const n = this.calm ? 18 : 46; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 4; this.bit(p.x + Math.cos(a) * 0.2, p.y + 0.2 + Math.random() * 1.4, p.z + Math.sin(a) * 0.2, Math.cos(a) * s, 2 + Math.random() * 5, Math.sin(a) * s, 0.1 + Math.random() * 0.17, colors[i % colors.length], 1.1 + Math.random() * 0.8); } }
  sparks(x, y, z, n, color, count = 4) { if (this.calm) count = 2; for (let i = 0; i < count; i++) this.bit(x, y, z, n.x * 2.5 + (Math.random() - 0.5) * 3, n.y * 2.5 + Math.random() * 2, n.z * 2.5 + (Math.random() - 0.5) * 3, 0.045 + Math.random() * 0.045, color, 0.35 + Math.random() * 0.25); }
  boom(x, y, z, r) {
    const n = this.calm ? 14 : 44; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 3 + Math.random() * 7; this.bit(x, y + 0.1, z, Math.cos(a) * s, 2 + Math.random() * 7, Math.sin(a) * s, 0.12 + Math.random() * 0.2, BRAND[i % 5], 0.7 + Math.random() * 0.6); }
    for (const [size, color] of [[r, '#f58a3d'], [r * 0.6, '#ffe2f2']]) { const b = this.balls[this.bi++ % 6]; b.position.set(x, y, z); b.size = size; b.life = 1; b.material.color.set(color); b.visible = true; }
  }
  tracer(ax, ay, az, bx, by, bz, color, w = 0.022) {
    const m = this.lines[this.li++ % this.lines.length], d = Math.hypot(bx - ax, by - ay, bz - az); if (d < 0.5) return;
    m.position.set(ax, ay, az); m.lookAt(bx, by, bz); m.scale.set(w, w, d); m.material.color.set(color); m.life = 1; m.visible = true;
  }
  update(dt) {
    for (const m of this.lines) if (m.visible) { m.life -= dt * 9; m.material.opacity = Math.max(0, m.life) * 0.75; if (m.life <= 0) m.visible = false; }
    for (const b of this.balls) if (b.visible) { b.life -= dt * 3.2; b.scale.setScalar(b.size * (1 - b.life * b.life * 0.75)); b.material.opacity = Math.max(0, b.life) * (this.calm ? 0.3 : 0.55); if (b.life <= 0) b.visible = false; }
    let any = false; const o = this.o;
    this.bits.forEach((b, i) => {
      if (b.life <= 0) return; any = true; b.life -= dt; b.vy -= 15 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.spin * dt; b.ry += b.spin * dt * 0.7;
      if (b.floor < 0) b.floor = groundAt(b.x, b.z, b.y + 0.3, 0.05); if (b.y < b.floor + b.size / 2 && b.vy < 0) { b.floor = groundAt(b.x, b.z, b.y + 0.3, 0.05); if (b.y < b.floor + b.size / 2) { b.y = b.floor + b.size / 2; b.vy *= -0.42; b.vx *= 0.7; b.vz *= 0.7; b.spin *= 0.6; } }
      o.position.set(b.x, b.y, b.z); o.rotation.set(b.rx, b.ry, 0); o.scale.setScalar(b.life <= 0 ? 0 : b.size * Math.min(1, b.life / 0.3)); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix);
    });
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
