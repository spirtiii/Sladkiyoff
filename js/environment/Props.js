import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Reusable, original environment props built from primitives. All functions take a MapBuilder.
 * Static props are merged into the map; repeated small ones are instanced; a few are dynamic.
 */
const R90 = Math.PI / 2;
const rot = (lx, lz, a) => [lx * Math.cos(a) + lz * Math.sin(a), -lx * Math.sin(a) + lz * Math.cos(a)];

/** Box in prop-local coordinates rotated by a (multiples of 90° keep colliders exact). */
function lbox(b, x, z, a, lx, ly, lz, w, h, d, mat, opts = {}) {
  const [ox, oz] = rot(lx, lz, a);
  return b.box(x + ox, ly, z + oz, w, h, d, mat, { rotY: a, ...opts });
}

export function crate(b, x, z, s = 1.1, a = 0, y = 0, mat = 'plywood') {
  b.box(x, y, z, s, s, s, mat, { rotY: a, ao: y < 0.05 });
  const t = 0.07, e = s / 2 - t / 2 + 0.012;
  for (const [ex, ez] of [[-e, -e], [e, -e], [-e, e], [e, e]]) lbox(b, x, z, a, ex, y, ez, t, s, t, 'woodDark', { collide: false });
  for (const yy of [y, y + s - t]) {
    lbox(b, x, z, a, 0, yy, -e, s + 0.02, t, t, 'woodDark', { collide: false });
    lbox(b, x, z, a, 0, yy, e, s + 0.02, t, t, 'woodDark', { collide: false });
    lbox(b, x, z, a, -e, yy, 0, t, t, s + 0.02, 'woodDark', { collide: false });
    lbox(b, x, z, a, e, yy, 0, t, t, s + 0.02, 'woodDark', { collide: false });
  }
}

export function crateStack(b, x, z, n = 3, a = 0) {
  const s = 1.1;
  crate(b, x, z, s, a);
  if (n > 1) crate(b, x + (a ? 0 : s + 0.04), z + (a ? s + 0.04 : 0), s, a);
  if (n > 2) crate(b, x + (a ? 0 : s / 2), z + (a ? s / 2 : 0), s, a + 0.0, s);
}

let barrelGeo = null;
function barrelGeometry() {
  if (barrelGeo) return barrelGeo;
  const body = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 18, 1); body.translate(0, 0.45, 0);
  const rings = [0.12, 0.45, 0.78].map(y => { const g = new THREE.TorusGeometry(0.305, 0.018, 6, 20); g.rotateX(R90); g.translate(0, y, 0); return g; });
  [body, ...rings].forEach(g => { g.deleteAttribute('uv'); });
  barrelGeo = mergeGeometries([body, ...rings]);
  return barrelGeo;
}

/** Physics barrel that can be pushed or shot. */
export function barrel(b, x, z, mat = 'redSteel', dynamic = true) {
  if (!dynamic) {
    b.instance('barrel-' + mat, barrelGeometry, mat, x, 0, z, { rotY: b.r(0, 6) });
    b.physics.addBox(new THREE.Vector3(x - 0.3, 0, z - 0.3), new THREE.Vector3(x + 0.3, 0.9, z + 0.3), 'metal');
    b.blobShadow(x, z, 0.5);
    return;
  }
  const mesh = new THREE.Mesh(barrelGeometry(), b.mat(mat));
  mesh.position.set(x, 0, z);
  b.dynamic(mesh, new THREE.Vector3(0.3, 0.45, 0.3), { mass: 14, surface: 'metal', bounce: 0.3 });
}

export function smallBox(b, x, z, s = 0.55, mat = 'cardboard', y = 0) {
  const geo = new THREE.BoxGeometry(s, s * 0.8, s); geo.translate(0, s * 0.4, 0);
  const mesh = new THREE.Mesh(geo, b.mat(mat));
  mesh.position.set(x, y, z); mesh.rotation.y = b.r(0, 1.5);
  b.dynamic(mesh, new THREE.Vector3(s / 2, s * 0.4, s / 2), { mass: 3, surface: 'wood', bounce: 0.2 });
}

