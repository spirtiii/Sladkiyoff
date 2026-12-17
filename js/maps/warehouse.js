import { ground, P } from './common.js';
import * as THREE from 'three';

const R90 = Math.PI / 2;

function stripe(b, x, z, w, d) {
  b.decal('stripe', b.tex.get('sign', ' ', '#d9b21c', '#d9b21c', 64, 16), x, 0.011, z, w, d, { opacity: 0.8 });
}

export default {
  id: 'warehouse', name: 'WAREHOUSE', title: 'Логистический склад «Узел-7»',
  desc: 'Гигантский склад: стеллажи, погрузочные доки и офисный антресоль.',
  sky: 'kloofendal_48d_partly_cloudy_puresky', env: 'empty_warehouse_01', skyIntensity: 1.0, envIntensity: 0.7,
  sun: { dir: [0.32, 0.9, 0.22], color: 0xfff1dc, intensity: 3.2 },
  hemi: { sky: 0xc8d4e0, ground: 0x4a4440, intensity: 0.32 },
  fog: { color: 0x9a9890, density: 0.012 },
  exposure: 1.1,
  grade: { contrast: 1.1, saturation: 0.92, tint: [1.0, 1.0, 1.03], vignette: 0.36 },
  ambience: 'warehouse', groundSurface: 'concrete', indoor: true,
  bounds: { minX: -32, maxX: 32, minZ: -26, maxZ: 26 },
  accent: '#ffd23a',
  materials: ['concreteFloor', 'factoryWall', 'concrete', 'concreteDark', 'corrugatedBlue', 'shutter', 'glass', 'yellowSteel', 'darkMetal', 'steel', 'blueSteel', 'orangeSteel',
    'plywood', 'woodDark', 'planks', 'cardboard', 'grate', 'metalPlate', 'rustyMetal', 'redSteel', 'lampWarm', 'lampCool', 'cable', 'rubber', 'blackPlastic', 'painted', 'whitePaint', 'containerBlue', 'containerRed'],

  build(b) {
    const X0 = -32, X1 = 32, Z0 = -26, Z1 = 26, H = 10;
    ground(b, 'concreteFloor', X0, Z0, X1, Z1, 16);
    b.room(X0, Z0, X1, Z1, H, 1, 'factoryWall');
    // roof with skylight strips
    for (let x = X0; x < X1; x += 8) {
      b.box(x + 3, H, 0, 6, 0.4, Z1 - Z0 + 2, 'corrugatedBlue');
      b.box(x + 7, H + 0.4, 0, 2, 0.05, Z1 - Z0, 'glass', { collide: false, shadow: false });
      b.box(x + 7, H, 0, 2.2, 0.05, 0.3, 'darkMetal', { collide: false });
    }
    // columns + trusses
    for (let x = -24; x <= 24; x += 8) {
      for (let z = -16; z <= 16; z += 8) {
        if (x >= 20 && z <= -12) continue;
        b.box(x, 0, z, 0.45, H, 0.45, 'yellowSteel');
        b.box(x, 0, z, 0.7, 0.9, 0.7, 'concreteDark');
      }
      b.box(x, H - 0.8, 0, 0.3, 0.8, Z1 - Z0, 'darkMetal', { collide: false });
    }
    for (let z = -16; z <= 16; z += 8) b.box(0, H - 1.1, z, X1 - X0, 0.25, 0.25, 'darkMetal', { collide: false });

    // ---------------- racks
    P.rack(b, -12, -18, 14, 0, 3); P.rack(b, -12, -10, 14, 0, 3);
    P.rack(b, -10, 10, 12, 0, 3); P.rack(b, -10, 18, 12, 0, 3);
    P.rack(b, 6, -18, 14, 0, 3); P.rack(b, 6, -10, 12, 0, 2);
    P.rack(b, 8, 10, 14, 0, 3); P.rack(b, 8, 18, 14, 0, 3);
    for (const z of [-14, 14]) { stripe(b, -12, z, 14, 0.12); stripe(b, 7, z, 14, 0.12); }
    stripe(b, 0, -3.2, 60, 0.15); stripe(b, 0, 3.2, 60, 0.15);

    // ---------------- main aisle props
    P.forklift(b, -4, 1.2, R90); P.forklift(b, 14, -1.5, -R90);
    for (const [x, z] of [[-18, -2], [-17, 1.5], [4, -2.2], [20, 2], [-22, 6]]) { P.pallet(b, x, z, 0); P.pallet(b, x, z, 0, 0.13); }
    P.crateStack(b, -20, -5.5, 3); P.crateStack(b, 10, 5, 2, R90); P.crateStack(b, 22, 6, 3);
    for (const [x, z] of [[-8, -5.5], [-7.4, -5], [17, 5.5], [-2, 6], [26, -4]]) P.barrel(b, x, z, ['blueSteel', 'redSteel', 'yellowSteel'][Math.floor(b.r(0, 3))]);
    for (const [x, z] of [[0.5, -5.5], [1.1, -5], [-25, 2.5], [25, 9], [24.4, 9.6]]) P.smallBox(b, x, z);
    P.container(b, -2, 22.5, R90, 'containerBlue'); P.container(b, 18, 23, R90, 'containerRed', 0, true);

    // ---------------- loading docks (west)
    for (const z of [-16, 0, 16]) {
      b.box(X0 + 0.55, 0, z, 0.1, 4.6, 5, 'shutter', { collide: false });
      b.box(X0 + 0.6, 4.6, z, 0.3, 0.4, 5.4, 'darkMetal', { collide: false });
      for (const s of [-2.6, 2.6]) b.box(X0 + 0.65, 0, z + s, 0.2, 4.6, 0.2, 'yellowSteel', { collide: false });
      P.ceilingLamp(b, X0 + 2, 5.2, z, true, 1, false);
      b.decal('dockstripe' + z, b.tex.get('sign', ' ', '#d9b21c', '#151515', 256, 64, true), X0 + 2.5, 0.012, z, 5, 3.6, { rot: R90, opacity: 0.85 });
    }
    P.sign(b, X0 + 0.52, 5.8, -8, 'ЗОНА ПОГРУЗКИ', 'px', 3, ['#d9a21c', '#151515']);
    P.sign(b, X0 + 0.52, 5.8, 8, 'ДОК 1–3', 'px', 2, ['#1c1f24', '#ffd25a']);
    // trailer parked inside
    b.box(-26, 1.1, -22, 3, 3, 4.8, 'containerBlue', {}); b.box(-26, 0, -22, 2.6, 1.1, 4, 'darkMetal');
    P.tires(b, -29.5, -24, 2);

    // ---------------- offices + mezzanine (east)
    const ox0 = 20, ox1 = X1 - 0.5, oz0 = Z0 + 0.5, oz1 = -12, OH = 3.6;
    b.room(ox0, oz0, ox1, oz1, OH, 0.25, 'painted', {
      w: [{ at: -19, width: 1.4, height: 2.3 }, { at: -23, width: 2, height: 1.2, sill: 1 }],
      n: [{ at: 24, width: 2.4, height: 1.2, sill: 1 }, { at: 29, width: 1.4, height: 2.3 }],
    });
    b.wall(26, oz0 + 0.2, 26, oz1 - 0.2, OH, 0.15, 'whitePaint', [{ at: -16, width: 1.3, height: 2.2 }]);
    b.slab((ox0 + ox1) / 2, (oz0 + oz1) / 2, ox1 - ox0 + 0.2, oz1 - oz0 + 0.2, 'metalPlate', OH + 0.15, 0.15);
    for (const [x, z] of [[23, -22], [29, -16], [29, -22]]) { b.box(x, 0, z, 1.6, 0.75, 0.8, 'woodDark'); b.box(x, 0.75, z, 0.5, 0.35, 0.05, 'blackPlastic', { collide: false }); }
    P.ceilingLamp(b, 23, OH - 0.02, -19, false, 2, false); P.ceilingLamp(b, 29, OH - 0.02, -19, false, 1, false);
    b.zone('office', ox0, oz0, ox1, oz1, { reverb: 0.35 });
    // mezzanine railing (west + north) with stair gap
    const ry = OH + 0.15;
    b.box(ox0 + 0.05, ry, -20.3, 0.06, 1.05, 11.4, 'yellowSteel', { collide: false });
    b.physics.addBox(new THREE.Vector3(ox0, ry, -25.5), new THREE.Vector3(ox0 + 0.1, ry + 1.05, -14.8), 'metal');
    b.box((ox0 + ox1) / 2, ry, oz1 - 0.05, ox1 - ox0, 1.05, 0.06, 'yellowSteel', { collide: false });
    b.physics.addBox(new THREE.Vector3(ox0, ry, oz1 - 0.1), new THREE.Vector3(ox1, ry + 1.05, oz1), 'metal');
    P.stairs(b, ox0 - 4.15, -13.9, 1.3, OH + 0.15, 1, 'metalPlate');
    P.crate(b, 30, -14.5, 1.0, 0, OH + 0.15); P.smallBox(b, 27, -24, 0.55, 'cardboard', OH + 0.15);
    P.sign(b, 25, 2.6, oz1 + 0.15, 'ОФИС', 'pz', 1.6, ['#2a5d8f', '#f0f0f0']);
    b.poi(23, -19); b.poi(29, -19);

    // ---------------- storage cage (north-west)
    const cage = (x0, z0, x1, z1) => {
      b.wall(x0, z0, x1, z0, 3, 0.06, 'grate', [{ at: (x0 + x1) / 2, width: 1.6, height: 2.4 }]);
      b.wall(x0, z0, x0, z1, 3, 0.06, 'grate');
      b.wall(x1, z0, x1, z1, 3, 0.06, 'grate');
    };
    cage(-26, 13, -18, 25.5);
    P.crateStack(b, -24, 22, 3); P.smallBox(b, -20, 20); P.smallBox(b, -20.6, 20.5); P.barrel(b, -19.5, 24, 'redSteel');
    b.poi(-22, 18);

    // ---------------- lights, pipes, details
    for (const x of [-20, -4, 12]) for (const z of [-14, 0, 14]) P.ceilingLamp(b, x, H - 1.6, z, (x + z) % 3 !== 0, x === -4 && z === 0 ? 3 : 1);
    P.pipe(b, X0 + 0.7, Z1 - 0.7, X1 - 0.7, Z1 - 0.7, 7.5, 0.2, 'rustyMetal'); P.pipe(b, X0 + 0.7, Z1 - 0.7, X1 - 0.7, Z1 - 0.7, 6.9, 0.1, 'redSteel');
    P.pipe(b, X1 - 0.7, Z0 + 1, X1 - 0.7, Z1 - 1, 6.5, 0.15, 'steel');
    P.vent(b, X0 + 2, -6, X1 - 2, -6, 8.4, 0.9);
    for (const z of [-20, -6, 6, 20]) P.electricBox(b, X1 - 0.5, 1.3, z, 'nx');
    P.sign(b, 0, 7, Z1 - 0.52, 'СКЛАД B', 'nz', 4, ['#d9a21c', '#151515']);
    P.sign(b, 0, 7, Z0 + 0.52, 'НЕ КУРИТЬ', 'pz', 3, ['#b3171b', '#f5f5f5']);
    P.debris(b, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, 1.1, ['stain', 'oil', 'paper', 'crack', 'stone']);
    P.stencil(b, -26, -8, 'A', 3.5, R90); P.stencil(b, 26, 8, 'B', 3.5, -R90);
    b.zone('indoor', X0, Z0, X1, Z1, { reverb: 0.85 });
    b.poi(0, 0); b.poi(-12, -14); b.poi(7, 14); b.poi(-10, 14); b.poi(6, -14); b.poi(-26, 0); b.poi(26, 6); b.poi(-2, 18);

    for (let i = 0; i < 6; i++) b.spawn('A', -29.5, -10 + i * 4, -R90);
    for (let i = 0; i < 6; i++) b.spawn('B', 29.5, 0 + i * 4, R90);
  },
};
