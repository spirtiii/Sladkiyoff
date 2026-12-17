import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MaterialLibrary } from '../assets/MaterialLibrary.js';

const CHUNK = 24;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();

/** Deterministic RNG so maps look identical every time. */
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * Map construction toolkit.
 *  - static geometry is merged per material and per 24 m chunk (few draw calls, real frustum culling);
 *  - repeated small props use InstancedMesh;
 *  - all boxes get continuous world-space (tri-planar) UVs: textures never stretch;
 *  - ground-touching blocks automatically get soft contact shadows;
 *  - lights are requested with a priority and trimmed to the quality budget.
 */
export class MapBuilder {
  constructor({ scene, physics, materials, quality, seed = 1 }) {
    this.scene = scene; this.physics = physics; this.mats = materials; this.quality = quality;
    this.tex = materials.textures;
    this.rand = rng(seed);
    this.buckets = new Map();     // key -> {mat, geos[], shadow}
    this.instances = new Map();   // key -> {geo, mat, matrices[], shadow}
    this.decals = new Map();      // texKey -> {tex, matrices[], opts}
    this.lightRequests = [];
    this.spawns = { A: [], B: [] };
    this.pois = []; this.zones = []; this.dynamics = []; this.animated = []; this.beams = [];
    this.usedMaterials = new Set();
    this.root = new THREE.Group(); this.root.name = 'map';
    scene.add(this.root);
  }

  r(a = 0, b = 1) { return a + (b - a) * this.rand(); }
  pick(arr) { return arr[Math.floor(this.rand() * arr.length)]; }
  mat(name) { this.usedMaterials.add(name); return this.mats.get(name); }