/** ISO-style shipping container. a = 0 (long along z) or R90 (long along x). */
export function container(b, x, z, a = 0, mat = 'containerRed', y = 0, open = false) {
  const W = 2.44, H = 2.6, L = 6.06;
  const alongX = Math.abs(Math.sin(a)) > 0.5;
  const w = alongX ? L : W, d = alongX ? W : L;
  if (!open) b.box(x, y, z, w, H, d, mat, { ao: y < 0.05 });
  else {
    // open container: 3 walls + roof + floor, walk-in from the door end
    const t = 0.08;
    if (alongX) { b.box(x, y, z - d / 2 + t / 2, w, H, t, mat); b.box(x, y, z + d / 2 - t / 2, w, H, t, mat); b.box(x - w / 2 + t / 2, y, z, t, H, d, mat); }
    else { b.box(x - w / 2 + t / 2, y, z, t, H, d, mat); b.box(x + w / 2 - t / 2, y, z, t, H, d, mat); b.box(x, y, z - d / 2 + t / 2, w, H, t, mat); }
    b.box(x, y + H - t, z, w, t, d, mat, { collide: true });
    b.box(x, y, z, w - 0.1, 0.06, d - 0.1, 'planks', { ao: false });
  }
  // corner posts / castings
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(x + sx * (w / 2 - 0.07), y, z + sz * (d / 2 - 0.07), 0.16, H + 0.01, 0.16, 'darkMetal', { collide: false });
  }
  // door locking bars on the far end
  const endOff = (alongX ? w : d) / 2 + 0.03;
  for (let i = -2; i <= 2; i += 1.33) {
    if (alongX) b.box(x + endOff, y + 0.1, z + i * 0.45, 0.04, H - 0.2, 0.04, 'darkMetal', { collide: false });
    else b.box(x + i * 0.45, y + 0.1, z + endOff, 0.04, H - 0.2, 0.04, 'darkMetal', { collide: false });
  }
}

export function pallet(b, x, z, a = 0, y = 0) {
  for (const o of [-0.45, 0, 0.45]) lbox(b, x, z, a, o, y, 0, 0.1, 0.1, 1.2, 'woodDark', { collide: false });
  for (const o of [-0.5, -0.17, 0.17, 0.5]) lbox(b, x, z, a, 0, y + 0.1, o, 1.0, 0.03, 0.12, 'planks', { collide: false });
  b.physics.addBox(new THREE.Vector3(x - 0.55, y, z - 0.6), new THREE.Vector3(x + 0.55, y + 0.13, z + 0.6), 'wood');
}

export function sandbags(b, x, z, len = 3, a = 0, rows = 3) {
  const geo = () => { const g = new THREE.SphereGeometry(0.5, 10, 6); g.scale(0.55, 0.24, 0.3); return g; };
  const n = Math.round(len / 0.55);
  for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) {
    const l = -len / 2 + 0.28 + i * 0.55 + (r % 2) * 0.27;
    const [ox, oz] = rot(l, 0, a);
    b.instance('sandbag', geo, 'sandbag', x + ox, 0.12 + r * 0.22, z + oz, { rotY: a + b.r(-0.1, 0.1), rotZ: b.r(-0.05, 0.05) });
  }
  const alongX = Math.abs(Math.cos(a)) > 0.5;
  const w = alongX ? len : 0.4, d = alongX ? 0.4 : len;
  b.physics.addBox(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, rows * 0.22 + 0.1, z + d / 2), 'sand');
  b.contactShadow(x, z, w, d);
}

export function barrier(b, x, z, a = 0) {
  lbox(b, x, z, a, 0, 0, 0, 2.0, 0.3, 0.62, 'concrete', {});
  lbox(b, x, z, a, 0, 0.3, 0, 2.0, 0.55, 0.26, 'concrete', {});
  lbox(b, x, z, a, 0, 0.85, 0, 2.0, 0.08, 0.2, 'concrete', { collide: false });
}

