import * as THREE from 'three';

/**
 * Navigation grid generated from the physics world. A* with a binary heap, 8-way moves
 * without corner cutting, and line-of-sight path smoothing. Also pre-computes cover spots.
 */
export class NavGrid {
  constructor(physics, bounds, cell = 1, clearance = 0.42) {
    this.cell = cell; this.minX = bounds.minX; this.minZ = bounds.minZ;
    this.w = Math.ceil((bounds.maxX - bounds.minX) / cell); this.h = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
    const n = this.w * this.h;
    this.blocked = new Uint8Array(n); this.coverHeight = new Float32Array(n);
    this.g = new Float32Array(n); this.f = new Float32Array(n); this.parent = new Int32Array(n); this.visit = new Uint32Array(n); this.closed = new Uint32Array(n);
    this.search = 0;
    const tmp = [];
    for (let z = 0; z < this.h; z++) for (let x = 0; x < this.w; x++) {
      const cx0 = this.minX + x * cell, cz0 = this.minZ + z * cell;
      const i = z * this.w + x;
      if (x === 0 || z === 0 || x === this.w - 1 || z === this.h - 1) { this.blocked[i] = 1; continue; }
      physics.query(cx0 - clearance, cz0 - clearance, cx0 + cell + clearance, cz0 + cell + clearance, tmp);
      for (const b of tmp) {
        if (b.body) continue;
        if (b.max.y > 0.45 && b.min.y < 1.7) { this.blocked[i] = 1; break; }
      }
    }
    // cover: free cells next to an obstacle at least ~1m tall
    this.covers = [];
    for (let z = 1; z < this.h - 1; z++) for (let x = 1; x < this.w - 1; x++) {
      const i = z * this.w + x; if (this.blocked[i]) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = (z + dz) * this.w + (x + dx);
        if (!this.blocked[j]) continue;
        const c = this.center(x, z);
        physics.query(c.x + dx * 0.6 - 0.1, c.z + dz * 0.6 - 0.1, c.x + dx * 0.6 + 0.1, c.z + dz * 0.6 + 0.1, tmp);
        let hgt = 0; for (const b of tmp) if (!b.body) hgt = Math.max(hgt, b.max.y);
        if (hgt >= 0.95) { this.covers.push({ pos: c, normal: new THREE.Vector3(-dx, 0, -dz), height: hgt, taken: null }); break; }
      }
    }
    this.free = [];
    for (let i = 0; i < n; i++) if (!this.blocked[i]) this.free.push(i);
  }

  index(x, z) {
    const ix = Math.floor((x - this.minX) / this.cell), iz = Math.floor((z - this.minZ) / this.cell);
    if (ix < 0 || iz < 0 || ix >= this.w || iz >= this.h) return -1;
    return iz * this.w + ix;
  }
  center(ix, iz, out = new THREE.Vector3()) { return out.set(this.minX + (ix + 0.5) * this.cell, 0, this.minZ + (iz + 0.5) * this.cell); }
  isFree(x, z) { const i = this.index(x, z); return i >= 0 && !this.blocked[i]; }

  /** Nearest walkable cell index (spiral search). */
  nearestFree(x, z) {
    let i = this.index(x, z);
    if (i >= 0 && !this.blocked[i]) return i;
    const ix = Math.floor((x - this.minX) / this.cell), iz = Math.floor((z - this.minZ) / this.cell);
    for (let r = 1; r < 8; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
      const X = ix + dx, Z = iz + dz; if (X < 0 || Z < 0 || X >= this.w || Z >= this.h) continue;
      i = Z * this.w + X; if (!this.blocked[i]) return i;
    }
    return -1;
  }

  randomPoint(rng = Math.random, out = new THREE.Vector3()) {
    const i = this.free[Math.floor(rng() * this.free.length)];
    return this.center(i % this.w, Math.floor(i / this.w), out);
  }

  /** A* path from a to b (Vector3). Returns array of Vector3 waypoints or null. */
  findPath(a, b, maxIter = 4000) {
    const start = this.nearestFree(a.x, a.z), goal = this.nearestFree(b.x, b.z);
    if (start < 0 || goal < 0) return null;
    const s = ++this.search, W = this.w;
    const gx = goal % W, gz = Math.floor(goal / W);
    const heap = this._heap || (this._heap = []); heap.length = 0;
    const h = i => { const dx = Math.abs(i % W - gx), dz = Math.abs(Math.floor(i / W) - gz); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    const push = i => { heap.push(i); let k = heap.length - 1; while (k > 0) { const pk = (k - 1) >> 1; if (this.f[heap[pk]] <= this.f[i]) break; heap[k] = heap[pk]; k = pk; } heap[k] = i; };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { let k = 0; const n = heap.length; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && this.f[heap[c + 1]] < this.f[heap[c]]) c++; if (this.f[heap[c]] >= this.f[last]) break; heap[k] = heap[c]; k = c; } heap[k] = last; }
      return top;
    };
    this.visit[start] = s; this.g[start] = 0; this.f[start] = h(start); this.parent[start] = -1; push(start);
    let iter = 0, found = false;
    while (heap.length && iter++ < maxIter) {
      const cur = pop();
      if (cur === goal) { found = true; break; }
      if (this.closed[cur] === s) continue; this.closed[cur] = s;
      const cx = cur % W, cz = Math.floor(cur / W);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= this.h) continue;
        const ni = nz * W + nx; if (this.blocked[ni] || this.closed[ni] === s) continue;
        if (dx && dz && (this.blocked[cz * W + nx] || this.blocked[nz * W + cx])) continue; // no corner cutting
        const ng = this.g[cur] + (dx && dz ? 1.4142 : 1);
        if (this.visit[ni] === s && ng >= this.g[ni]) continue;
        this.visit[ni] = s; this.g[ni] = ng; this.f[ni] = ng + h(ni); this.parent[ni] = cur; push(ni);
      }
    }
    if (!found) return null;
    const cells = []; for (let c = goal; c !== -1; c = this.parent[c]) cells.push(c);
    cells.reverse();
    // string pulling
    const out = []; let anchor = 0;
    for (let i = 2; i < cells.length; i++) {
      if (!this.walkable(cells[anchor], cells[i])) { out.push(cells[i - 1]); anchor = i - 1; }
    }
    out.push(goal);
    const pts = out.map(c => this.center(c % W, Math.floor(c / W)));
    pts[pts.length - 1].set(b.x, 0, b.z);
    if (!this.isFree(b.x, b.z)) pts[pts.length - 1] = this.center(goal % W, Math.floor(goal / W));
    return pts;
  }

  /** Grid line walk: true if straight segment between two cells is clear. */
  walkable(i0, i1) {
    const W = this.w; let x0 = i0 % W, z0 = Math.floor(i0 / W); const x1 = i1 % W, z1 = Math.floor(i1 / W);
    const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0), sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1;
    let err = dx - dz;
    for (;;) {
      if (this.blocked[z0 * W + x0]) return false;
      if (x0 === x1 && z0 === z1) return true;
      const e2 = 2 * err;
      if (e2 > -dz && e2 < dx) { // diagonal step: both side cells must be free
        if (this.blocked[z0 * W + x0 + sx] || this.blocked[(z0 + sz) * W + x0]) return false;
      }
      if (e2 > -dz) { err -= dz; x0 += sx; }
      if (e2 < dx) { err += dx; z0 += sz; }
    }
  }
}
