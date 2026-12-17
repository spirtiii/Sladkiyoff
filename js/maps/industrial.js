import { ground, perimeter, laneMarks, P } from './common.js';

const R90 = Math.PI / 2;

export default {
  id: 'industrial', name: 'INDUSTRIAL', title: 'Промзона «Сталь»',
  desc: 'Ангары, контейнерный двор и резервуары на закате.',
  sky: 'industrial_sunset_02_puresky', env: 'industrial_sunset_02_puresky', skyIntensity: 1.0, envIntensity: 0.9,
  sun: { dir: [-0.75, 0.42, 0.35], color: 0xffc48a, intensity: 3.4 },
  hemi: { sky: 0xa9bcd8, ground: 0x5a4636, intensity: 0.45 },
  fog: { color: 0xd8b49a, density: 0.0085 },
  exposure: 1.0,
  grade: { contrast: 1.08, saturation: 1.05, tint: [1.04, 1.0, 0.94], vignette: 0.32 },
  ambience: 'industrial', groundSurface: 'concrete',
  bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 },
  accent: '#ff9a3c',
  materials: ['concreteWorn', 'asphalt', 'factoryWall', 'concrete', 'concreteDark', 'corrugated', 'corrugatedBlue', 'concreteFloor@in', 'corrugated@in',
    'containerGreen', 'containerRed', 'containerBlue', 'containerOrange', 'rustyMetal', 'metalPlate', 'grate', 'plywood', 'woodDark', 'planks', 'brick', 'brick@in', 'shutter',
    'darkMetal', 'steel', 'yellowSteel', 'redSteel', 'blueSteel', 'rubber', 'sandbag', 'glass', 'lampWarm', 'lampCool', 'cable', 'cardboard', 'painted', 'whitePaint', 'orangeSteel', 'blackPlastic'],

  build(b) {
    ground(b, 'concreteWorn', -40, -40, 40, 40);
    perimeter(b, -40, -40, 40, 40, 7, 'factoryWall');
    // roads
    b.slab(0, 7, 80, 6, 'asphalt', 0.02, 0.05, { collide: false });
    b.slab(7, -10, 6, 34, 'asphalt', 0.02, 0.05, { collide: false });
    laneMarks(b, -38, 7, 38, 7); laneMarks(b, 7, -26, 7, 4);

    // ---------------- HANGAR (north-west)
    const hx0 = -36, hx1 = -6, hz0 = -37, hz1 = -15, H = 9;
    b.slab((hx0 + hx1) / 2, (hz0 + hz1) / 2, hx1 - hx0, hz1 - hz0, 'concreteFloor@in', 0.03, 0.05, { collide: false });
    b.room(hx0, hz0, hx1, hz1, H, 0.3, 'corrugated', {
      s: [{ at: -28, width: 6, height: 5 }, { at: -14, width: 6, height: 5.2 }],
      e: [{ at: -26, width: 3.2, height: 3.2 }],
      n: [{ at: -21, width: 10, height: 1.4, sill: 6.5 }],
    });
    // roof panels with skylight gaps (sun shafts)
    for (let x = hx0; x < hx1; x += 5) b.box(x + 1.75, H, (hz0 + hz1) / 2, 3.5, 0.25, hz1 - hz0 + 0.6, 'corrugatedBlue');
    for (let x = hx0 + 3.5; x < hx1; x += 5) b.box(x + 0.75, H + 0.25, (hz0 + hz1) / 2, 1.5, 0.05, hz1 - hz0, 'glass', { collide: false, shadow: false });
    for (let x = hx0 + 2.5; x < hx1; x += 5) b.box(x, H - 0.6, (hz0 + hz1) / 2, 0.25, 0.5, hz1 - hz0 - 0.4, 'yellowSteel', { collide: false }); // trusses
    for (const z of [hz0 + 0.4, hz1 - 0.4]) for (let x = hx0 + 2.5; x < hx1; x += 5) b.box(x, 0, z, 0.35, H, 0.35, 'yellowSteel');
    // door frames
    for (const dx of [-28, -14]) { b.box(dx - 3.1, 0, hz1, 0.25, 5.3, 0.5, 'darkMetal', { collide: false }); b.box(dx + 3.1, 0, hz1, 0.25, 5.3, 0.5, 'darkMetal', { collide: false }); b.box(dx, 5.1, hz1, 6.4, 0.3, 0.5, 'darkMetal', { collide: false }); }
    P.sign(b, -28, 6, hz1 + 0.18, 'АНГАР 1', 'pz', 2.2, ['#d9a21c', '#151515']);
    P.sign(b, -14, 6.1, hz1 + 0.18, 'АНГАР 2', 'pz', 2.2, ['#d9a21c', '#151515']);
    // catwalk + stairs
    P.catwalk(b, -21, -34.2, 24, 2.6, 3.6, 'nwe');
    P.stairs(b, -10.5, -29.2, 1.4, 3.6, 2, 'metalPlate');
    P.ceilingLamp(b, -28, 8.6, -26, true, 3); P.ceilingLamp(b, -14, 8.6, -26, true, 3); P.ceilingLamp(b, -21, 8.6, -20, false, 2);
    P.pipe(b, hx0 + 0.5, -36.5, hx1 - 0.5, -36.5, 6.2, 0.18, 'rustyMetal');
    P.pipe(b, hx0 + 0.5, -36.5, hx1 - 0.5, -36.5, 5.6, 0.1, 'redSteel');
    P.vent(b, hx0 + 1, -18, hx1 - 1, -18, 7.6, 0.7);
    // hangar contents
    P.container(b, -31, -24, 0, 'containerBlue', 0, true);
    P.crateStack(b, -24, -30, 3); P.crateStack(b, -17, -23, 2, R90); P.crate(b, -12, -32);
    P.forklift(b, -20, -27, R90);
    P.pallet(b, -26, -19); P.pallet(b, -9, -20, R90);
    P.barrel(b, -34.5, -16.5, 'yellowSteel'); P.barrel(b, -33.8, -17.2, 'yellowSteel'); P.barrel(b, -8.5, -35, 'blueSteel');
    P.electricBox(b, -35.85, 1.2, -30, 'px');
    P.debris(b, hx0 + 1, hz0 + 1, hx1 - 1, hz1 - 1, 0.8, ['oil', 'stain', 'paper', 'crack']);
    b.zone('indoor', hx0, hz0, hx1, hz1, { reverb: 0.75 });
    b.poi(-21, -25); b.poi(-30, -18); b.poi(-12, -28);

    // ---------------- CONTAINER YARD (north-east)
    const cols = ['containerRed', 'containerBlue', 'containerGreen', 'containerOrange'];
    const layout = [
      [12, -28, 1, 0], [12, -12, 0, 1], [12, -4, 1, 0],
      [18, -28, 0, 0], [18, -20, 1, 0], [18, -4, 0, 2],
      [24, -20, 0, 0], [24, -12, 1, 1], [24, -28, 0, 2],
      [30, -28, 1, 0], [30, -12, 0, 0], [30, -4, 1, 1],
      [35.5, -20, 0, 2], [35.5, -4, 0, 0],
    ];
    for (const [x, z, stack, ci] of layout) {
      P.container(b, x, z, 0, cols[(ci + Math.round(x)) % 4]);
      if (stack) P.container(b, x, z, 0, cols[(ci + 1) % 4], 2.6);
    }
    P.container(b, 27, -35, R90, 'containerGreen', 0, true);
    // gantry crane
    for (const x of [9, 37.5]) for (const z of [-34, -2]) b.box(x, 0, z, 0.8, 12, 0.8, 'yellowSteel');
    b.box(23.25, 12, -34, 29.3, 1, 1, 'yellowSteel', { collide: false }); b.box(23.25, 12, -2, 29.3, 1, 1, 'yellowSteel', { collide: false });
    b.box(22, 12.6, -18, 1.2, 0.8, 33, 'yellowSteel', { collide: false });
    b.box(22, 11.4, -18, 2.4, 1.4, 2.4, 'darkMetal', { collide: false });
    P.cable(b, new THREE_V(22, 11.4, -18), new THREE_V(22, 5.5, -18), 0, 0.03);
    P.debris(b, 9, -36, 38, 0, 0.9, ['stone', 'oil', 'crack', 'can', 'paper']);
    b.poi(15, -16); b.poi(27, -8); b.poi(21, -32); b.poi(33, -16);

    // ---------------- OFFICE BLOCK (south-west)
    const ox0 = -36, ox1 = -16, oz0 = 13, oz1 = 33, OH = 4.4;
    b.slab((ox0 + ox1) / 2, (oz0 + oz1) / 2, ox1 - ox0, oz1 - oz0, 'concreteFloor@in', 0.04, 0.05, { collide: false });
    const win = (at) => ({ at, width: 1.8, height: 1.3, sill: 1.1 });
    b.room(ox0, oz0, ox1, oz1, OH, 0.35, 'brick', {
      n: [win(-32), { at: -26, width: 1.6, height: 2.3 }, win(-20)],
      e: [win(17), { at: 23, width: 1.6, height: 2.3 }, win(29)],
      s: [win(-30), win(-22)],
    });
    b.wall(-26, oz0 + 0.2, -26, oz1 - 0.2, OH, 0.2, 'painted', [{ at: 18, width: 1.4, height: 2.2 }, { at: 28, width: 1.4, height: 2.2 }]);
    b.box((ox0 + ox1) / 2, OH, (oz0 + oz1) / 2, ox1 - ox0 + 0.6, 0.3, oz1 - oz0 + 0.6, 'concreteDark');
    b.box((ox0 + ox1) / 2, OH + 0.3, oz0 - 0.15, ox1 - ox0 + 0.6, 0.6, 0.3, 'concreteDark', { collide: false });
    P.ceilingLamp(b, -31, OH - 0.05, 23, false, 2, false); P.ceilingLamp(b, -21, OH - 0.05, 23, false, 1, false);
    // furniture
    for (const [x, z] of [[-33, 16], [-29, 16], [-33, 30], [-22, 30]]) { b.box(x, 0, z, 1.6, 0.75, 0.8, 'woodDark'); b.box(x, 0.75, z - 0.2, 0.5, 0.35, 0.05, 'blackPlastic', { collide: false }); }
    P.rack(b, -18, 18, 4, R90, 2, 0.8);
    P.smallBox(b, -24, 26); P.smallBox(b, -23.4, 26.6); P.smallBox(b, -30, 21);
    P.acUnit(b, -36.2, 2.6, 20, 'nx'); P.acUnit(b, -15.8, 3, 31, 'px');
    P.sign(b, -26, 2.8, oz0 - 0.2, 'ОФИС', 'nz', 1.5, ['#2a5d8f', '#f0f0f0']);
    b.zone('indoor', ox0, oz0, ox1, oz1, { reverb: 0.55 });
    b.poi(-31, 23); b.poi(-21, 23);

    // ---------------- TANK FARM (south-east)
    for (const [x, z, r, h] of [[24, 22, 3.2, 8], [32, 30, 2.6, 7], [33, 17, 2.2, 6]]) {
      b.cylinder(x, 0, z, r, h, 'steel', { segments: 28 });
      b.cylinder(x, h, z, r * 0.98, 0.25, 'darkMetal', { segments: 28, collide: false });
      b.cylinder(x, 0, z, r + 0.35, 0.4, 'concrete', { segments: 28 });
      for (let k = 1; k < h; k += 2.2) b.cylinder(x, k, z, r + 0.03, 0.08, 'darkMetal', { segments: 28, collide: false });
      b.box(x + r + 0.08, 0, z, 0.08, h, 0.5, 'yellowSteel', { collide: false }); // ladder rails
    }
    // pipe rack crossing over the road
    for (let x = 14; x <= 38; x += 6) { b.box(x, 0, 12, 0.4, 5.4, 0.4, 'yellowSteel'); }
    b.box(26, 5.4, 12, 24.4, 0.3, 1.4, 'yellowSteel', { collide: false });
    P.pipe(b, 13, 11.6, 39, 11.6, 5.95, 0.22, 'rustyMetal'); P.pipe(b, 13, 12.4, 39, 12.4, 5.9, 0.15, 'steel');
    P.pipe(b, 24, 12.5, 24, 18.8, 5.9, 0.15, 'steel');
    P.sandbags(b, 18, 26, 3.5, R90); P.sandbags(b, 28, 37, 4, 0, 2);
    P.barrel(b, 20, 31, 'redSteel'); P.barrel(b, 20.7, 31.5, 'redSteel'); P.barrel(b, 36, 22, 'yellowSteel', false); P.barrel(b, 36.6, 22.6, 'yellowSteel', false);
    P.sign(b, 24, 2.2, 18.75, 'ОГНЕОПАСНО', 'nz', 2, ['#b3171b', '#f5f5f5']);
    P.debris(b, 14, 14, 38, 38, 0.8, ['stone', 'oil', 'stain', 'crack']);
    b.poi(24, 30); b.poi(34, 24); b.poi(16, 20);

    // ---------------- MID COURTYARD
    P.barrier(b, -4, -4, 0); P.barrier(b, 2, -8, R90); P.barrier(b, -8, 2, R90);
    P.sandbags(b, -2, 14, 4, 0); P.sandbags(b, 14, 2, 3, R90, 2);
    P.crateStack(b, -12, 0, 3); P.crateStack(b, 3, 20, 2, R90); P.crate(b, -2, -14); P.crate(b, -0.9, -14.2, 0.8, 0.3, 0);
    P.container(b, -5, 24, R90, 'containerOrange'); P.container(b, -14, 24, R90, 'containerGreen');
    P.barrel(b, 0, 0, 'blueSteel'); P.barrel(b, 0.7, 0.4, 'redSteel'); P.barrel(b, -6.5, 9.8, 'yellowSteel');
    P.smallBox(b, 4, -2); P.smallBox(b, 4.5, -1.4);
    P.tires(b, -15, 9.5, 3); P.tires(b, -14.2, 9.9, 2);
    P.pallet(b, 10, 16); P.pallet(b, 10, 16, 0, 0.13);
    for (const [x, z, a] of [[-20, 10.3, 0], [0, 10.3, 0], [20, 10.3, 0], [-30, 3.7, Math.PI], [12, 3.7, Math.PI], [30, 3.7, Math.PI]]) P.streetLamp(b, x, z, a);
    P.debris(b, -38, -12, 38, 38, 0.7, ['stone', 'paper', 'crack', 'stain', 'can']);
    P.stencil(b, -10, -6, 'A', 4, 0.3); P.stencil(b, 26, 30, 'B', 4, -0.2);
    b.poi(-4, 2); b.poi(2, 18); b.poi(-12, 6); b.poi(12, -2);

    // wall details on perimeter
    for (let x = -30; x <= 30; x += 15) { P.electricBox(b, x, 1.3, 39.45, 'nz'); }
    P.pipe(b, -39.4, -30, -39.4, 30, 4.2, 0.12, 'rustyMetal');
    P.sign(b, 39.45, 3, 0, 'ВЫХОД ЗАКРЫТ', 'nx', 2.2, ['#d9a21c', '#151515'], true);

    // spawns
    for (let i = 0; i < 6; i++) b.spawn('A', -6 + i * 3.4, 36.5, 0);
    for (let i = 0; i < 6; i++) b.spawn('B', 14 + i * 3.6, -37.8, Math.PI);
  },
};

import * as THREE from 'three';
function THREE_V(x, y, z) { return new THREE.Vector3(x, y, z); }
