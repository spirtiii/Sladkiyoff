import { ground, perimeter, P } from './common.js';
import * as THREE from 'three';

const R90 = Math.PI / 2;

/** Adobe / sandstone house. Solid unless `enter` is set. */
function house(b, x0, z0, x1, z1, h, mat, { enter = false, open = {}, shutters = true } = {}) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  if (enter) {
    b.slab(cx, cz, w, d, 'planks', 0.03, 0.05, { collide: false });
    b.room(x0, z0, x1, z1, h, 0.4, mat, open);
    b.box(cx, h, cz, w + 0.3, 0.3, d + 0.3, mat);
    P.ceilingLamp(b, cx, h - 0.05, cz, true, 1, false);
    b.zone('indoor', x0, z0, x1, z1, { reverb: 0.5 });
  } else b.box(cx, 0, cz, w, h, d, mat);
  // parapet
  b.box(cx, h + (enter ? 0.3 : 0), z0 + 0.12, w, 0.5, 0.24, mat, { collide: false });
  b.box(cx, h + (enter ? 0.3 : 0), z1 - 0.12, w, 0.5, 0.24, mat, { collide: false });
  b.box(x0 + 0.12, h + (enter ? 0.3 : 0), cz, 0.24, 0.5, d, mat, { collide: false });
  b.box(x1 - 0.12, h + (enter ? 0.3 : 0), cz, 0.24, 0.5, d, mat, { collide: false });
  // roof beams (vigas) poking out of the façade
  const viga = () => new THREE.CylinderGeometry(0.08, 0.09, 0.6, 7).rotateX(R90);
  for (let x = x0 + 0.8; x < x1 - 0.4; x += 1.2) {
    b.instance('viga', viga, 'woodDark', x, h - 0.35, z0 - 0.25, {});
    b.instance('viga', viga, 'woodDark', x, h - 0.35, z1 + 0.25, {});
  }
  // shuttered windows / doors as façade detail
  if (shutters) {
    for (let x = x0 + 1.5; x < x1 - 1; x += b.r(2.6, 3.6)) {
      if (b.rand() < 0.65) b.box(x, h * 0.55, z0 - 0.04, 0.9, 1.1, 0.08, 'woodDark', { collide: false, shadow: false });
      if (b.rand() < 0.65) b.box(x, h * 0.55, z1 + 0.04, 0.9, 1.1, 0.08, 'woodDark', { collide: false, shadow: false });
    }
    for (let z = z0 + 1.5; z < z1 - 1; z += b.r(2.6, 3.6)) {
      if (b.rand() < 0.5) b.box(x0 - 0.04, h * 0.55, z, 0.08, 1.1, 0.9, 'woodDark', { collide: false, shadow: false });
      if (b.rand() < 0.5) b.box(x1 + 0.04, h * 0.55, z, 0.08, 1.1, 0.9, 'woodDark', { collide: false, shadow: false });
    }
  }
}

function arch(b, x, z, span, alongX = true, h = 3.4) {
  if (alongX) { b.box(x - span / 2 - 0.4, 0, z, 0.8, h + 0.8, 1, 'sandstone'); b.box(x + span / 2 + 0.4, 0, z, 0.8, h + 0.8, 1, 'sandstone'); b.box(x, h, z, span + 1.6, 0.8, 1, 'sandstone', { collide: false }); }
  else { b.box(x, 0, z - span / 2 - 0.4, 1, h + 0.8, 0.8, 'sandstone'); b.box(x, 0, z + span / 2 + 0.4, 1, h + 0.8, 0.8, 'sandstone'); b.box(x, h, z, 1, 0.8, span + 1.6, 'sandstone', { collide: false }); }
}

function lantern(b, x, y, z, priority = 1) {
  b.box(x, y, z, 0.22, 0.32, 0.22, 'lampWarm', { collide: false, shadow: false });
  b.box(x, y + 0.32, z, 0.28, 0.06, 0.28, 'darkMetal', { collide: false, shadow: false });
  b.light(x, y, z, 0xffb870, 14, 9, priority);
}

