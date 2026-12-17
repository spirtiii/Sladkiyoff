import * as THREE from 'three';

/*
 * Shared combat helpers: analytic hitboxes for every combatant (head sphere + body capsule),
 * which is far cheaper and more stable than raycasting skinned meshes.
 */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3();

export function headCenter(c, out = new THREE.Vector3()) {
  const h = c.standHeight ? c.standHeight() : 1.62;
  return out.set(c.pos.x, c.pos.y + h - 0.1, c.pos.z);
}

/** Ray vs sphere: returns distance or -1. */
function raySphere(o, d, center, r) {
  _w.subVectors(o, center);
  const b = _w.dot(d), cc = _w.lengthSq() - r * r, disc = b * b - cc;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : -1;
}

/** Ray vs vertical capsule segment [a,b] radius r (approximate entry distance). */
function rayCapsule(o, d, a, b, r) {
  const ba = _a.subVectors(b, a), oa = _b.subVectors(o, a);
  const baba = ba.dot(ba), bard = ba.dot(d), baoa = ba.dot(oa), rdoa = d.dot(oa), oaoa = oa.dot(oa);
  const A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba;
  const h = B * B - A * C;
  if (h >= 0 && A > 1e-8) {
    const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
    if (y > 0 && y < baba && t >= 0) return t;
    const oc = y <= 0 ? oa : _c.subVectors(o, b);
    const b2 = d.dot(oc), c2 = oc.dot(oc) - r * r, h2 = b2 * b2 - c2;
    if (h2 > 0) { const t2 = -b2 - Math.sqrt(h2); if (t2 >= 0) return t2; }
  }
  return -1;
}

const _head = new THREE.Vector3(), _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3();
/** Returns {distance, head} for the closest hit on combatant c, or null. */
export function rayHitCombatant(o, d, maxDist, c) {
  if (!c.alive) return null;
  // quick reject: distance from ray to combatant centre
  _w.set(c.pos.x - o.x, c.pos.y + 1 - o.y, c.pos.z - o.z);
  const along = _w.dot(d); if (along < -1 || along > maxDist + 1) return null;
  if (_w.lengthSq() - along * along > 2.2) return null;
  const h = c.standHeight ? c.standHeight() : 1.62;
  headCenter(c, _head);
  const th = raySphere(o, d, _head, 0.15);
  _p0.set(c.pos.x, c.pos.y + 0.25, c.pos.z); _p1.set(c.pos.x, c.pos.y + h - 0.32, c.pos.z);
  const tb = rayCapsule(o, d, _p0, _p1, 0.25);
  let best = null;
  if (th >= 0 && th <= maxDist) best = { distance: th, head: true };
  if (tb >= 0 && tb <= maxDist && (!best || tb < best.distance - 0.05)) best = { distance: tb, head: false, legs: (o.y + d.y * tb) - c.pos.y < 0.8 };
  return best;
}
