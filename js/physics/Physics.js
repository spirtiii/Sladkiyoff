import * as THREE from 'three';

const CELL = 4; // broadphase cell size (m)
const _v = new THREE.Vector3();

/**
 * Lightweight game physics:
 *  - static world = axis-aligned boxes in a spatial hash (fast queries, no tunnelling);
 *  - character controller = vertical capsule approximated by circle + height, with step-up;
 *  - dynamic props = gravity boxes that can be pushed / shot;
 *  - raycasts with a slab test against candidate boxes.
 */
export class Physics {
  constructor() { this.clear(); }

  clear() {
    this.boxes = []; this.grid = new Map(); this.stamp = 0;
    this.bodies = []; this.bounds = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
  }

  _key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }

  addBox(min, max, surface = 'concrete', data = null) {
    const b = { min: min.clone(), max: max.clone(), surface, data, mark: 0 };
    this.boxes.push(b);
    const x0 = Math.floor(b.min.x / CELL), x1 = Math.floor(b.max.x / CELL);
    const z0 = Math.floor(b.min.z / CELL), z1 = Math.floor(b.max.z / CELL);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const k = this._key(ix, iz);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(b);
    }
    return b;
  }

  /** Candidate static boxes intersecting an XZ rectangle (deduplicated). */
  query(minX, minZ, maxX, maxZ, out = []) {
    out.length = 0; const s = ++this.stamp;
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL), z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const list = this.grid.get(this._key(ix, iz)); if (!list) continue;
      for (const b of list) {
        if (b.mark === s) continue; b.mark = s;
        if (b.max.x < minX || b.min.x > maxX || b.max.z < minZ || b.min.z > maxZ) continue;
        out.push(b);
      }
    }
    for (const body of this.bodies) {
      const b = body.box;
      if (b.max.x < minX || b.min.x > maxX || b.max.z < minZ || b.min.z > maxZ) continue;
      out.push(b);
    }
    return out;
  }

  /**
   * Moves a character. `pos` = feet position (mutated), `vel` mutated.
   * Returns { grounded, surface, landed (impact speed) }.
   */
  moveCharacter(pos, vel, dt, radius, height, wasGrounded, stepHeight = 0.42) {
    const result = this._res || (this._res = { grounded: false, surface: 'concrete', landed: 0, blocked: false });
    result.landed = 0; result.blocked = false;
    const dist = Math.hypot(vel.x, vel.z) * dt;
    const steps = Math.max(1, Math.ceil(dist / (radius * 0.5)));
    const sdt = dt / steps;
    const cand = this._cand || (this._cand = []);
    const reach = dist + radius + 0.2;
    this.query(pos.x - reach, pos.z - reach, pos.x + reach, pos.z + reach, cand);

    for (let s = 0; s < steps; s++) {
      pos.x += vel.x * sdt; pos.z += vel.z * sdt;
      for (let iter = 0; iter < 3; iter++) {
        let pushed = false;
        for (const b of cand) {
          if (b.max.y <= pos.y + (wasGrounded ? stepHeight : 0.05) || b.min.y >= pos.y + height) continue;
          const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
          const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
          let dx = pos.x - cx, dz = pos.z - cz; const d2 = dx * dx + dz * dz;
          if (d2 >= radius * radius) continue;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2), push = radius - d;
            pos.x += dx / d * push; pos.z += dz / d * push;
            // remove velocity into the wall so we slide along it
            const nx = dx / d, nz = dz / d, vn = vel.x * nx + vel.z * nz;
            if (vn < 0) { vel.x -= vn * nx; vel.z -= vn * nz; }
          } else {
            // centre inside box: push out along the shallowest axis
            const l = pos.x - b.min.x, r = b.max.x - pos.x, n = pos.z - b.min.z, f = b.max.z - pos.z;
            const m = Math.min(l, r, n, f);
            if (m === l) pos.x = b.min.x - radius; else if (m === r) pos.x = b.max.x + radius;
            else if (m === n) pos.z = b.min.z - radius; else pos.z = b.max.z + radius;
          }
          if (b.body) b.body.push(-dx, -dz, 1.4);
          pushed = true; result.blocked = true;
        }
        if (!pushed) break;
      }
    }
    // keep inside map bounds
    const B = this.bounds;
    pos.x = Math.min(B.maxX - radius, Math.max(B.minX + radius, pos.x));
    pos.z = Math.min(B.maxZ - radius, Math.max(B.minZ + radius, pos.z));

    // vertical
    const prevY = pos.y;
    vel.y -= 19 * dt;
    let newY = pos.y + vel.y * dt;
    const r2 = radius * 0.8;
    let support = 0, surface = this.groundSurface || 'concrete', ceiling = Infinity;
    const allowStep = wasGrounded ? stepHeight : 0.06;
    for (const b of cand) {
      if (pos.x + r2 < b.min.x || pos.x - r2 > b.max.x || pos.z + r2 < b.min.z || pos.z - r2 > b.max.z) continue;
      if (b.max.y <= Math.max(prevY, newY) + allowStep && b.max.y > support) { support = b.max.y; surface = b.surface; }
      else if (b.min.y >= prevY + 0.1 && b.min.y < ceiling) ceiling = b.min.y;
    }
    if (newY + height > ceiling && vel.y > 0) { newY = ceiling - height; vel.y = 0; }
    if (newY <= support) {
      if (!wasGrounded) result.landed = -vel.y;
      newY = support; vel.y = 0; result.grounded = true;
    } else result.grounded = newY - support < 0.02 && vel.y <= 0;
    pos.y = newY; result.surface = surface;
    return result;
  }

  /** Is there free space for a standing character at pos? (used for un-crouch) */
  fits(pos, radius, height) {
    const cand = this.query(pos.x - radius, pos.z - radius, pos.x + radius, pos.z + radius, this._fit || (this._fit = []));
    for (const b of cand) {
      if (b.max.y <= pos.y + 0.05 || b.min.y >= pos.y + height) continue;
      const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x)), cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      if ((pos.x - cx) ** 2 + (pos.z - cz) ** 2 < radius * radius * 0.9) return false;
    }
    return true;
  }

  /** Ray vs static + dynamic boxes. Returns {distance, point, normal, box} or null. */
  raycast(origin, dir, maxDist = 200, out = {}) {
    const end = _v.copy(dir).multiplyScalar(maxDist).add(origin);
    const cand = this.query(Math.min(origin.x, end.x), Math.min(origin.z, end.z), Math.max(origin.x, end.x), Math.max(origin.z, end.z), this._rc || (this._rc = []));
    let best = maxDist, hit = null, axis = 0, sign = 1;
    // avoid 0 * Infinity = NaN for axis-aligned rays that start exactly on a box face
    const ix = 1 / (dir.x || 1e-12), iy = 1 / (dir.y || 1e-12), iz = 1 / (dir.z || 1e-12);
    for (const b of cand) {
      let t1 = (b.min.x - origin.x) * ix, t2 = (b.max.x - origin.x) * ix;
      let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2), ax = 0;
      t1 = (b.min.y - origin.y) * iy; t2 = (b.max.y - origin.y) * iy;
      let n = Math.min(t1, t2); if (n > tmin) { tmin = n; ax = 1; } tmax = Math.min(tmax, Math.max(t1, t2));
      t1 = (b.min.z - origin.z) * iz; t2 = (b.max.z - origin.z) * iz;
      n = Math.min(t1, t2); if (n > tmin) { tmin = n; ax = 2; } tmax = Math.min(tmax, Math.max(t1, t2));
      if (tmax < Math.max(tmin, 0) || tmin > best) continue;
      if (tmin < 0) continue; // ray starts inside: ignore this box
      best = tmin; hit = b; axis = ax; sign = [dir.x, dir.y, dir.z][ax] > 0 ? -1 : 1;
    }
    // ground plane
    if (dir.y < 0) { const tg = -origin.y / dir.y; if (tg >= 0 && tg < best) { best = tg; hit = { surface: this.groundSurface || 'concrete', ground: true }; axis = 1; sign = 1; } }
    if (!hit) return null;
    out.distance = best; out.box = hit;
    out.point = (out.point || new THREE.Vector3()).copy(dir).multiplyScalar(best).add(origin);
    out.normal = (out.normal || new THREE.Vector3()).set(0, 0, 0).setComponent(axis, sign);
    return out;
  }

  /** True if segment a->b is unobstructed. */
  lineOfSight(a, b) {
    const d = _los.subVectors(b, a); const len = d.length(); if (len < 1e-4) return true;
    d.multiplyScalar(1 / len);
    const h = this.raycast(a, d, len, _losHit);
    return !h || h.distance >= len - 0.05;
  }

  // ---------- dynamic props ----------
  addBody(mesh, half, { mass = 10, surface = 'metal', bounce = 0.25 } = {}) {
    const body = new DynamicBody(this, mesh, half, mass, surface, bounce);
    this.bodies.push(body);
    return body;
  }

  step(dt) {
    for (const body of this.bodies) body.update(dt);
  }
}
const _los = new THREE.Vector3(), _losHit = {};