export default {
  id: 'desert', name: 'DESERT', title: 'Старый город «Мираж»',
  desc: 'Песчаные улочки, дворики и рыночная площадь под палящим солнцем.',
  sky: 'kloofendal_43d_clear_puresky', env: 'kloofendal_43d_clear_puresky', skyIntensity: 1.0, envIntensity: 0.85,
  sun: { dir: [0.55, 0.78, -0.3], color: 0xfff0d8, intensity: 4.6 },
  hemi: { sky: 0x9cc4ff, ground: 0xd2a874, intensity: 0.55 },
  fog: { color: 0xe7d6bd, density: 0.0075 },
  exposure: 0.95,
  grade: { contrast: 1.1, saturation: 1.08, tint: [1.05, 1.0, 0.9], vignette: 0.28 },
  ambience: 'desert', groundSurface: 'sand',
  bounds: { minX: -38, maxX: 38, minZ: -38, maxZ: 38 },
  accent: '#f2b35a',
  materials: ['sand', 'sandstone', 'plaster', 'plasterWhite', 'planks', 'woodDark', 'concreteDark', 'plywood', 'pottery', 'palmLeaf', 'palmTrunk',
    'awningRed', 'awningBlue', 'awningSand', 'darkMetal', 'lampWarm', 'sandbag', 'cardboard', 'rustyMetal', 'steel', 'rubber', 'cable', 'redSteel', 'concrete', 'brick', 'fabric'],

  build(b) {
    ground(b, 'sand', -38, -38, 38, 38);
    perimeter(b, -38, -38, 38, 38, 6.5, 'sandstone');
    // paved plaza
    b.slab(0, 0, 18, 18, 'sandstone', 0.04, 0.06, { collide: false });

    // ---------------- houses (solid blocks frame the streets)
    house(b, -37.5, -37.5, -26, -24, 6, 'plaster');
    house(b, -22, -37.5, -12, -26, 5, 'plasterWhite');
    house(b, 9, -37.5, 19, -27, 6.5, 'sandstone');
    house(b, 23, -37.5, 37.5, -25, 5, 'plaster');
    house(b, -37.5, 24, -27, 37.5, 5.5, 'plasterWhite');
    house(b, -21, 27, -9, 37.5, 6, 'sandstone');
    house(b, 10, 26, 21, 37.5, 5, 'plasterWhite');
    house(b, 25, 24, 37.5, 37.5, 6.5, 'plaster');
    house(b, -31, -15, -19, -7, 5.5, 'sandstone');
    house(b, 19, 6, 30, 15, 5, 'sandstone');
    house(b, 30, -16, 37.5, -6, 4.5, 'plasterWhite');
    house(b, -37.5, 7, -31, 17, 4.5, 'plaster');

    // enterable houses (tactical interiors)
    house(b, 13, -17, 25, -8, 4.2, 'plasterWhite', { enter: true, open: {
      w: [{ at: -12.5, width: 1.4, height: 2.3 }], s: [{ at: 16, width: 1.4, height: 2.3 }, { at: 22, width: 1.6, height: 1.2, sill: 1.1 }],
      n: [{ at: 19, width: 1.6, height: 1.2, sill: 1.1 }], e: [{ at: -12.5, width: 1.4, height: 2.3 }] } });
    b.wall(19, -16.8, 19, -8.2, 4.2, 0.25, 'plaster', [{ at: -12.5, width: 1.3, height: 2.2 }]);
    house(b, -26, 7, -14, 17, 4.2, 'plaster', { enter: true, open: {
      e: [{ at: 12, width: 1.4, height: 2.3 }], n: [{ at: -20, width: 1.4, height: 2.3 }],
      s: [{ at: -23, width: 1.6, height: 1.2, sill: 1.1 }, { at: -17, width: 1.6, height: 1.2, sill: 1.1 }] } });
    for (const [x, z] of [[15, -15.5], [23, -9.5], [-24, 15.5], [-16, 9]]) P.crate(b, x, z, 0.9, 0);
    P.jar(b, 17.5, -9.5, 0.8); P.jar(b, -24.8, 8.5, 0.9);

    // ---------------- northern courtyard with gate
    b.wall(-8, -37.5, -8, -22, 3, 0.5, 'sandstone');
    b.wall(5, -37.5, 5, -22, 3, 0.5, 'sandstone');
    b.wall(-8, -22, 5, -22, 3, 0.5, 'sandstone', [{ at: -1.5, width: 3, height: 3 }]);
    house(b, -6, -37.5, 3, -31, 5.5, 'plaster', { shutters: true });
    P.palm(b, 2.5, -26, 6.5); P.jar(b, -6.5, -24, 1.1); P.jar(b, -5.6, -23.6, 0.8);
    P.crate(b, -5.5, -28.5); P.sandbags(b, 0, -26.5, 3, 0, 2);
    b.decal('rug', b.tex.get('stain', 3, '120,40,30'), -1.5, 0.01, -26, 3, 2, { opacity: 0.6 });
    b.poi(-1.5, -27);

    // ---------------- southern courtyard (market)
    b.wall(-5, 22, -5, 37.5, 3, 0.5, 'sandstone', [{ at: 30, width: 2.4, height: 2.8 }]);
    b.wall(6, 22, 6, 37.5, 3, 0.5, 'sandstone');
    for (const [x, z, a, m] of [[-2.5, 26, 0, 'awningRed'], [3, 26, 0, 'awningBlue'], [-2.5, 33, 0, 'awningSand'], [3, 33, 0, 'awningRed']]) {
      b.box(x, 0, z, 2.6, 0.9, 1.1, 'planks');
      for (const sx of [-1.2, 1.2]) b.box(x + sx, 0, z - 0.6, 0.08, 2.5, 0.08, 'woodDark', { collide: false });
      P.awning(b, x, 2.45, z, 3, 1.8, a, m);
      P.jar(b, x - 0.7, z + 0.9, 0.6);
    }
    P.crateStack(b, 1, 36, 2);
    b.poi(0, 29);

    // ---------------- plaza
    b.cylinder(0, 0, 0, 1.4, 0.9, 'sandstone', { segments: 20 });
    b.cylinder(0, 0.9, 0, 1.25, 0.05, 'darkMetal', { segments: 20, collide: false });
    for (const s of [-1, 1]) b.box(s * 0.9, 0.9, 0, 0.1, 1.8, 0.1, 'woodDark', { collide: false });
    b.box(0, 2.7, 0, 2, 0.12, 0.12, 'woodDark', { collide: false });
    for (const [x, z] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) { P.palm(b, x, z, b.r(5.5, 7.5)); b.cylinder(x, 0, z, 0.8, 0.45, 'sandstone', { segments: 14 }); }
    P.sandbags(b, -4, 4, 2.5, R90, 3); P.sandbags(b, 4, -4, 2.5, R90, 3);
    P.crate(b, 5, 3); P.crate(b, -5, -3, 1.1, 0.4);
    // cart
    b.box(-10, 0.5, 2, 1.4, 0.5, 2.4, 'planks'); b.cylinder(-10.8, 0.45, 2, 0.45, 0.08, 'woodDark', { axis: 'x', collide: false }); b.cylinder(-9.2, 0.45, 2, 0.45, 0.08, 'woodDark', { axis: 'x', collide: false });
    b.poi(0, -4); b.poi(-6, 0); b.poi(6, 0); b.poi(0, 6);

    // arches over streets
    arch(b, -10, -20, 3.4, true); arch(b, 10, 20, 3.6, true); arch(b, 28, 0, 3.4, false); arch(b, -28, -2, 4, false);

    // street furniture
    for (const [x, z] of [[-24, -22], [-14, -24], [12, -24], [26, -21], [-24, 21], [14, 22], [-14, 20], [26, 19]]) lantern(b, x, 3.1, z, 1);
    lantern(b, -1.5, 2.5, -22.6, 2); lantern(b, 0.5, 2.5, 21.6, 2);
    for (const [x, z, n] of [[-33, -20, 2], [33, 20, 3], [-12, -12, 1], [12, 13, 2], [30, -21, 1], [-30, 21, 2]]) P.crateStack(b, x, z, n);
    for (const [x, z] of [[-17, 3], [17, -4], [-34, 0], [34, 2], [9, -21], [-9, 20], [24, 18]]) P.jar(b, x, z, b.r(0.8, 1.1));
    P.barrel(b, 31, -3, 'rustyMetal'); P.barrel(b, -31, 3.5, 'rustyMetal');
    P.palm(b, -34, -32 + 52, 6); P.palm(b, 34, -20, 5.5); P.palm(b, -15, -32, 6);
    P.sandbags(b, -20, 0, 3, R90); P.sandbags(b, 21, 1, 3, R90);
    b.decal('rug2', b.tex.get('stain', 4, '40,60,110'), -20, 0.01, -3.5, 2.6, 1.6, { opacity: 0.5 });
    // cables between houses
    for (const [a, c] of [[[-12, 5, -26], [9, 5.5, -27]], [[-9, 5, 27], [10, 4.8, 26]], [[-19, 5, -7], [-14, 4, 7]], [[19, 4.8, 6], [25, 4, -8]]]) P.cable(b, new THREE.Vector3(...a), new THREE.Vector3(...c), 0.8);
    P.debris(b, -37, -37, 37, 37, 0.8, ['stone', 'paper', 'stain', 'leaves', 'brick']);
    P.stencil(b, -30, 0, 'A', 3.5, 0.2, 'rgba(200,60,40,0.7)'); P.stencil(b, 30, 0, 'B', 3.5, -0.3, 'rgba(200,60,40,0.7)');
    b.poi(-20, -4); b.poi(20, -2); b.poi(-12, -24); b.poi(12, 24); b.poi(30, 20); b.poi(-30, -20);

    for (let i = 0; i < 6; i++) b.spawn('A', -35.5, -9 + i * 2.8, -R90);
    for (let i = 0; i < 6; i++) b.spawn('B', 35.5, -4 + i * 2.8, R90);
  },
};