export function car(b, x, z, a = 0, paint = 'carRed') {
  // a = 0: car points along +z
  const L = 4.3, W = 1.78;
  lbox(b, x, z, a, 0, 0.32, 0, W, 0.62, L, paint, {});                         // lower body
  lbox(b, x, z, a, 0, 0.94, -0.25, W - 0.16, 0.5, 2.1, 'glass', { collide: false }); // cabin glass
  lbox(b, x, z, a, 0, 1.42, -0.25, W - 0.24, 0.06, 1.9, paint, { collide: false }); // roof
  for (const s of [-1, 1]) lbox(b, x, z, a, s * (W / 2 - 0.11), 0.94, -0.25, 0.06, 0.5, 0.08, paint, { collide: false });
  lbox(b, x, z, a, 0, 0.3, L / 2 - 0.02, W - 0.1, 0.18, 0.08, 'chrome', { collide: false });
  lbox(b, x, z, a, 0, 0.3, -L / 2 + 0.02, W - 0.1, 0.18, 0.08, 'chrome', { collide: false });
  for (const s of [-1, 1]) {
    lbox(b, x, z, a, s * 0.62, 0.58, L / 2 + 0.005, 0.32, 0.12, 0.03, 'lampCool', { collide: false });
    lbox(b, x, z, a, s * 0.65, 0.6, -L / 2 - 0.005, 0.28, 0.1, 0.03, 'lampRed', { collide: false });
  }
  const wheel = () => { const g = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16); g.rotateZ(R90); return g; };
  for (const sx of [-1, 1]) for (const sz of [-1.32, 1.32]) {
    const [ox, oz] = rot(sx * (W / 2 - 0.08), sz, a);
    b.instance('wheel', wheel, 'rubber', x + ox, 0.33, z + oz, { rotY: a });
  }
  const alongZ = Math.abs(Math.cos(a)) > 0.5;
  b.physics.addBox(new THREE.Vector3(x - (alongZ ? W : L) / 2, 0, z - (alongZ ? L : W) / 2), new THREE.Vector3(x + (alongZ ? W : L) / 2, 1.45, z + (alongZ ? L : W) / 2), 'metal');
  b.blobShadow(x, z, 2.4);
}

export function streetLamp(b, x, z, a = 0, color = 0xffd9a0) {
  b.cylinder(x, 0, z, 0.08, 5.6, 'darkMetal', { segments: 10 });
  b.box(x, 0, z, 0.3, 0.4, 0.3, 'darkMetal', { collide: false });
  const [ax, az] = rot(0, 0.9, a);
  lbox(b, x, z, a, 0, 5.5, 0.45, 0.08, 0.08, 1.0, 'darkMetal', { collide: false });
  b.box(x + ax, 5.35, z + az, 0.36, 0.14, 0.6, 'darkMetal', { collide: false, rotY: a });
  b.box(x + ax, 5.31, z + az, 0.3, 0.04, 0.5, 'lampWarm', { collide: false, rotY: a, shadow: false });
  b.light(x + ax, 5.1, z + az, color, 35, 16, 2);
  b.beam(x + ax, 5.3, z + az, 2.4, 5.2, color, 0.06);
}

export function ceilingLamp(b, x, y, z, warm = true, priority = 1, beam = true) {
  b.box(x, y - 0.18, z, 0.9, 0.18, 0.4, 'darkMetal', { collide: false, shadow: false });
  b.box(x, y - 0.2, z, 0.8, 0.03, 0.3, warm ? 'lampWarm' : 'lampCool', { collide: false, shadow: false });
  b.box(x, y - 0.02, z, 0.03, 0.02 + 0.02, 0.03, 'cable', { collide: false });
  b.light(x, y - 0.5, z, warm ? 0xffd2a0 : 0xdfeeff, 28, 14, priority);
  if (beam) b.beam(x, y - 0.22, z, 2.2, Math.min(5.5, y - 0.3), warm ? 0xffe1b0 : 0xd9ecff, 0.07);
}

