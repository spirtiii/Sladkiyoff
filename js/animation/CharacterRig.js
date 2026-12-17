import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Procedural tactical operator: one SkinnedMesh (single draw call) with a real bone hierarchy.
 * Every rigid part is skinned 100% to its bone. Per-vertex colour + roughness/metalness give
 * cloth, skin, plastic and metal looks within one material.
 */

// name, parent, rest offset relative to parent (model space, character faces +Z)
const BONES = [
  ['root', null, [0, 0, 0]],
  ['hips', 'root', [0, 0.98, 0]],
  ['spine', 'hips', [0, 0.12, 0]],
  ['chest', 'spine', [0, 0.2, 0]],
  ['neck', 'chest', [0, 0.22, 0]],
  ['head', 'neck', [0, 0.08, 0]],
  ['shoulderL', 'chest', [0.2, 0.15, 0]], ['elbowL', 'shoulderL', [0, -0.28, 0]], ['handL', 'elbowL', [0, -0.26, 0]],
  ['shoulderR', 'chest', [-0.2, 0.15, 0]], ['elbowR', 'shoulderR', [0, -0.28, 0]], ['handR', 'elbowR', [0, -0.26, 0]],
  ['thighL', 'hips', [0.1, -0.04, 0]], ['kneeL', 'thighL', [0, -0.44, 0]], ['footL', 'kneeL', [0, -0.44, 0]],
  ['thighR', 'hips', [-0.1, -0.04, 0]], ['kneeR', 'thighR', [0, -0.44, 0]], ['footR', 'kneeR', [0, -0.44, 0]],
  ['gun', 'chest', [-0.04, 0.06, 0.22]],
];
export const BONE_INDEX = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
export const LIMB = { upper: 0.28, lower: 0.26 };

export const OUTFITS = {
  operator: { label: 'ОПЕРАТОР', cloth: 0x46505c, cloth2: 0x363e48, vest: 0x3a3f36, helmet: 0x3c434b, skin: 0xc58c66, accent: 0x3fc9ff },
  desert: { label: 'ПУСТЫНЯ', cloth: 0xa58b62, cloth2: 0x8c7552, vest: 0x6d5f45, helmet: 0x8f7c58, skin: 0xb07a55, accent: 0x3fc9ff },
  urban: { label: 'ГОРОД', cloth: 0x5d6166, cloth2: 0x45484c, vest: 0x2b2d30, helmet: 0x3b3e42, skin: 0xd09a74, accent: 0x3fc9ff },
  forest: { label: 'ЛЕС', cloth: 0x4d5a3a, cloth2: 0x3b452c, vest: 0x39402c, helmet: 0x434c33, skin: 0x9c6a4a, accent: 0x3fc9ff },
  arctic: { label: 'АРКТИКА', cloth: 0xc9d0d6, cloth2: 0xaab3bb, vest: 0x7d868e, helmet: 0xdde3e8, skin: 0xe0b08f, accent: 0x3fc9ff },
  raider: { label: 'РЕЙДЕР', cloth: 0x4a3530, cloth2: 0x2e2421, vest: 0x262220, helmet: 0x1c1a19, skin: 0xa87050, accent: 0xff7a2a },
};

const geoCache = new Map();
function cached(key, fn) { if (!geoCache.has(key)) geoCache.set(key, fn()); return geoCache.get(key); }
const rbox = (w, h, d, r = 0.03) => cached(`rb${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r));
const capsule = (r, l) => cached(`cap${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 3, 8));
const cyl = (rt, rb, h, s = 10) => cached(`cy${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sphere = (r, ws = 12, hs = 10) => cached(`sp${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));

let sharedMaterial = null;
function characterMaterial() {
  if (sharedMaterial) return sharedMaterial;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.8 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRM; varying vec2 vRM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = aRM;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
  };
  m.customProgramCacheKey = () => 'sx-character';
  sharedMaterial = m;
  return m;
}

