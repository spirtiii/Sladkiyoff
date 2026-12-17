import * as P from '../environment/Props.js';

/** Ground split into tiles so chunks can be frustum-culled. */
export function ground(b, mat, minX, minZ, maxX, maxZ, tile = 20) {
  for (let x = minX; x < maxX; x += tile) for (let z = minZ; z < maxZ; z += tile) {
    const w = Math.min(tile, maxX - x), d = Math.min(tile, maxZ - z);
    b.slab(x + w / 2, z + d / 2, w, d, mat, 0, 0.3, { collide: false });
  }
}

/** Tall perimeter so the play space is closed. */
export function perimeter(b, minX, minZ, maxX, maxZ, h, mat, t = 1) {
  b.wall(minX - t / 2, minZ - t / 2, maxX + t / 2, minZ - t / 2, h, t, mat);
  b.wall(minX - t / 2, maxZ + t / 2, maxX + t / 2, maxZ + t / 2, h, t, mat);
  b.wall(minX - t / 2, minZ, minX - t / 2, maxZ, h, t, mat);
  b.wall(maxX + t / 2, minZ, maxX + t / 2, maxZ, h, t, mat);
  // coping on top of the wall
  b.box((minX + maxX) / 2, h, minZ - t / 2, maxX - minX + 2 * t + 0.2, 0.2, t + 0.2, 'concreteDark', { collide: false });
  b.box((minX + maxX) / 2, h, maxZ + t / 2, maxX - minX + 2 * t + 0.2, 0.2, t + 0.2, 'concreteDark', { collide: false });
  b.box(minX - t / 2, h, (minZ + maxZ) / 2, t + 0.2, 0.2, maxZ - minZ, 'concreteDark', { collide: false });
  b.box(maxX + t / 2, h, (minZ + maxZ) / 2, t + 0.2, 0.2, maxZ - minZ, 'concreteDark', { collide: false });
}

/** Painted dashed lane markings along a road. */
export function laneMarks(b, x0, z0, x1, z1) {
  const tex = b.tex.get('sign', ' ', '#e9e4d6', '#e9e4d6', 64, 16);
  const alongX = Math.abs(z1 - z0) < 1e-3;
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  for (let s = 1; s < len; s += 4) {
    const x = alongX ? Math.min(x0, x1) + s : x0, z = alongX ? z0 : Math.min(z0, z1) + s;
    b.decal('lane', tex, x, 0.012, z, alongX ? 2 : 0.15, alongX ? 0.15 : 2, { opacity: 0.85 });
  }
}

export { P };