/** Horizontal pipe between two points (axis aligned) at height y with wall brackets. */
export function pipe(b, x0, z0, x1, z1, y, r = 0.12, mat = 'rustyMetal', collide = false) {
  const alongX = Math.abs(z1 - z0) < 1e-3;
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  b.cylinder((x0 + x1) / 2, y, (z0 + z1) / 2, r, len, mat, { axis: alongX ? 'x' : 'z', collide, segments: 12 });
  for (let s = 0; s <= len; s += 3) {
    const px = alongX ? Math.min(x0, x1) + s : x0, pz = alongX ? z0 : Math.min(z0, z1) + s;
    b.box(px, y - r - 0.05, pz, alongX ? 0.06 : r * 2.6, r * 2 + 0.1, alongX ? r * 2.6 : 0.06, 'darkMetal', { collide: false });
  }
}

export function vent(b, x0, z0, x1, z1, y, s = 0.6) {
  const alongX = Math.abs(z1 - z0) < 1e-3;
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  b.box(cx, y, cz, alongX ? len : s, s, alongX ? s : len, 'steel', { collide: false });
  for (let t = -len / 2; t <= len / 2; t += 1.5) b.box(alongX ? cx + t : cx, y - 0.03, alongX ? cz : cz + t, alongX ? 0.06 : s + 0.08, s + 0.06, alongX ? s + 0.08 : 0.06, 'darkMetal', { collide: false });
}

/** Sagging cable between two 3D points. */
export function cable(b, p0, p1, sag = 0.6, r = 0.015) {
  const pts = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3().lerpVectors(p0, p1, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0))); }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, r, 4, false);
  b.geometry(geo, 'cable', { shadow: false, worldUV: false });
}

/** Warehouse pallet racking with boxes (boxes are instanced). */
export function rack(b, x, z, len = 8, a = 0, levels = 3, depth = 1.1) {
  const alongX = Math.abs(Math.cos(a)) > 0.5;
  const H = levels * 1.6 + 0.4;
  const bays = Math.max(1, Math.round(len / 2.7));
  const bay = len / bays;
  for (let i = 0; i <= bays; i++) {
    const l = -len / 2 + i * bay;
    for (const s of [-1, 1]) {
      const [ox, oz] = rot(l, s * depth / 2, a);
      b.box(x + ox, 0, z + oz, 0.09, H, 0.09, 'blueSteel', { collide: false });
    }
  }
  for (let lv = 0; lv < levels; lv++) {
    const y = 0.25 + lv * 1.6;
    for (const s of [-1, 1]) lbox(b, x, z, a, 0, y, s * depth / 2, len, 0.12, 0.06, 'orangeSteel', { collide: false });
    lbox(b, x, z, a, 0, y + 0.12, 0, len, 0.04, depth, 'plywood', { collide: false });
    for (let i = 0; i < bays; i++) {
      if (b.rand() < 0.15) continue;
      const l = -len / 2 + (i + 0.5) * bay;
      const n = 1 + Math.floor(b.rand() * 3);
      for (let k = 0; k < n; k++) {
        const bw = 0.6 + b.rand() * 0.3, bh = 0.4 + b.rand() * 0.5;
        const [ox, oz] = rot(l + (k - (n - 1) / 2) * 0.8, b.r(-0.15, 0.15), a);
        b.instance('rackbox', () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; }, 'cardboard', x + ox, y + 0.16, z + oz, { rotY: b.r(-0.1, 0.1), scale: [bw, bh, Math.min(depth - 0.1, bw + 0.1)] });
      }
    }
  }
  const w = alongX ? len : depth, d = alongX ? depth : len;
  b.physics.addBox(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, H, z + d / 2), 'metal');
  b.contactShadow(x, z, w, d);
}

