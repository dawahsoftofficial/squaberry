import { RADIUS } from '@/lib/office-live/layout.mjs';

// Fixed layout, so walls and furniture are plain rectangles: circle-against-box collisions plus a small A* grid.
const CELL = 0.4;

export class Nav {
  constructor(bounds) { this.b = bounds; this.boxes = []; this.doors = []; }
  add(x0, z0, x1, z1) { const b = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }; this.boxes.push(b); return b; }
  addDoor(box, isOpen) { this.doors.push({ ...box, isOpen }); }

  bake() {
    this.w = Math.ceil((this.b.x1 - this.b.x0) / CELL); this.h = Math.ceil((this.b.z1 - this.b.z0) / CELL);
    this.grid = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) this.grid[j * this.w + i] = this.free(this.cx(i), this.cz(j)) ? 0 : 1;
  }
  cx(i) { return this.b.x0 + (i + 0.5) * CELL; }
  cz(j) { return this.b.z0 + (j + 0.5) * CELL; }

  /** Room for a person here? Doors never count: they are dealt with on the way. */
  free(x, z, r = RADIUS + 0.02) {
    if (x < this.b.x0 + r || x > this.b.x1 - r || z < this.b.z0 + r || z > this.b.z1 - r) return false;
    for (const b of this.boxes) {
      const dx = x - Math.max(b.x0, Math.min(x, b.x1)), dz = z - Math.max(b.z0, Math.min(z, b.z1));
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  }

  /** Push a circle out of anything it overlaps. Returns true if it touched something. */
  resolve(p, r = RADIUS) {
    let hit = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      const push = (b) => {
        const nx = Math.max(b.x0, Math.min(p.x, b.x1)), nz = Math.max(b.z0, Math.min(p.z, b.z1));
        let dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = nx + (dx / d) * r; p.z = nz + (dz / d) * r; } else {
          const l = p.x - b.x0, rt = b.x1 - p.x, t = p.z - b.z0, bt = b.z1 - p.z, m = Math.min(l, rt, t, bt);
          if (m === l) p.x = b.x0 - r; else if (m === rt) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
        }
        moved = hit = true;
      };
      for (const b of this.boxes) push(b);
      for (const d of this.doors) if (!d.isOpen()) push(d);
      p.x = Math.max(this.b.x0 + r, Math.min(this.b.x1 - r, p.x)); p.z = Math.max(this.b.z0 + r, Math.min(this.b.z1 - r, p.z));
      if (!moved) break;
    }
    return hit;
  }

  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.12));
    for (let i = 1; i <= n; i++) if (!this.free(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    return true;
  }

  nearest(x, z) {
    const ci = Math.max(0, Math.min(this.w - 1, Math.floor((x - this.b.x0) / CELL))), cj = Math.max(0, Math.min(this.h - 1, Math.floor((z - this.b.z0) / CELL)));
    let best = -1, bd = 1e9;
    for (let r = 0; r < 14 && best < 0; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= this.w || j >= this.h || this.grid[j * this.w + i]) continue;
      const d = Math.hypot(this.cx(i) - x, this.cz(j) - z); if (d < bd) { bd = d; best = j * this.w + i; }
    }
    return best;
  }

  /** Waypoints from one spot to another (the start left out), or null. */
  path(ax, az, bx, bz) {
    const s = this.nearest(ax, az), g = this.nearest(bx, bz);
    if (s < 0 || g < 0) return null;
    const W = this.w, gi = g % W, gj = (g / W) | 0, cost = new Float32Array(W * this.h).fill(1e9), from = new Int32Array(W * this.h).fill(-1), done = new Uint8Array(W * this.h);
    const h = (n) => { const dx = Math.abs((n % W) - gi), dz = Math.abs(((n / W) | 0) - gj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const heap = [[h(s), s]]; cost[s] = 0;
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
    const pushH = (e) => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    while (heap.length) {
      const [, n] = pop(); if (done[n]) continue; done[n] = 1; if (n === g) break;
      const i = n % W, j = (n / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= this.h) continue;
        const m = b * W + a; if (this.grid[m] || done[m]) continue;
        if (di && dj && (this.grid[j * W + a] || this.grid[b * W + i])) continue;
        const c = cost[n] + (di && dj ? 1.414 : 1); if (c < cost[m]) { cost[m] = c; from[m] = n; pushH([c + h(m), m]); }
      }
    }
    if (!done[g]) return null;
    let pts = []; for (let n = g; n >= 0; n = from[n]) pts.push({ x: this.cx(n % W), z: this.cz((n / W) | 0) });
    pts.reverse(); if (this.free(bx, bz)) pts.push({ x: bx, z: bz });
    const out = []; let cur = { x: ax, z: az }, k = 0;
    while (k < pts.length) { let far = k; for (let t = pts.length - 1; t > k; t--) if (this.clear(cur.x, cur.z, pts[t].x, pts[t].z)) { far = t; break; } cur = pts[far]; out.push(cur); k = far + 1; }
    return out;
  }
}
