import * as THREE from 'three';
import { ProceduralTextures } from './ProceduralTextures.js';

// Real-world tile size (metres) of every scanned texture, so UVs keep a constant texel density.
export const TEXTURES = {
  asphalt_02: 3, clay_plaster: 2.2, coast_sand_01: 4, concrete_pavers: 1.9, concrete_tile_facade: 2.1,
  concrete_wall_008: 2.7, container_side: 1.95, corrugated_iron_02: 2.7, factory_wall: 3,
  hangar_concrete_floor: 2.4, metal_grate_rusty: 0.8, metal_plate: 1.2, painted_concrete: 2.2,
  plywood: 1.2, red_brick_03: 1.2, rusted_shutter: 1.8, rusty_metal_02: 1.2, sandstone_blocks_08: 3,
  weathered_planks: 2, worn_concrete_floor: 2.4,
};

/*
 * Material definitions. `tex` = scanned PBR set, `tint` multiplies albedo, `desat` recolours a
 * texture (0..1), `grime` darkens the bottom of walls (wear), `surface` drives footsteps / impacts.
 */
const DEFS = {
  concrete: { tex: 'concrete_wall_008', surface: 'concrete', grime: 1 },
  concreteDark: { tex: 'concrete_wall_008', tint: 0x8c8f92, surface: 'concrete', grime: 1 },
  concreteFloor: { tex: 'hangar_concrete_floor', surface: 'concrete' },
  concreteWorn: { tex: 'worn_concrete_floor', tint: 0xb4aea4, desat: 0.9, surface: 'concrete' }, // mossy source → grey weathered concrete
  corrugated: { tex: 'corrugated_iron_02', surface: 'metal', grime: 0.6, env: 0.8 },
  corrugatedBlue: { tex: 'corrugated_iron_02', tint: 0x6f8fa8, desat: 0.85, surface: 'metal', grime: 0.6 },
  containerGreen: { tex: 'container_side', surface: 'metal' },
  containerRed: { tex: 'container_side', tint: 0xa8392c, desat: 1, surface: 'metal' },
  containerBlue: { tex: 'container_side', tint: 0x2d5f8f, desat: 1, surface: 'metal' },
  containerOrange: { tex: 'container_side', tint: 0xd27a2a, desat: 1, surface: 'metal' },
  rustyMetal: { tex: 'rusty_metal_02', surface: 'metal' },
  metalPlate: { tex: 'metal_plate', surface: 'metal', env: 1 },
  grate: { tex: 'metal_grate_rusty', surface: 'metal' },
  sandstone: { tex: 'sandstone_blocks_08', surface: 'concrete', grime: 0.7 },
  sand: { tex: 'coast_sand_01', tint: 0xf2dcb8, surface: 'sand' },
  plaster: { tex: 'clay_plaster', surface: 'concrete', grime: 0.8 },
  plasterWhite: { tex: 'clay_plaster', tint: 0xf3e6cf, desat: 0.75, surface: 'concrete', grime: 0.8 },
  planks: { tex: 'weathered_planks', surface: 'wood' },
  asphalt: { tex: 'asphalt_02', surface: 'concrete' },
  pavers: { tex: 'concrete_pavers', surface: 'concrete' },
  brick: { tex: 'red_brick_03', surface: 'concrete', grime: 0.7 },
  facade: { tex: 'concrete_tile_facade', tint: 0xc9c4bb, surface: 'concrete', grime: 0.5 },
  factoryWall: { tex: 'factory_wall', surface: 'concrete', grime: 0.8 },
  plywood: { tex: 'plywood', surface: 'wood' },
  shutter: { tex: 'rusted_shutter', surface: 'metal' },
  painted: { tex: 'painted_concrete', surface: 'concrete', grime: 0.6 },
  // untextured
  darkMetal: { color: 0x2b2f33, roughness: 0.45, metalness: 0.85, surface: 'metal', noise: true },
  steel: { color: 0x9aa3aa, roughness: 0.32, metalness: 1, surface: 'metal' },
  yellowSteel: { color: 0xc99a22, roughness: 0.55, metalness: 0.35, surface: 'metal', noise: true },
  redSteel: { color: 0x8e2a22, roughness: 0.55, metalness: 0.35, surface: 'metal', noise: true },
  rubber: { color: 0x151515, roughness: 0.9, metalness: 0, surface: 'wood' },
  blackPlastic: { color: 0x1a1c1e, roughness: 0.55, metalness: 0, surface: 'wood' },
  fabric: { color: 0x4f5a4d, roughness: 0.95, metalness: 0, surface: 'wood', noise: true },
  sandbag: { color: 0xa89470, roughness: 1, metalness: 0, surface: 'sand', noise: true },
  woodDark: { tex: 'weathered_planks', tint: 0x7a5a40, surface: 'wood' },
  glass: { color: 0x0b1620, roughness: 0.05, metalness: 0.9, surface: 'glass', env: 1.6 },
  lampWarm: { color: 0xfff3d6, emissive: 0xffd9a0, emissiveIntensity: 6, roughness: 0.4, surface: 'metal' },
  lampCool: { color: 0xe8f4ff, emissive: 0xcfe6ff, emissiveIntensity: 7, roughness: 0.4, surface: 'metal' },
  lampRed: { color: 0xff4030, emissive: 0xff2a10, emissiveIntensity: 5, roughness: 0.4, surface: 'metal' },
  cable: { color: 0x101010, roughness: 0.7, metalness: 0, surface: 'metal' },
  foliage: { color: 0x4d6b2e, roughness: 0.9, metalness: 0, surface: 'wood', noise: true },
  palmLeaf: { color: 0x5e7a34, roughness: 0.85, metalness: 0, surface: 'wood', noise: true },
  palmTrunk: { color: 0x7a6248, roughness: 1, metalness: 0, surface: 'wood', noise: true },
  cardboard: { color: 0xa98159, roughness: 0.95, metalness: 0, surface: 'wood', noise: true },
  blueSteel: { color: 0x2f5d8c, roughness: 0.5, metalness: 0.4, surface: 'metal', noise: true },
  orangeSteel: { color: 0xd8691f, roughness: 0.5, metalness: 0.35, surface: 'metal', noise: true },
  whitePaint: { color: 0xe6e3dc, roughness: 0.6, metalness: 0, surface: 'concrete', noise: true },
  pottery: { color: 0xb06a42, roughness: 0.9, metalness: 0, surface: 'concrete', noise: true },
  awningRed: { color: 0x9c2f26, roughness: 0.95, metalness: 0, surface: 'wood', noise: true },
  awningBlue: { color: 0x2b5677, roughness: 0.95, metalness: 0, surface: 'wood', noise: true },
  awningSand: { color: 0xc9a46a, roughness: 0.95, metalness: 0, surface: 'wood', noise: true },
  carRed: { color: 0x8a1414, roughness: 0.28, metalness: 0.55, surface: 'metal', env: 1.2 },
  carWhite: { color: 0xd9dcdf, roughness: 0.3, metalness: 0.45, surface: 'metal', env: 1.2 },
  carBlue: { color: 0x1d3a64, roughness: 0.28, metalness: 0.6, surface: 'metal', env: 1.2 },
  carBlack: { color: 0x111315, roughness: 0.25, metalness: 0.6, surface: 'metal', env: 1.3 },
  carTaxi: { color: 0xd6a412, roughness: 0.3, metalness: 0.45, surface: 'metal', env: 1.2 },
  chrome: { color: 0xcfd4d8, roughness: 0.12, metalness: 1, surface: 'metal', env: 1.5 },
};