/** Straight stairs rising along +dir (0:+z, 1:+x, 2:-z, 3:-x). */
export function stairs(b, x, z, width, height, dir = 0, mat = 'metalPlate', stepH = 0.3) {
  const n = Math.ceil(height / stepH), run = 0.32;
  for (let i = 0; i < n; i++) {
    const h = (i + 1) * (height / n), off = i * run + run / 2;
    const dx = [0, 1, 0, -1][dir] * off, dz = [1, 0, -1, 0][dir] * off;
    const w = dir % 2 ? run : width, d = dir % 2 ? width : run;
    b.box(x + dx, 0, z + dz, w, h, d, mat, { ao: i === 0 });
  }
}

/** Elevated walkway with railings. */
export function catwalk(b, x, z, w, d, y, railSides = 'nsew') {
  b.slab(x, z, w, d, 'grate', y, 0.08);
  const posts = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) { const t = i / n; b.box(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, 0.05, 1.05, 0.05, 'yellowSteel', { collide: false, shadow: false }); }
    const alongX = Math.abs(z1 - z0) < 1e-3;
    for (const hh of [0.5, 1.0]) b.box((x0 + x1) / 2, y + hh, (z0 + z1) / 2, alongX ? len : 0.05, 0.05, alongX ? 0.05 : len, 'yellowSteel', { collide: false, shadow: false });
    // invisible collider so nobody falls off
    b.physics.addBox(new THREE.Vector3(Math.min(x0, x1) - 0.03, y, Math.min(z0, z1) - 0.03), new THREE.Vector3(Math.max(x0, x1) + 0.03, y + 1.05, Math.max(z0, z1) + 0.03), 'metal');
  };
  if (railSides.includes('n')) posts(x - w / 2, z - d / 2, x + w / 2, z - d / 2);
  if (railSides.includes('s')) posts(x - w / 2, z + d / 2, x + w / 2, z + d / 2);
  if (railSides.includes('w')) posts(x - w / 2, z - d / 2, x - w / 2, z + d / 2);
  if (railSides.includes('e')) posts(x + w / 2, z - d / 2, x + w / 2, z + d / 2);
  // support columns
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(x + sx * (w / 2 - 0.1), 0, z + sz * (d / 2 - 0.1), 0.14, y - 0.08, 0.14, 'yellowSteel', { collide: true });
}

/** Scatter of small debris: stones, cans, paper, cracks, stains within a rectangle. */
export function debris(b, x0, z0, x1, z1, density = 1, kinds = ['stone', 'paper', 'crack', 'stain', 'can']) {
  const area = Math.abs((x1 - x0) * (z1 - z0));
  const n = Math.round(area * 0.06 * density * b.quality.decals);
  const T = b.tex;
  for (let i = 0; i < n; i++) {
    const x = b.r(Math.min(x0, x1), Math.max(x0, x1)), z = b.r(Math.min(z0, z1), Math.max(z0, z1));
    const k = b.pick(kinds);
    if (k === 'stone') {
      for (let j = 0; j < 3; j++) b.instance('stone', () => new THREE.DodecahedronGeometry(0.06, 0), 'concreteDark', x + b.r(-0.4, 0.4), 0.02, z + b.r(-0.4, 0.4), { rotY: b.r(0, 6), rotX: b.r(0, 3), scale: b.r(0.5, 1.6), shadow: false });
    } else if (k === 'paper') {
      const s = Math.floor(b.r(1, 4));
      b.decal('paper' + s, T.get('paper', s), x, 0.006, z, 0.45, 0.45, { rot: b.r(0, 6) });
    } else if (k === 'crack') {
      const s = Math.floor(b.r(1, 4));
      b.decal('crack' + s, T.get('crack', s), x, 0.004, z, b.r(1.5, 3.5), b.r(1.5, 3.5), { rot: b.r(0, 6), opacity: 0.8 });
    } else if (k === 'stain') {
      const s = Math.floor(b.r(1, 3));
      b.decal('stain' + s, T.get('stain', s), x, 0.005, z, b.r(1.5, 4), b.r(1.5, 4), { rot: b.r(0, 6), opacity: 0.85 });
    } else if (k === 'oil') {
      b.decal('oil', T.get('stain', 9, '8,8,10'), x, 0.005, z, b.r(1, 2.5), b.r(1, 2.5), { rot: b.r(0, 6), opacity: 0.9 });
    } else if (k === 'can') {
      b.instance('can', () => { const g = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 8); g.rotateZ(R90); return g; }, 'steel', x, 0.033, z, { rotY: b.r(0, 6), shadow: false });
    } else if (k === 'brick') {
      b.instance('brickpiece', () => new THREE.BoxGeometry(0.2, 0.06, 0.1), 'brick', x, 0.03, z, { rotY: b.r(0, 6), shadow: false });
    } else if (k === 'leaves') {
      b.instance('leaf', () => { const g = new THREE.PlaneGeometry(0.12, 0.06); g.rotateX(-R90); return g; }, 'palmLeaf', x, 0.01, z, { rotY: b.r(0, 6), shadow: false });
    }
  }
}

