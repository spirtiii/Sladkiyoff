import { ground, perimeter, laneMarks, P } from './common.js';
import * as THREE from 'three';

const R90 = Math.PI / 2;

/** High-rise block: solid core, window bands on the street sides, balconies, roof parapet. */
function tower(b, x0, z0, x1, z1, h, mat, { sides = 'nsew', seed = 1, warm = true, balconies = false, base = 'darkMetal' } = {}) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  b.box(cx, 0, cz, w, h, d, mat);
  b.box(cx, h, cz, w + 0.3, 0.6, d + 0.3, 'concreteDark', { collide: false });
  const wy = 4.6, wh = h - wy - 1.2;
  const face = (s, x, z, len) => {
    if (!sides.includes(s)) return;
    const f = { n: 'nz', s: 'pz', w: 'nx', e: 'px' }[s];
    const off = { n: [0, -0.03], s: [0, 0.03], w: [-0.03, 0], e: [0.03, 0] }[s];
    P.windowsOnWall(b, x + off[0], wy + wh / 2, z + off[1], len - 1.2, wh, f, seed + s.charCodeAt(0), warm);
    // ground-floor band
    const nrm = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[s];
    b.box(x + nrm[0] * 0.08, 0, z + nrm[1] * 0.08, nrm[0] ? 0.16 : len, 0.5, nrm[0] ? len : 0.16, base, { collide: false });
    b.box(x + nrm[0] * 0.12, 3.9, z + nrm[1] * 0.12, nrm[0] ? 0.24 : len + 0.2, 0.35, nrm[0] ? len + 0.2 : 0.24, 'concreteDark', { collide: false });
    if (balconies) for (let y = 7.6; y < h - 3; y += 3.3) for (let t = -len / 2 + 2.5; t < len / 2 - 2; t += 5) {
      if (b.rand() < 0.5) P.balcony(b, x + (nrm[0] ? 0 : t), y, z + (nrm[0] ? t : 0), 2.6, f);
    }
    for (let t = -len / 2 + 2; t < len / 2 - 1.5; t += b.r(4, 7)) {
      if (b.rand() < 0.6) P.acUnit(b, x + (nrm[0] ? 0 : t), b.r(5.5, h - 4), z + (nrm[0] ? t : 0), f);
    }
  };
  face('n', cx, z0, w); face('s', cx, z1, w); face('w', x0, cz, d); face('e', x1, cz, d);
  // rooftop details for the skyline
  b.box(cx + w * 0.2, h + 0.6, cz, 2.2, 2.4, 2.2, 'steel', { collide: false });
  b.cylinder(cx - w * 0.25, h + 0.6, cz + d * 0.2, 1, 2.8, 'rustyMetal', { collide: false, segments: 12 });
}

/** Walk-in shop on a ground floor: glass front with door, interior shelves and counter. */
function shop(b, x0, z0, x1, z1, frontSide, name, { h = 4.2, upper = 0, mat = 'facade', seed = 3 } = {}) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  b.slab(cx, cz, w, d, 'concreteFloor@in', 0.16, 0.05, { collide: false });
  const along = frontSide === 'n' || frontSide === 's';
  const len = along ? w : d;
  const frontAt = along ? cx : cz;
  const open = {};
  open[frontSide] = [{ at: frontAt - len * 0.25, width: len * 0.32, height: 2.5, sill: 0.6 }, { at: frontAt + len * 0.15, width: 1.6, height: 2.6 }, { at: frontAt + len * 0.36, width: len * 0.18, height: 2.5, sill: 0.6 }];
  b.room(x0, z0, x1, z1, h, 0.3, mat, open);
  b.box(cx, h, cz, w, 0.3, d, mat);
  if (upper > 0) { b.box(cx, h + 0.3, cz, w, upper, d, mat); }
  // glass panes in the window openings (thin, non-blocking for bullets visually only)
  const fz = { n: z0, s: z1 }[frontSide], fx = { w: x0, e: x1 }[frontSide];
  for (const o of open[frontSide]) if (o.sill) {
    if (along) b.box(o.at, o.sill, fz, o.width, o.height, 0.04, 'glass', { collide: false, shadow: false });
    else b.box(fx, o.sill, o.at, 0.04, o.height, o.width, 'glass', { collide: false, shadow: false });
  }
  // sign above the front
  const sx = along ? frontAt : (frontSide === 'w' ? x0 - 0.2 : x1 + 0.2), sz = along ? (frontSide === 'n' ? z0 - 0.2 : z1 + 0.2) : frontAt;
  P.sign(b, sx, h - 0.6, sz, name, { n: 'nz', s: 'pz', w: 'nx', e: 'px' }[frontSide], 3.2, ['#1c1f24', '#ffd25a']);
  // interior
  for (let i = 0; i < 2; i++) {
    const t = -0.2 + i * 0.4;
    if (along) b.box(cx + w * t, 0, cz, 0.7, 1.7, d * 0.5, 'blueSteel'); else b.box(cx, 0, cz + d * t, w * 0.5, 1.7, 0.7, 'blueSteel');
  }
  if (along) b.box(cx + w * 0.38, 0, cz, 0.8, 1.05, d * 0.4, 'woodDark'); else b.box(cx, 0, cz + d * 0.38, w * 0.4, 1.05, 0.8, 'woodDark');
  P.ceilingLamp(b, cx, h - 0.02, cz, false, 2, false);
  b.zone('indoor', x0, z0, x1, z1, { reverb: 0.45 });
  b.poi(cx, cz);
}