export class MaterialLibrary {
  constructor(assets) {
    this.assets = assets;
    this.cache = new Map();
    this.textures = new ProceduralTextures();
    this.quality = null;
  }

  /** 'name@in' = interior variant: weaker sky reflections and slightly darker (no sky occlusion otherwise). */
  static def(name) {
    if (DEFS[name]) return DEFS[name];
    const [base, variant] = name.split('@');
    if (variant === 'in' && DEFS[base]) {
      const d = DEFS[base], c = new THREE.Color(d.tint ?? d.color ?? 0xffffff).multiplyScalar(0.78);
      DEFS[name] = { ...d, tint: d.tex ? c.getHex() : undefined, color: d.tex ? undefined : c.getHex(), env: (d.env ?? 0.75) * 0.3 };
      return DEFS[name];
    }
    return null;
  }
  static surfaceOf(name) { return MaterialLibrary.def(name)?.surface || 'concrete'; }
  static textureSize(name) { const d = MaterialLibrary.def(name); return d?.tex ? TEXTURES[d.tex] : 2; }

  /** Returns (and lazily creates) a material; scanned textures stream in asynchronously. */
  get(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const def = MaterialLibrary.def(name);
    if (!def) throw new Error('Unknown material ' + name);
    const m = new THREE.MeshStandardMaterial({
      color: def.tint ?? def.color ?? 0xffffff,
      roughness: def.roughness ?? 1, metalness: def.metalness ?? (def.tex ? 1 : 0),
      emissive: def.emissive ?? 0x000000, emissiveIntensity: def.emissiveIntensity ?? 1,
      envMapIntensity: def.env ?? 0.75,
    });
    if (def.tex && !def.metalness) m.metalness = 1; // arm map blue channel scales metalness
    m.name = name;
    m.userData.surface = def.surface;
    m.userData.def = def;
    MaterialLibrary.enhance(m, { desat: def.desat || 0, grime: def.grime || 0, macro: !!def.tex || !!def.noise });
    this.cache.set(name, m);
    return m;
  }