/** Wall-mounted sign (decal-like plane). facing as in MapBuilder.decal */
export function sign(b, x, y, z, text, facing = 'pz', w = 1.4, colors = ['#d9a21c', '#151515'], stripes = false) {
  const tex = b.tex.get('sign', text, colors[0], colors[1], 256, 96, stripes);
  b.decal('sign:' + text + colors.join(), tex, x, y, z, w, w * 96 / 256, { facing });
}

export function stencil(b, x, z, text, size = 3, rot = 0, color) {
  b.decal('stencil:' + text, b.tex.get('stencil', text, color), x, 0.008, z, size, size, { rot, opacity: 0.9 });
}

export function palm(b, x, z, h = 6) {
  const segs = 7; let px = x, pz = z; const lean = b.r(0, 6), k = b.r(0.03, 0.08);
  for (let i = 0; i < segs; i++) {
    const r = 0.2 - i * 0.012;
    const nx = px + Math.cos(lean) * k * i, nz = pz + Math.sin(lean) * k * i;
    b.cylinder(nx, i * h / segs, nz, r, h / segs + 0.05, 'palmTrunk', { collide: i === 0, segments: 8, shadow: true });
    px = x; pz = z;
    if (i === segs - 1) { px = nx; pz = nz; }
  }
  const frond = () => { const g = new THREE.PlaneGeometry(0.7, 2.8, 1, 4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, -((y + 1.4) ** 2) * 0.12); } g.translate(0, 1.4, 0); g.rotateX(-1.1); return g; };
  for (let i = 0; i < 9; i++) b.instance('frond', frond, 'palmLeaf', px, h, pz, { rotY: i / 9 * Math.PI * 2 + b.r(-0.2, 0.2), rotX: 0, scale: b.r(0.85, 1.15) });
}

export function awning(b, x, y, z, w, d, a = 0, mat = 'awningRed') {
  lbox(b, x, z, a, 0, y, 0, w, 0.05, d, mat, { collide: false });
  lbox(b, x, z, a, 0, y - 0.25, d / 2, w, 0.3, 0.03, mat, { collide: false, shadow: false });
}

export function jar(b, x, z, s = 1) {
  const lathe = () => {
    const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.05 + Math.sin(t * Math.PI) * 0.22 + (t > 0.85 ? 0.05 : 0), t * 0.7)); }
    return new THREE.LatheGeometry(pts, 12);
  };
  b.instance('jar', lathe, 'pottery', x, 0, z, { scale: s, rotY: b.r(0, 6) });
  b.physics.addBox(new THREE.Vector3(x - 0.25 * s, 0, z - 0.25 * s), new THREE.Vector3(x + 0.25 * s, 0.7 * s, z + 0.25 * s), 'concrete');
  b.blobShadow(x, z, 0.35 * s);
}