function trafficLight(b, x, z, a) {
  b.cylinder(x, 0, z, 0.07, 4.2, 'darkMetal', { segments: 8 });
  b.box(x, 3.2, z, 0.32, 0.95, 0.3, 'blackPlastic', { collide: false, rotY: a });
  const n = [Math.sin(a), Math.cos(a)];
  b.box(x + n[0] * 0.16, 3.85, z + n[1] * 0.16, 0.18, 0.18, 0.03, 'lampRed', { collide: false, rotY: a, shadow: false });
  b.box(x + n[0] * 0.16, 3.35, z + n[1] * 0.16, 0.18, 0.18, 0.03, 'blackPlastic', { collide: false, rotY: a, shadow: false });
}

function planter(b, x, z) {
  b.box(x, 0, z, 1.6, 0.6, 1.6, 'concrete');
  b.cylinder(x, 0.6, z, 0.12, 1.6, 'palmTrunk', { collide: false, segments: 7 });
  for (let i = 0; i < 5; i++) b.instance('treeblob', () => new THREE.IcosahedronGeometry(0.9, 1), 'foliage', x + b.r(-0.5, 0.5), 2.6 + b.r(0, 1.1), z + b.r(-0.5, 0.5), { scale: b.r(0.75, 1.25), rotY: b.r(0, 6) });
}

function busStop(b, x, z, a) {
  const [s, c] = [Math.sin(a), Math.cos(a)];
  b.box(x, 2.4, z, a ? 1.6 : 4, 0.1, a ? 4 : 1.6, 'darkMetal', { collide: false });
  b.box(x - s * 0.7, 0.2, z - c * 0.7, a ? 0.04 : 4, 2.2, a ? 4 : 0.04, 'glass', { collide: false, shadow: false });
  for (const t of [-1.9, 1.9]) b.box(x + (a ? -s * 0.7 : t), 0, z + (a ? t : -c * 0.7), 0.08, 2.4, 0.08, 'darkMetal', { collide: false });
  P.bench(b, x - s * 0.3, z - c * 0.3, a);
}