/** Builds the (cached per outfit) merged, skinned geometry. */
const geometryCache = new Map();
function buildGeometry(outfitId, weapon) {
  const key = outfitId + weapon;
  if (geometryCache.has(key)) return geometryCache.get(key);
  const o = OUTFITS[outfitId] || OUTFITS.operator;
  // absolute rest positions of bones
  const abs = {};
  for (const [name, parent, off] of BONES) abs[name] = new THREE.Vector3(...off).add(parent ? abs[parent] : new THREE.Vector3());
  const parts = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1);
  const add = (geo, bone, color, rough, metal, pos, rot = [0, 0, 0], scale = [1, 1, 1]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    e.set(...rot); q.setFromEuler(e); s.set(...scale);
    m4.compose(new THREE.Vector3(...pos).add(abs[bone]), q, s);
    g.applyMatrix4(m4);
    const n = g.attributes.position.count, c = new THREE.Color(color);
    const col = new Float32Array(n * 3), rm = new Float32Array(n * 2), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const bi = BONE_INDEX[bone];
    for (let i = 0; i < n; i++) {
      // subtle vertical shading variation keeps flat-coloured parts from looking plastic
      const y = g.attributes.position.getY(i), k = 0.93 + 0.07 * Math.sin(y * 40 + i * 0.1);
      col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
      rm[i * 2] = rough; rm[i * 2 + 1] = metal; si[i * 4] = bi; sw[i * 4] = 1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRM', new THREE.BufferAttribute(rm, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    parts.push(g);
  };
  const cloth = [o.cloth, 0.92, 0], cloth2 = [o.cloth2, 0.95, 0], vest = [o.vest, 0.8, 0.05], skin = [o.skin, 0.65, 0];
  const black = [0x161719, 0.6, 0.1], metalC = [0x2a2c2f, 0.35, 0.85], helmet = [o.helmet, 0.55, 0.1];

  // torso
  add(rbox(0.34, 0.24, 0.2, 0.06), 'hips', ...cloth2, [0, 0.02, 0]);
  add(rbox(0.3, 0.22, 0.19, 0.06), 'spine', ...cloth, [0, 0.08, 0]);
  add(rbox(0.4, 0.3, 0.24, 0.07), 'chest', ...cloth, [0, 0.08, 0]);
  add(rbox(0.42, 0.36, 0.28, 0.05), 'chest', ...vest, [0, 0.06, 0.01]);           // plate carrier
  add(rbox(0.1, 0.12, 0.06, 0.02), 'chest', ...vest, [-0.11, -0.04, 0.16]);       // pouches
  add(rbox(0.1, 0.12, 0.06, 0.02), 'chest', ...vest, [0, -0.04, 0.16]);
  add(rbox(0.1, 0.12, 0.06, 0.02), 'chest', ...vest, [0.11, -0.04, 0.16]);
  add(rbox(0.08, 0.14, 0.05, 0.02), 'chest', ...black, [0.14, 0.1, 0.15]);        // radio
  add(rbox(0.3, 0.32, 0.14, 0.05), 'chest', ...vest, [0, 0.04, -0.2]);            // backpack
  add(rbox(0.34, 0.06, 0.22, 0.02), 'hips', ...black, [0, 0.1, 0]);              // belt
  add(rbox(0.08, 0.1, 0.06, 0.02), 'hips', ...vest, [0.15, 0.04, 0.08]);
  // head
  add(capsule(0.055, 0.06), 'neck', ...skin, [0, 0.02, 0]);
  add(sphere(0.115), 'head', ...skin, [0, 0.1, 0.01], [0, 0, 0], [0.95, 1.1, 1]);
  add(sphere(0.12), 'head', ...cloth2, [0, 0.07, -0.005], [0, 0, 0], [0.97, 0.9, 1]);          // balaclava
  add(sphere(0.145, 14, 8), 'head', ...helmet, [0, 0.15, -0.01], [0, 0, 0], [1, 0.82, 1.08]);   // helmet
  add(rbox(0.2, 0.05, 0.05, 0.02), 'head', 0x0c0d0f, 0.1, 0.6, [0, 0.12, 0.12]);              // goggles
  add(rbox(0.06, 0.05, 0.04, 0.01), 'head', ...black, [0, 0.2, 0.12]);                         // NV mount
  add(rbox(0.02, 0.02, 0.02, 0.005), 'head', o.accent, 0.4, 0, [0.12, 0.17, 0.03]);           // IR strobe / team light
  // arms
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    add(capsule(0.06, 0.2), 'shoulder' + side, ...cloth, [0, -0.13, 0]);
    add(cyl(0.066, 0.066, 0.05), 'shoulder' + side, o.accent, 0.6, 0, [0, -0.06, 0]);           // team armband
    add(capsule(0.052, 0.19), 'elbow' + side, ...cloth, [0, -0.12, 0]);
    add(rbox(0.08, 0.09, 0.1, 0.02), 'hand' + side, ...black, [0, -0.04, 0.01]);                  // glove
    add(rbox(0.1, 0.1, 0.09, 0.03), 'shoulder' + side, ...vest, [sx * 0.01, 0.0, 0]);             // shoulder pad
    // legs
    add(capsule(0.08, 0.3), 'thigh' + side, ...cloth2, [0, -0.21, 0]);
    add(rbox(0.1, 0.14, 0.06, 0.02), 'thigh' + side, ...vest, [sx * 0.07, -0.2, 0.02]);          // thigh pouch
    add(capsule(0.066, 0.3), 'knee' + side, ...cloth2, [0, -0.2, 0]);
    add(rbox(0.12, 0.12, 0.08, 0.03), 'knee' + side, ...black, [0, 0.0, 0.06]);                   // knee pad
    add(rbox(0.12, 0.1, 0.26, 0.03), 'foot' + side, 0x2b231c, 0.75, 0, [0, 0.0, 0.05]);          // boot
    add(rbox(0.125, 0.03, 0.27, 0.01), 'foot' + side, 0x111111, 0.9, 0, [0, -0.05, 0.05]);       // sole
  }
  // weapon (rifle silhouette; AWP longer)
  const L = weapon === 'awp' ? 1.15 : 0.82;
  add(rbox(0.06, 0.09, L * 0.55, 0.01), 'gun', ...metalC, [0, 0, L * 0.12]);
  add(cyl(0.014, 0.014, L * 0.45, 8), 'gun', ...metalC, [0, 0.015, L * 0.6], [Math.PI / 2, 0, 0]);
  add(rbox(0.05, 0.07, 0.24, 0.01), 'gun', weapon === 'awp' ? 0x3c4a2f : 0x6b4428, 0.7, 0, [0, -0.01, -0.24]);       // stock
  add(rbox(0.045, 0.13, 0.06, 0.01), 'gun', ...black, [0, -0.1, 0.12], [0.25, 0, 0]);                                // magazine
  add(rbox(0.04, 0.09, 0.04, 0.01), 'gun', ...black, [0, -0.07, -0.02], [-0.3, 0, 0]);                               // grip
  if (weapon === 'awp') add(cyl(0.028, 0.028, 0.3, 10), 'gun', 0x111214, 0.3, 0.7, [0, 0.08, 0.12], [Math.PI / 2, 0, 0]);
  else add(rbox(0.03, 0.04, 0.08, 0.01), 'gun', ...black, [0, 0.07, 0.08]);

  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere(); merged.boundingSphere.radius = 1.4;
  geometryCache.set(key, { geometry: merged, abs });
  return geometryCache.get(key);
}

export class CharacterRig {
  constructor(outfit = 'operator', weapon = 'ak') {
    const { geometry, abs } = buildGeometry(outfit, weapon);
    this.bones = {};
    const boneList = [];
    for (const [name, parent, off] of BONES) {
      const b = new THREE.Bone(); b.name = name; b.position.set(...off);
      this.bones[name] = b; boneList.push(b);
      if (parent) this.bones[parent].add(b);
    }
    this.rest = Object.fromEntries(BONES.map(([n, , off]) => [n, new THREE.Vector3(...off)]));
    this.mesh = new THREE.SkinnedMesh(geometry, characterMaterial());
    this.mesh.add(this.bones.root);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = true;
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(boneList));
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    this.abs = abs;
  }
  dispose() { this.mesh.skeleton.dispose(); }
}