export function dumpster(b, x, z, a = 0) {
  lbox(b, x, z, a, 0, 0.15, 0, 1.9, 1.1, 1.1, 'containerGreen', {});
  lbox(b, x, z, a, 0, 1.25, -0.05, 1.95, 0.06, 1.15, 'blackPlastic', { collide: false });
  for (const s of [-0.8, 0.8]) for (const t of [-0.45, 0.45]) { const [ox, oz] = rot(s, t, a); b.instance('caster', () => new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8).rotateX(R90), 'rubber', x + ox, 0.07, z + oz, { rotY: a, shadow: false }); }
}

export function bench(b, x, z, a = 0) {
  lbox(b, x, z, a, 0, 0.42, 0, 1.8, 0.05, 0.45, 'planks', { collide: false });
  lbox(b, x, z, a, 0, 0.55, -0.22, 1.8, 0.35, 0.05, 'planks', { collide: false });
  for (const s of [-0.75, 0.75]) lbox(b, x, z, a, s, 0, 0, 0.06, 0.42, 0.42, 'darkMetal', { collide: false });
  const alongX = Math.abs(Math.cos(a)) > 0.5;
  b.physics.addBox(new THREE.Vector3(x - (alongX ? 0.9 : 0.25), 0, z - (alongX ? 0.25 : 0.9)), new THREE.Vector3(x + (alongX ? 0.9 : 0.25), 0.47, z + (alongX ? 0.25 : 0.9)), 'wood');
}

export function hydrant(b, x, z) {
  b.cylinder(x, 0, z, 0.12, 0.7, 'redSteel', { segments: 10 });
  b.box(x, 0.45, z, 0.36, 0.08, 0.08, 'redSteel', { collide: false });
  b.blobShadow(x, z, 0.25);
}

export function cone(b, x, z) {
  b.instance('cone', () => new THREE.ConeGeometry(0.16, 0.5, 10).translate(0, 0.25, 0), 'orangeSteel', x, 0, z, { rotY: b.r(0, 6) });
}

export function bollard(b, x, z) {
  b.instance('bollard', () => new THREE.CylinderGeometry(0.09, 0.1, 0.9, 10).translate(0, 0.45, 0), 'darkMetal', x, 0, z);
  b.physics.addBox(new THREE.Vector3(x - 0.1, 0, z - 0.1), new THREE.Vector3(x + 0.1, 0.9, z + 0.1), 'metal');
}

export function acUnit(b, x, y, z, facing = 'pz') {
  const nrm = { pz: [0, 1], nz: [0, -1], px: [1, 0], nx: [-1, 0] }[facing];
  b.box(x + nrm[0] * 0.3, y, z + nrm[1] * 0.3, nrm[0] ? 0.6 : 0.9, 0.6, nrm[0] ? 0.9 : 0.6, 'whitePaint', { collide: false });
  b.box(x + nrm[0] * 0.61, y + 0.1, z + nrm[1] * 0.61, nrm[0] ? 0.02 : 0.5, 0.4, nrm[0] ? 0.5 : 0.02, 'darkMetal', { collide: false });
}

export function electricBox(b, x, y, z, facing = 'pz') {
  const nrm = { pz: [0, 1], nz: [0, -1], px: [1, 0], nx: [-1, 0] }[facing];
  b.box(x + nrm[0] * 0.12, y, z + nrm[1] * 0.12, nrm[0] ? 0.24 : 0.6, 0.8, nrm[0] ? 0.6 : 0.24, 'steel', { collide: false });
  b.decal('sign:⚡', b.tex.get('sign', '⚡ 380V', '#e8c21a', '#111', 256, 96, false), x + nrm[0] * 0.245, y + 0.55, z + nrm[1] * 0.245, 0.4, 0.15, { facing });
}

