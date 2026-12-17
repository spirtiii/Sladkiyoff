import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/*
 * First-person weapon models (original designs built from primitives) with gloved hands.
 * Coordinates are camera-local: +x right, +y up, -z forward. Each model exposes named parts:
 * `mag` (moves during reload), `muzzle` (flash position), `eject` (shell port), `slide`/`bolt`.
 */
const rb = (w, h, d, r = 0.004) => new RoundedBoxGeometry(w, h, d, 2, r);

export function viewMaterials(textures, skin, outfit) {
  const skinTex = textures.get('skin', skin);
  return {
    metal: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.8, roughness: 0.48, envMapIntensity: 0.45 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 1, roughness: 0.18, envMapIntensity: 1.4 }),
    paint: new THREE.MeshStandardMaterial({ map: skinTex, color: 0xffffff, metalness: skin === 'default' ? 0.7 : 0.3, roughness: 0.45, envMapIntensity: skin === 'default' ? 0.4 : 0.7 }),
    // AK furniture: classic wood for the default finish, painted for skins
    furn: skin === 'default' ? new THREE.MeshStandardMaterial({ map: textures.get('skin', 'wood'), color: 0xffffff, metalness: 0, roughness: 0.5, envMapIntensity: 0.5 }) : null,
    wood: new THREE.MeshStandardMaterial({ color: 0x6e4122, metalness: 0, roughness: 0.55, envMapIntensity: 0.6 }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x232527, metalness: 0.05, roughness: 0.6, envMapIntensity: 0.6 }),
    green: new THREE.MeshStandardMaterial({ color: 0x3d4b32, metalness: 0.1, roughness: 0.6, envMapIntensity: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x223844, metalness: 0.9, roughness: 0.05, envMapIntensity: 2 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8963c, metalness: 1, roughness: 0.25, envMapIntensity: 1.3 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0, roughness: 0.8 }),
    sleeve: new THREE.MeshStandardMaterial({ color: outfit?.cloth ?? 0x2c3440, metalness: 0, roughness: 0.95 }),
    nade: new THREE.MeshStandardMaterial({ color: 0x47522f, metalness: 0.2, roughness: 0.6 }),
  };
}

function part(group, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, name) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  if (name) m.name = name;
  group.add(m); return m;
}

const _up = new THREE.Vector3(0, 1, 0);
function arms(g, M, right, left) {
  // right hand on the grip, left hand forward on the handguard; forearms run back out of frame
  const hand = (p, rot, armDir) => {
    const h = new THREE.Group(); h.position.copy(p); h.rotation.set(...rot);
    part(h, rb(0.055, 0.035, 0.09, 0.012), M.glove, 0, 0, 0);
    part(h, rb(0.05, 0.03, 0.05, 0.01), M.glove, 0, -0.02, -0.04, 0.6);
    g.add(h);
    // forearm + sleeve in weapon space, pointing from the wrist toward the (off-screen) elbow
    const dir = new THREE.Vector3(...armDir).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(_up, dir);
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.1, 10), M.glove);
    wrist.position.copy(p).addScaledVector(dir, 0.07); wrist.quaternion.copy(q); g.add(wrist);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.036, 0.5, 12, 1, true), M.sleeve);
    sleeve.position.copy(p).addScaledVector(dir, 0.36); sleeve.quaternion.copy(q); g.add(sleeve);
    return h;
  };
  if (right) g.userData.rightHand = hand(right, [0.25, 0.25, -0.3], [0.45, -0.75, 0.65]);
  if (left) g.userData.leftHand = hand(left, [-0.15, -0.5, 0.55], [-0.55, -0.7, 0.55]);
}