  /** Loads all scanned maps needed by the given material names. */
  async load(names, quality) {
    this.quality = quality;
    const jobs = [];
    for (const name of names) {
      const m = this.get(name); const def = MaterialLibrary.def(name);
      if (!def.tex) continue;
      const base = `./assets/textures/${def.tex}/`;
      jobs.push(this.assets.texture(base + 'diff.jpg', { srgb: true }).then(t => { m.map = t; m.needsUpdate = true; }));
      if (quality.normalMaps) {
        jobs.push(this.assets.texture(base + 'nor.jpg', { kind: 'normal' }).then(t => { m.normalMap = t; m.normalScale.set(1, 1); m.needsUpdate = true; }));
      } else if (m.normalMap) { m.normalMap = null; m.needsUpdate = true; }
      if (quality.packedMaps) {
        jobs.push(this.assets.texture(base + 'arm.jpg', { kind: 'arm' }).then(t => {
          m.aoMap = t; m.roughnessMap = t; m.metalnessMap = t; m.roughness = 1; m.aoMapIntensity = 0.9; m.needsUpdate = true;
        }));
      } else {
        m.aoMap = m.roughnessMap = m.metalnessMap = null; m.metalness = 0;
        m.roughness = def.surface === 'metal' ? 0.55 : 0.9; m.needsUpdate = true;
      }
    }
    await Promise.all(jobs);
  }

  usedUrls() {
    const urls = new Set();
    for (const m of this.cache.values()) for (const k of ['map', 'normalMap', 'aoMap']) if (m[k]?.source?.data?.src) urls.add(new URL(m[k].source.data.src).pathname);
    return urls;
  }

  setEnvReflections(on) {
    for (const m of this.cache.values()) m.envMapIntensity = on ? (m.userData.def.env ?? 0.75) : 0.25;
  }

  /*
   * Shader upgrades shared by every world material:
   *  - macro variation: low-frequency world-space noise breaks visible texture tiling;
   *  - grime: walls get darker, dirtier near the floor (wear);
   *  - desaturation: lets one scanned texture be recoloured (containers, painted metal).
   */
  static enhance(material, { desat = 0, grime = 0, macro = true } = {}) {
    if (!desat && !grime && !macro) return material;
    material.onBeforeCompile = shader => {
      shader.uniforms.uDesat = { value: desat };
      shader.uniforms.uGrime = { value: grime };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 sxWorld = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sxWorld = instanceMatrix * sxWorld;
          #endif
          vWPos = (modelMatrix * sxWorld).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWPos; uniform float uDesat; uniform float uGrime;
          float sxHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float sxNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(sxHash(i), sxHash(i+vec2(1,0)), f.x), mix(sxHash(i+vec2(0,1)), sxHash(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `
          #ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D( map, vMapUv );
            float sxL = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(sxL), uDesat);
            diffuseColor *= sampledDiffuseColor;
          #endif
          ${macro ? `
          float sxM = sxNoise(vWPos.xz * 0.11 + vWPos.y * 0.07) * 0.6 + sxNoise(vWPos.xz * 0.47 + vWPos.y * 0.31) * 0.4;
          diffuseColor.rgb *= mix(0.80, 1.12, sxM);` : ''}
          float sxG = uGrime * (1.0 - smoothstep(0.0, 0.9, vWPos.y)) * (0.55 + 0.45 * sxNoise(vWPos.xz * 2.3 + vWPos.y));
          diffuseColor.rgb *= 1.0 - sxG * 0.45;`);
    };
    material.customProgramCacheKey = () => `sx-${desat}-${grime}-${macro}`;
    return material;
  }
}