  // ------------------------------------------------------------------ geometry
  /** Tri-planar world UVs so every surface has the same texel density. */
  static worldUV(geo, size) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
      if (ny >= nx && ny >= nz) uv.setXY(i, x / size, z / size);
      else if (nx >= nz) uv.setXY(i, (nor.getX(i) > 0 ? -z : z) / size, y / size);
      else uv.setXY(i, (nor.getZ(i) > 0 ? x : -x) / size, y / size);
    }
    uv.needsUpdate = true;
    return geo;
  }

  _bucket(matName, x, z, shadow = true) {
    const key = `${matName}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}|${shadow ? 1 : 0}`;
    if (!this.buckets.has(key)) this.buckets.set(key, { mat: this.mat(matName), geos: [], shadow });
    return this.buckets.get(key);
  }

  /** Adds pre-transformed geometry to the static merge buckets. */
  geometry(geo, matName, { shadow = true, worldUV = true } = {}) {
    geo.computeBoundingBox();
    const c = geo.boundingBox.getCenter(_p);
    if (worldUV && geo.attributes.uv) MapBuilder.worldUV(geo, MaterialLibrary.textureSize(matName));
    if (!geo.index) geo = toIndexed(geo);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    this._bucket(matName, c.x, c.z, shadow).geos.push(geo);
    return geo;
  }

  /**
   * Axis-aligned block. (x, z) = centre, y = bottom. Returns physics box.
   * opts: collide, shadow, ao, surface, rotY (only visual for non-colliding)
   */
  box(x, y, z, w, h, d, matName, opts = {}) {
    const { collide = true, shadow = true, ao = true, surface, rotY = 0 } = opts;
    const geo = new THREE.BoxGeometry(w, h, d);
    _m.makeRotationY(rotY).setPosition(x, y + h / 2, z);
    geo.applyMatrix4(_m);
    this.geometry(geo, matName, { shadow });
    let pbox = null;
    if (collide) {
      const rw = rotY % Math.PI !== 0 && Math.abs(Math.sin(rotY)) > 0.7 ? d : w, rd = rw === w ? d : w;
      pbox = this.physics.addBox(new THREE.Vector3(x - rw / 2, y, z - rd / 2), new THREE.Vector3(x + rw / 2, y + h, z + rd / 2), surface || MaterialLibrary.surfaceOf(matName));
      if (ao && y < 0.05 && h > 0.35) this.contactShadow(x, z, rw, rd, y);
    }
    return pbox;
  }

  /** Floor plate whose top surface is at y. */
  slab(x, z, w, d, matName, y = 0, thick = 0.12, opts = {}) {
    return this.box(x, y - thick, z, w, thick, d, matName, { ao: false, ...opts });
  }

  /** Axis-aligned wall from (x1,z1) to (x2,z2) with optional openings [{at, width, height, sill}]. */
  wall(x1, z1, x2, z2, h, t, matName, openings = [], opts = {}) {
    const alongX = Math.abs(z2 - z1) < 1e-3;
    const a0 = alongX ? Math.min(x1, x2) : Math.min(z1, z2), a1 = alongX ? Math.max(x1, x2) : Math.max(z1, z2);
    const fixed = alongX ? z1 : x1;
    const y0 = opts.y ?? 0;
    const seg = (s0, s1, yb, hh) => {
      if (s1 - s0 < 0.01 || hh < 0.01) return;
      const c = (s0 + s1) / 2, len = s1 - s0;
      if (alongX) this.box(c, yb, fixed, len, hh, t, matName, { ...opts, ao: yb < 0.05 });
      else this.box(fixed, yb, c, t, hh, len, matName, { ...opts, ao: yb < 0.05 });
    };
    let cur = a0;
    for (const o of [...openings].sort((p, q) => p.at - q.at)) {
      const s0 = o.at - o.width / 2, s1 = o.at + o.width / 2, sill = o.sill || 0;
      seg(cur, s0, y0, h);
      if (sill > 0) seg(s0, s1, y0, sill);
      seg(s0, s1, y0 + sill + o.height, h - sill - o.height);
      cur = s1;
    }
    seg(cur, a1, y0, h);
  }

  /** Rectangular room shell with doorways; returns nothing. walls: {n,s,e,w: openings[]} */
  room(x0, z0, x1, z1, h, t, matName, open = {}, opts = {}) {
    this.wall(x0, z0, x1, z0, h, t, matName, open.n || [], opts);
    this.wall(x0, z1, x1, z1, h, t, matName, open.s || [], opts);
    this.wall(x0, z0 + t / 2, x0, z1 - t / 2, h, t, matName, open.w || [], opts);
    this.wall(x1, z0 + t / 2, x1, z1 - t / 2, h, t, matName, open.e || [], opts);
  }

  cylinder(x, y, z, r, h, matName, { axis = 'y', segments = 14, collide = true, shadow = true, surface } = {}) {
    const geo = new THREE.CylinderGeometry(r, r, h, segments, 1);
    if (axis === 'x') geo.rotateZ(Math.PI / 2); else if (axis === 'z') geo.rotateX(Math.PI / 2);
    const cy = axis === 'y' ? y + h / 2 : y;
    geo.translate(x, cy, z);
    this.geometry(geo, matName, { shadow });
    if (collide) {
      const hx = axis === 'x' ? h / 2 : r, hy = axis === 'y' ? h / 2 : r, hz = axis === 'z' ? h / 2 : r;
      this.physics.addBox(new THREE.Vector3(x - hx, cy - hy, z - hz), new THREE.Vector3(x + hx, cy + hy, z + hz), surface || MaterialLibrary.surfaceOf(matName));
    }
  }

  /** Repeated small object rendered with one InstancedMesh per (key). */
  instance(key, geoFactory, matName, x, y, z, { rotY = 0, rotX = 0, rotZ = 0, scale = 1, shadow = true } = {}) {
    if (!this.instances.has(key)) this.instances.set(key, { geo: geoFactory(), mat: typeof matName === 'string' ? this.mat(matName) : matName, matrices: [], shadow });
    _e.set(rotX, rotY, rotZ); _q.setFromEuler(_e);
    _s.set(1, 1, 1).multiplyScalar(scale);
    if (Array.isArray(scale)) _s.set(...scale);
    this.instances.get(key).matrices.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s));
  }

  /** Flat or vertical decal. facing: 'up' | 'px' | 'nx' | 'pz' | 'nz' */
  decal(texKey, tex, x, y, z, w, h, { rot = 0, facing = 'up', lit = true, opacity = 1, emissive = false } = {}) {
    if (this.quality.decals < 1 && this.rand() > this.quality.decals && !emissive) return;
    if (!this.decals.has(texKey)) this.decals.set(texKey, { tex, matrices: [], lit, opacity, emissive });
    const e = { up: [-Math.PI / 2, 0, rot], px: [0, Math.PI / 2, rot], nx: [0, -Math.PI / 2, rot], pz: [0, 0, rot], nz: [0, Math.PI, rot] }[facing];
    _e.set(e[0], e[1], e[2], facing === 'up' ? 'XYZ' : 'YXZ'); _q.setFromEuler(_e);
    this.decals.get(texKey).matrices.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(w, h, 1)));
  }

  contactShadow(x, z, w, d, y = 0) {
    const tex = this.tex.get('aoGradient');
    const s = 0.55;
    this.decal('ao', tex, x, y + 0.012, z - d / 2 - s / 2, w + s * 0.6, s, { rot: 0, lit: false, opacity: 0.55 });
    this.decal('ao', tex, x, y + 0.012, z + d / 2 + s / 2, w + s * 0.6, s, { rot: Math.PI, lit: false, opacity: 0.55 });
    this.decal('ao', tex, x - w / 2 - s / 2, y + 0.012, z, d + s * 0.6, s, { rot: -Math.PI / 2, lit: false, opacity: 0.55 });
    this.decal('ao', tex, x + w / 2 + s / 2, y + 0.012, z, d + s * 0.6, s, { rot: Math.PI / 2, lit: false, opacity: 0.55 });
  }

  blobShadow(x, z, r, y = 0) { this.decal('blob', this.tex.get('blob'), x, y + 0.014, z, r * 2, r * 2, { lit: false, opacity: 0.7 }); }

  light(x, y, z, color, intensity, distance, priority = 1) { this.lightRequests.push({ x, y, z, color, intensity, distance, priority }); }

  /** Fake volumetric beam under a lamp (additive cone). */
  beam(x, y, z, radius, length, color = 0xffe6b8, opacity = 0.12) { this.beams.push({ x, y, z, radius, length, color, opacity }); }

  spawn(team, x, z, yaw = 0) { this.spawns[team].push({ x, z, yaw }); }
  poi(x, z) { this.pois.push(new THREE.Vector3(x, 0, z)); }
  zone(type, x0, z0, x1, z1, extra = {}) { this.zones.push({ type, min: new THREE.Vector3(Math.min(x0, x1), 0, Math.min(z0, z1)), max: new THREE.Vector3(Math.max(x0, x1), 50, Math.max(z0, z1)), ...extra }); }

  /** Pushable / shootable prop with physics body. */
  dynamic(mesh, half, opts) {
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    const body = this.physics.addBody(mesh, half, opts);
    this.dynamics.push(body);
    return body;
  }

  // ------------------------------------------------------------------ finalize
  finalize() {
    const q = this.quality;
    for (const { mat, geos, shadow } of this.buckets.values()) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      geos.forEach(g => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      this.root.add(mesh);
    }
    for (const [key, { geo, mat, matrices, shadow }] of this.instances) {
      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      matrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = shadow; im.receiveShadow = true; im.name = 'inst:' + key;
      im.computeBoundingSphere();
      this.root.add(im);
    }
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const [key, d] of this.decals) {
      const mat = d.lit
        ? new THREE.MeshStandardMaterial({ map: d.tex, transparent: true, depthWrite: false, roughness: 0.95, metalness: 0, opacity: d.opacity, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
        : new THREE.MeshBasicMaterial({ map: d.tex, transparent: true, depthWrite: false, opacity: d.opacity, color: d.emissive ? 0xffffff : 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: !d.emissive });
      const im = new THREE.InstancedMesh(plane, mat, d.matrices.length);
      d.matrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.receiveShadow = d.lit; im.renderOrder = 1; im.name = 'decal:' + key;
      im.computeBoundingSphere();
      this.root.add(im);
    }
    // lights: keep the highest-priority ones within budget
    this.lightRequests.sort((a, b) => b.priority - a.priority);
    this.lightRequests.slice(0, q.pointLights).forEach(l => {
      const pl = new THREE.PointLight(l.color, l.intensity, l.distance, 2);
      pl.position.set(l.x, l.y, l.z);
      this.root.add(pl);
    });
    // volumetric beams
    if (this.beams.length && q.decals > 0.5) {
      const beamTex = this.tex.get('beam');
      for (const b of this.beams) {
        const geo = new THREE.CylinderGeometry(b.radius * 0.15, b.radius, b.length, 18, 1, true);
        const mat = new THREE.MeshBasicMaterial({ map: beamTex, color: b.color, transparent: true, opacity: b.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        const m = new THREE.Mesh(geo, mat); m.position.set(b.x, b.y - b.length / 2, b.z);
        this.root.add(m);
      }
    }
    return this;
  }
}

function toIndexed(geo) {
  const n = geo.attributes.position.count, idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}