export function buildViewmodel(type, M) {
  const g = new THREE.Group(); g.name = type;
  const F = M.furn || M.paint;
  const muzzle = new THREE.Object3D(); muzzle.name = 'muzzle';
  const eject = new THREE.Object3D(); eject.name = 'eject';
  if (type === 'ak') {
    part(g, rb(0.045, 0.07, 0.36), M.metal, 0, 0, -0.06);
    part(g, rb(0.043, 0.025, 0.3), M.paint, 0, 0.045, -0.04);                          // dust cover
    part(g, rb(0.05, 0.055, 0.17, 0.008), F, 0, 0.004, -0.31);                   // handguard
    part(g, rb(0.035, 0.03, 0.16, 0.006), F, 0, 0.045, -0.3);                    // upper handguard
    part(g, new THREE.CylinderGeometry(0.011, 0.011, 0.3, 10), M.metal, 0, 0.015, -0.5, Math.PI / 2);
    part(g, new THREE.CylinderGeometry(0.009, 0.009, 0.22, 8), M.metal, 0, 0.042, -0.4, Math.PI / 2); // gas tube
    part(g, new THREE.CylinderGeometry(0.017, 0.017, 0.05, 10), M.metal, 0, 0.015, -0.66, Math.PI / 2); // brake
    part(g, rb(0.012, 0.035, 0.012, 0.002), M.metal, 0, 0.045, -0.6);                  // front sight
    part(g, rb(0.03, 0.02, 0.04, 0.003), M.metal, 0, 0.06, -0.17);                     // rear sight
    const mag = new THREE.Group(); mag.name = 'mag'; mag.position.set(0, -0.06, -0.12);
    part(mag, rb(0.032, 0.12, 0.06, 0.006), M.paint, 0, -0.05, -0.01, 0.2);
    part(mag, rb(0.032, 0.09, 0.055, 0.006), M.paint, 0, -0.14, -0.04, 0.45);
    g.add(mag);
    part(g, rb(0.035, 0.09, 0.045, 0.008), M.polymer, 0, -0.07, 0.06, -0.3);            // grip
    part(g, rb(0.045, 0.06, 0.22, 0.01), F, 0, -0.03, 0.22, 0.12);               // stock
    part(g, rb(0.01, 0.02, 0.06, 0.002), M.steel, 0.026, 0.02, -0.05, 0, 0, 0, 'bolt'); // charging handle
    muzzle.position.set(0, 0.015, -0.7); eject.position.set(0.03, 0.03, -0.05);
    arms(g, M, new THREE.Vector3(0.0, -0.09, 0.07), new THREE.Vector3(-0.01, -0.03, -0.3));
    g.userData = { ...g.userData, base: new THREE.Vector3(0.13, -0.15, -0.36), ads: new THREE.Vector3(0, -0.105, -0.3), adsZoom: 1.35, reloadTime: 2.3, kick: 0.045 };
  } else if (type === 'glock') {
    part(g, rb(0.032, 0.035, 0.19, 0.006), M.paint, 0, 0.02, -0.07, 0, 0, 0, 'slide');
    part(g, rb(0.03, 0.03, 0.17, 0.005), M.polymer, 0, -0.008, -0.065);
    part(g, rb(0.03, 0.11, 0.05, 0.008), M.polymer, 0, -0.07, 0.0, -0.22);
    part(g, rb(0.006, 0.012, 0.006, 0.001), M.steel, 0, 0.042, -0.155);
    part(g, rb(0.02, 0.01, 0.01, 0.002), M.steel, 0, 0.042, 0.01);
    part(g, new THREE.TorusGeometry(0.018, 0.004, 6, 12, Math.PI), M.polymer, 0, -0.03, -0.04, 0, Math.PI / 2, Math.PI);
    const mag = new THREE.Group(); mag.name = 'mag'; mag.position.set(0, -0.08, 0.005);
    part(mag, rb(0.026, 0.09, 0.04, 0.004), M.polymer, 0, -0.03, 0, -0.22); g.add(mag);
    muzzle.position.set(0, 0.02, -0.17); eject.position.set(0.02, 0.03, -0.05);
    arms(g, M, new THREE.Vector3(0.0, -0.08, 0.02), new THREE.Vector3(-0.03, -0.09, 0.03));
    g.userData = { ...g.userData, base: new THREE.Vector3(0.12, -0.13, -0.3), ads: new THREE.Vector3(0, -0.085, -0.28), adsZoom: 1.2, reloadTime: 1.7, kick: 0.035 };
  } else if (type === 'awp') {
    part(g, rb(0.05, 0.07, 0.42), M.green, 0, 0, -0.05);
    part(g, rb(0.055, 0.085, 0.3, 0.012), M.green, 0, -0.02, 0.3, 0.08);                 // stock
    part(g, rb(0.06, 0.02, 0.12, 0.01), M.polymer, 0, 0.02, 0.38);                        // cheek rest
    part(g, new THREE.CylinderGeometry(0.014, 0.012, 0.55, 10), M.metal, 0, 0.02, -0.52, Math.PI / 2);
    part(g, new THREE.CylinderGeometry(0.024, 0.024, 0.07, 10), M.metal, 0, 0.02, -0.8, Math.PI / 2);
    part(g, new THREE.CylinderGeometry(0.028, 0.028, 0.24, 14), M.metal, 0, 0.085, -0.06, Math.PI / 2); // scope
    part(g, new THREE.CylinderGeometry(0.036, 0.028, 0.06, 14), M.metal, 0, 0.085, -0.2, Math.PI / 2);
    part(g, new THREE.CylinderGeometry(0.033, 0.028, 0.05, 14), M.metal, 0, 0.085, 0.08, Math.PI / 2);
    part(g, new THREE.CircleGeometry(0.03, 16), M.glass, 0, 0.085, -0.231);
    part(g, rb(0.02, 0.04, 0.02), M.metal, 0, 0.055, -0.12); part(g, rb(0.02, 0.04, 0.02), M.metal, 0, 0.055, 0.0);
    const bolt = new THREE.Group(); bolt.name = 'bolt'; bolt.position.set(0.035, 0.02, 0.08);
    part(bolt, new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6), M.steel, 0.02, 0, 0, 0, 0, Math.PI / 2);
    part(bolt, new THREE.SphereGeometry(0.012, 8, 6), M.steel, 0.05, 0, 0); g.add(bolt);
    const mag = new THREE.Group(); mag.name = 'mag'; mag.position.set(0, -0.05, 0.02);
    part(mag, rb(0.04, 0.05, 0.09, 0.005), M.polymer, 0, -0.02, 0); g.add(mag);
    part(g, rb(0.035, 0.09, 0.045, 0.008), M.polymer, 0, -0.07, 0.13, -0.35);
    muzzle.position.set(0, 0.02, -0.85); eject.position.set(0.03, 0.03, 0.05);
    arms(g, M, new THREE.Vector3(0.0, -0.09, 0.14), new THREE.Vector3(-0.01, -0.04, -0.28));
    g.userData = { ...g.userData, base: new THREE.Vector3(0.14, -0.16, -0.4), ads: new THREE.Vector3(0, -0.085, -0.25), adsZoom: 3.4, reloadTime: 3.1, kick: 0.09 };
  } else if (type === 'knife') {
    const blade = new THREE.Shape(); blade.moveTo(0, 0); blade.lineTo(0.2, 0); blade.quadraticCurveTo(0.24, 0.005, 0.25, 0.022); blade.lineTo(0.17, 0.034); blade.lineTo(0, 0.034); blade.lineTo(0, 0);
    const bg = new THREE.ExtrudeGeometry(blade, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
    bg.translate(0, -0.017, -0.003);
    const bm = part(g, bg, M.steel, 0, 0, -0.06, 0, Math.PI / 2, 0); bm.rotation.set(0, Math.PI / 2, 0);
    part(g, rb(0.026, 0.03, 0.12, 0.01), M.polymer, 0, 0, 0.03);
    part(g, rb(0.06, 0.012, 0.016, 0.003), M.metal, 0, 0, -0.035);
    arms(g, M, new THREE.Vector3(0, -0.02, 0.04), null);
    g.userData = { ...g.userData, base: new THREE.Vector3(0.15, -0.16, -0.3), ads: new THREE.Vector3(0.15, -0.16, -0.3), adsZoom: 1, reloadTime: 0, kick: 0 };
    g.rotation.set(0.2, 0.25, -0.2);
  } else if (type === 'grenade') {
    part(g, new THREE.SphereGeometry(0.035, 14, 10), M.nade, 0, 0, 0);
    part(g, new THREE.CylinderGeometry(0.016, 0.016, 0.025, 10), M.metal, 0, 0.04, 0);
    part(g, rb(0.012, 0.06, 0.01, 0.003), M.steel, 0.022, 0.02, 0, 0, 0, -0.25, 'spoon');
    part(g, new THREE.TorusGeometry(0.012, 0.0025, 6, 12), M.steel, -0.02, 0.05, 0, 0, Math.PI / 2, 0, 'pin');
    arms(g, M, new THREE.Vector3(0.0, -0.03, 0.03), null);
    g.userData = { ...g.userData, base: new THREE.Vector3(0.14, -0.14, -0.3), ads: new THREE.Vector3(0.14, -0.14, -0.3), adsZoom: 1, reloadTime: 0, kick: 0 };
  }
  g.add(muzzle, eject);
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  return g;
}