class DynamicBody {
  constructor(physics, mesh, half, mass, surface, bounce) {
    this.physics = physics; this.mesh = mesh; this.half = half.clone(); this.mass = mass; this.bounce = bounce;
    this.vel = new THREE.Vector3(); this.spin = new THREE.Vector3(); this.sleep = 0;
    this.box = { min: new THREE.Vector3(), max: new THREE.Vector3(), surface, body: this, mark: 0 };
    this.updateBox();
  }
  updateBox() { const p = this.mesh.position; this.box.min.set(p.x - this.half.x, p.y, p.z - this.half.z); this.box.max.set(p.x + this.half.x, p.y + this.half.y * 2, p.z + this.half.z); }
  push(dx, dz, strength) {
    const l = Math.hypot(dx, dz) || 1;
    this.vel.x += dx / l * strength / Math.sqrt(this.mass) * 0.5; this.vel.z += dz / l * strength / Math.sqrt(this.mass) * 0.5;
    this.sleep = 0;
  }
  impulse(dir, strength) {
    this.vel.addScaledVector(dir, strength / this.mass); this.vel.y += strength / this.mass * 0.4;
    this.spin.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6).multiplyScalar(strength / this.mass * 0.3);
    this.sleep = 0;
  }
  update(dt) {
    if (this.sleep > 1) return;
    const p = this.mesh.position, v = this.vel;
    v.y -= 19 * dt;
    p.addScaledVector(v, dt);
    // collide with static boxes (minimum translation)
    this.updateBox();
    const cand = this.physics.query(this.box.min.x, this.box.min.z, this.box.max.x, this.box.max.z, this._c || (this._c = []));
    let onGround = false;
    if (p.y <= 0) { p.y = 0; if (v.y < -1) v.y = -v.y * this.bounce; else v.y = 0; onGround = true; }
    for (const b of cand) {
      if (b === this.box) continue;
      const ox = Math.min(this.box.max.x, b.max.x) - Math.max(this.box.min.x, b.min.x);
      const oy = Math.min(this.box.max.y, b.max.y) - Math.max(this.box.min.y, b.min.y);
      const oz = Math.min(this.box.max.z, b.max.z) - Math.max(this.box.min.z, b.min.z);
      if (ox <= 0 || oy <= 0 || oz <= 0) continue;
      if (oy < ox && oy < oz) {
        if (p.y + this.half.y > (b.min.y + b.max.y) / 2) { p.y += oy; onGround = true; if (v.y < 0) v.y = v.y < -1.5 ? -v.y * this.bounce : 0; }
        else { p.y -= oy; if (v.y > 0) v.y = 0; }
      } else if (ox < oz) { const s = p.x > (b.min.x + b.max.x) / 2 ? 1 : -1; p.x += ox * s; v.x = Math.abs(v.x) * s * this.bounce; if (b.body) b.body.push(-s, 0, 0.5); }
      else { const s = p.z > (b.min.z + b.max.z) / 2 ? 1 : -1; p.z += oz * s; v.z = Math.abs(v.z) * s * this.bounce; if (b.body) b.body.push(0, -s, 0.5); }
      this.updateBox();
    }
    if (onGround) {
      const f = Math.max(0, 1 - dt * 6); v.x *= f; v.z *= f; this.spin.multiplyScalar(Math.max(0, 1 - dt * 8));
      // settle rotation back upright smoothly
      this.mesh.rotation.x *= Math.max(0, 1 - dt * 5); this.mesh.rotation.z *= Math.max(0, 1 - dt * 5);
    }
    this.mesh.rotation.x += this.spin.x * dt; this.mesh.rotation.y += this.spin.y * dt; this.mesh.rotation.z += this.spin.z * dt;
    const B = this.physics.bounds;
    p.x = Math.min(B.maxX - this.half.x, Math.max(B.minX + this.half.x, p.x));
    p.z = Math.min(B.maxZ - this.half.z, Math.max(B.minZ + this.half.z, p.z));
    this.updateBox();
    this.sleep = onGround && v.lengthSq() < 0.01 && this.spin.lengthSq() < 0.01 ? this.sleep + dt : 0;
  }
}

/** Simple bouncing projectile (grenades). */
export class Projectile {
  constructor(physics, pos, vel, radius = 0.06) { this.physics = physics; this.pos = pos.clone(); this.vel = vel.clone(); this.radius = radius; this.bounces = 0; }
  update(dt, onBounce) {
    const steps = Math.max(1, Math.ceil(this.vel.length() * dt / 0.15));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vel.y -= 19 * h;
      const len = this.vel.length() * h; if (len < 1e-5) continue;
      const dir = _pd.copy(this.vel).normalize();
      const hit = this.physics.raycast(this.pos, dir, len + this.radius, _ph);
      if (hit) {
        this.pos.addScaledVector(dir, Math.max(0, hit.distance - this.radius));
        const vn = this.vel.dot(hit.normal);
        this.vel.addScaledVector(hit.normal, -vn * 1.45).multiplyScalar(0.62);
        this.bounces++; onBounce?.(Math.abs(vn), hit.box.surface);
      } else this.pos.addScaledVector(this.vel, h);
    }
  }
}
const _pd = new THREE.Vector3(), _ph = {};