export default {
  id: 'city', name: 'CITY', title: 'Деловой квартал «Неон»',
  desc: 'Перекрёсток мегаполиса: магазины, авто и стеклянные башни.',
  sky: 'kloofendal_48d_partly_cloudy_puresky', env: 'kloofendal_48d_partly_cloudy_puresky', skyIntensity: 1.0, envIntensity: 1.0,
  sun: { dir: [-0.45, 0.62, -0.55], color: 0xfff4e6, intensity: 3.6 },
  hemi: { sky: 0xb8cce8, ground: 0x55585c, intensity: 0.5 },
  fog: { color: 0xb9c6d4, density: 0.0072 },
  exposure: 1.0,
  grade: { contrast: 1.06, saturation: 0.98, tint: [0.97, 1.0, 1.04], vignette: 0.3 },
  ambience: 'city', groundSurface: 'concrete',
  bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 },
  accent: '#5ad1ff',
  materials: ['asphalt', 'pavers', 'facade', 'brick', 'concrete', 'concreteDark', 'concreteFloor@in', 'glass', 'chrome', 'darkMetal', 'steel', 'rustyMetal', 'blueSteel',
    'carRed', 'carWhite', 'carBlue', 'carBlack', 'carTaxi', 'rubber', 'lampWarm', 'lampCool', 'lampRed', 'blackPlastic', 'woodDark', 'planks', 'whitePaint', 'orangeSteel',
    'redSteel', 'containerGreen', 'containerBlue', 'containerRed', 'foliage', 'palmTrunk', 'cable', 'cardboard', 'plywood', 'yellowSteel', 'painted', 'shutter'],

  build(b) {
    ground(b, 'asphalt', -40, -40, 40, 40);
    perimeter(b, -40, -40, 40, 40, 9, 'brick');
    // sidewalks (raised 15 cm — a step the player walks up)
    const curb = (x, z, w, d) => b.box(x, 0, z, w, 0.15, d, 'pavers', { ao: false });
    curb(-24, -6.5, 32, 3); curb(24, -6.5, 32, 3); curb(-24, 6.5, 32, 3); curb(24, 6.5, 32, 3);
    curb(-6.5, -24, 3, 32); curb(6.5, -24, 3, 32); curb(-6.5, 24, 3, 32); curb(6.5, 24, 3, 32);
    curb(-6.5, -6.5, 3, 3); curb(6.5, -6.5, 3, 3); curb(-6.5, 6.5, 3, 3); curb(6.5, 6.5, 3, 3);
    // block plazas (pavers)
    b.slab(-24, -24, 32, 32, 'pavers', 0.15, 0.05, { collide: false });
    b.slab(24, 24, 32, 32, 'pavers', 0.15, 0.05, { collide: false });
    b.slab(-24, 24, 32, 32, 'pavers', 0.15, 0.05, { collide: false });
    b.slab(24, -24, 32, 32, 'pavers', 0.15, 0.05, { collide: false });
    for (const [x0, z0] of [[-40, -40], [8, 8], [-40, 8], [8, -40]]) b.physics.addBox(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x0 + 32, 0.15, z0 + 32), 'concrete');
    laneMarks(b, -38, 0, -9, 0); laneMarks(b, 9, 0, 38, 0); laneMarks(b, 0, -38, 0, -9); laneMarks(b, 0, 9, 0, 38);
    // zebra crossings
    const zebra = b.tex.get('sign', ' ', '#ecebe4', '#ecebe4', 64, 16);
    for (let t = -4; t <= 4; t += 1.1) {
      b.decal('zebra', zebra, t, 0.012, -6.5, 0.6, 2.6, { opacity: 0.85 }); b.decal('zebra', zebra, t, 0.012, 6.5, 0.6, 2.6, { opacity: 0.85 });
      b.decal('zebra', zebra, -6.5, 0.012, t, 2.6, 0.6, { opacity: 0.85 }); b.decal('zebra', zebra, 6.5, 0.012, t, 2.6, 0.6, { opacity: 0.85 });
    }

    // ---------------- NE block: two towers + corner shop
    tower(b, 10, -40, 24, -20, 26, 'facade', { sides: 'sw', seed: 11, balconies: true });
    shop(b, 10, -20, 24, -10, 's', 'МАРКЕТ 24', { seed: 12 });
    tower(b, 28, -40, 40, -12, 18, 'brick', { sides: 'sw', seed: 13, warm: false, balconies: true });
    P.dumpster(b, 26, -30, R90); P.trashBags(b, 26, -26, 4); P.dumpster(b, 26, -18, R90);
    P.electricBox(b, 27.9, 1, -22, 'nx');
    // ---------------- NW block: parking lot + backdrop tower
    tower(b, -40, -40, -22, -28, 30, 'facade', { sides: 'se', seed: 21, warm: false });
    for (const [x, z, a, c] of [[-34, -21, R90, 'carWhite'], [-34, -16.5, R90, 'carBlack'], [-34, -12, R90, 'carBlue'], [-20, -21, -R90, 'carRed'], [-20, -12, -R90, 'carWhite'], [-13, -24, 0, 'carTaxi']]) P.car(b, x, z, a, c);
    for (let z = -23; z <= -10; z += 4.5) { b.decal('lane', b.tex.get('sign', ' ', '#e9e4d6', '#e9e4d6', 64, 16), -27, 0.17, z - 2.25, 6, 0.12, {}); }
    P.container(b, -16, -34, R90, 'containerBlue'); P.barrier(b, -11, -30, R90); P.barrier(b, -11, -36, R90);
    P.cone(b, -25, -26); P.cone(b, -24, -25.4); P.cone(b, -23.2, -26.2);
    // scaffolding against the tower
    for (let x = -38; x <= -24; x += 3.5) for (const z of [-27.6, -26.2]) b.box(x, 0, z, 0.08, 9, 0.08, 'steel', { collide: z === -26.2 });
    for (const y of [3, 6, 9]) { b.box(-31, y, -26.9, 14.2, 0.06, 1.5, 'planks', { collide: y === 3 }); }
    // ---------------- SW block: café + park
    shop(b, -24, 12, -10, 22, 'e', 'КОФЕ', { mat: 'brick', seed: 31 });
    tower(b, -24, 22, -10, 40, 18.2, 'brick', { sides: 'ne', seed: 32, balconies: true });
    for (const [x, z] of [[-34, 14], [-30, 24], [-36, 32], [-28, 34]]) planter(b, x, z);
    P.bench(b, -32, 18, 0); P.bench(b, -32, 29, Math.PI); P.bench(b, -26, 29, R90);
    b.cylinder(-30, 0, 30 - 1, 2.2, 0.6, 'concrete', { segments: 24 }); b.cylinder(-30, 0.6, 29, 1.9, 0.02, 'glass', { segments: 24, collide: false });
    for (const [x, z] of [[-20, 10.2], [-14, 10.2]]) P.bollard(b, x, z);
    // ---------------- SE block: supermarket hall + tower
    shop(b, 12, 12, 30, 26, 'n', 'ГИПЕР', { upper: 0, mat: 'facade', seed: 41 });
    tower(b, 8, 30, 40, 40, 22, 'facade', { sides: 'n', seed: 42, balconies: true });
    b.box(35, 0, 18, 6, 4.2, 14, 'brick'); P.sign(b, 31.9, 2.6, 18, 'ПАРКОВКА', 'nx', 2.4, ['#2a5d8f', '#f0f0f0']);
    P.dumpster(b, 32, 28, 0); P.trashBags(b, 28.5, 28, 3); P.tires(b, 10, 28, 3);

    // ---------------- streets: lamps, lights, cars, barricades
    for (const t of [-34, -22, 22, 34]) { P.streetLamp(b, t, -8.6, Math.PI); P.streetLamp(b, t, 8.6, 0); P.streetLamp(b, -8.6, t, -R90); P.streetLamp(b, 8.6, t, R90); }
    trafficLight(b, -5.6, -5.6, Math.PI); trafficLight(b, 5.6, 5.6, 0); trafficLight(b, 5.6, -5.6, R90); trafficLight(b, -5.6, 5.6, -R90);
    busStop(b, 20, 6.6, 0); busStop(b, -20, -6.6, 0);
    // crashed cars in the intersection = mid cover
    P.car(b, -1.5, -1, 0.55, 'carTaxi'); P.car(b, 2.5, 2.8, -0.35, 'carBlue');
    P.car(b, 18, -2.8, R90, 'carWhite'); P.car(b, -26, 2.8, -R90, 'carRed'); P.car(b, 2.8, -24, 0, 'carBlack'); P.car(b, -2.8, 20, Math.PI, 'carWhite');
    P.barrier(b, 30, -1.5, R90); P.barrier(b, 30, 1.5, R90); P.barrier(b, -30, 0, R90);
    P.barrier(b, 0, 30, 0); P.barrier(b, -2.8, -30, 0); P.barrier(b, 2.8, -30, 0);
    // road-end blockades
    P.container(b, 0, 37.2, R90, 'containerRed'); P.container(b, 0, -37.2, R90, 'containerGreen');
    P.container(b, 37.2, 0, 0, 'containerBlue'); P.container(b, -37.2, 0, 0, 'containerGreen');
    P.sandbags(b, -3, 33.5, 3, 0, 2); P.sandbags(b, 3, -33.5, 3, 0, 2);
    P.sign(b, 0, 2, 35.85, 'ПРОЕЗД ЗАКРЫТ', 'nz', 2.4, ['#d9a21c', '#151515'], true);
    P.sign(b, 0, 2, -35.85, 'ПРОЕЗД ЗАКРЫТ', 'pz', 2.4, ['#d9a21c', '#151515'], true);
    for (const [x, z] of [[-12, 2], [14, -1.5], [-2, 14], [1.5, -16], [24, 1], [-17, -2]]) P.cone(b, x, z);
    P.hydrant(b, 9, -14); P.hydrant(b, -9, 16);
    // overhead cables & manholes
    P.cable(b, new THREE.Vector3(-10, 8, -10), new THREE.Vector3(10, 8, 10), 1.2, 0.02);
    for (const [x, z] of [[-14, 2], [12, -2], [2, 22], [-2, -18]]) b.decal('manhole', b.tex.get('stain', 21, '20,20,22'), x, 0.013, z, 1, 1, { opacity: 0.9 });
    P.debris(b, -38, -38, 38, 38, 0.6, ['paper', 'crack', 'stain', 'oil', 'can']);
    P.stencil(b, 0, 28, 'A', 3, 0, 'rgba(240,240,240,0.7)'); P.stencil(b, 0, -28, 'B', 3, Math.PI, 'rgba(240,240,240,0.7)');
    b.poi(0, 0); b.poi(-20, -16); b.poi(20, 0); b.poi(-20, 0); b.poi(0, 20); b.poi(0, -20); b.poi(-30, 28); b.poi(20, 30 - 10);

    for (let i = 0; i < 6; i++) b.spawn('A', -4 + i * 1.6, 34.8, 0);
    for (let i = 0; i < 6; i++) b.spawn('B', -4 + i * 1.6, -34.8, Math.PI);
  },
};