export function forklift(b, x, z, a = 0) {
  lbox(b, x, z, a, 0, 0.25, 0, 1.2, 0.9, 2.0, 'yellowSteel', {});
  lbox(b, x, z, a, 0, 1.15, -0.3, 1.1, 0.06, 1.2, 'darkMetal', { collide: false });
  for (const s of [-0.5, 0.5]) lbox(b, x, z, a, s, 1.15, -0.85, 0.06, 1.0, 0.06, 'darkMetal', { collide: false });
  for (const s of [-0.5, 0.5]) lbox(b, x, z, a, s, 1.15, 0.25, 0.06, 1.0, 0.06, 'darkMetal', { collide: false });
  for (const s of [-0.3, 0.3]) lbox(b, x, z, a, s, 0.05, 1.5, 0.12, 0.05, 1.0, 'darkMetal', { collide: false });
  lbox(b, x, z, a, 0, 0.05, 1.05, 0.9, 2.2, 0.08, 'darkMetal', { collide: false });
  const wheel = () => new THREE.CylinderGeometry(0.28, 0.28, 0.2, 14).rotateZ(R90);
  for (const s of [-0.62, 0.62]) for (const t of [-0.6, 0.6]) { const [ox, oz] = rot(s, t, a); b.instance('fwheel', wheel, 'rubber', x + ox, 0.28, z + oz, { rotY: a }); }
}

export function tires(b, x, z, n = 3) {
  for (let i = 0; i < n; i++) b.instance('tire', () => new THREE.TorusGeometry(0.3, 0.12, 8, 16).rotateX(R90), 'rubber', x, 0.12 + i * 0.24, z, { rotY: b.r(0, 6) });
  b.physics.addBox(new THREE.Vector3(x - 0.42, 0, z - 0.42), new THREE.Vector3(x + 0.42, n * 0.24, z + 0.42), 'wood');
}

export function trashBags(b, x, z, n = 3) {
  for (let i = 0; i < n; i++) b.instance('bag', () => new THREE.SphereGeometry(0.3, 10, 8).scale(1, 0.75, 0.9), 'blackPlastic', x + b.r(-0.4, 0.4), 0.2, z + b.r(-0.4, 0.4), { rotY: b.r(0, 6), scale: b.r(0.8, 1.15) });
}

/** Building façade window band: windows texture plane offset from wall. */
export function windowsOnWall(b, x, y, z, w, h, facing, seed = 1, warm = true) {
  const { map, emissive, rough } = b.tex.get('windows', seed, Math.max(1, Math.round(w / 1.6)), Math.max(1, Math.round(h / 3)), warm);
  const key = `win${seed}${warm}${w}${h}`;
  if (!b._winMats) b._winMats = new Map();
  if (!b._winMats.has(key)) {
    b._winMats.set(key, new THREE.MeshStandardMaterial({ map, emissiveMap: emissive, emissive: 0xffffff, emissiveIntensity: 1.6, roughnessMap: rough, roughness: 1, metalness: 0.3, envMapIntensity: 1.4, polygonOffset: true, polygonOffsetFactor: -1 }));
  }
  b.instance(key, () => new THREE.PlaneGeometry(1, 1), b._winMats.get(key), x, y, z, { rotY: { pz: 0, nz: Math.PI, px: R90, nx: -R90 }[facing], scale: [w, h, 1], shadow: false });
}

export function balcony(b, x, y, z, w, facing) {
  const nrm = { pz: [0, 1], nz: [0, -1], px: [1, 0], nx: [-1, 0] }[facing];
  const along = nrm[0] === 0;
  b.box(x + nrm[0] * 0.6, y, z + nrm[1] * 0.6, along ? w : 1.2, 0.15, along ? 1.2 : w, 'concrete', { collide: false });
  b.box(x + nrm[0] * 1.17, y + 0.15, z + nrm[1] * 1.17, along ? w : 0.05, 0.9, along ? 0.05 : w, 'glass', { collide: false, shadow: false });
  b.box(x + nrm[0] * 1.17, y + 1.03, z + nrm[1] * 1.17, along ? w : 0.07, 0.05, along ? 0.07 : w, 'chrome', { collide: false });
}
