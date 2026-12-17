import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { QUALITY_PRESETS } from '../settings/Settings.js';

/** Colour grading in linear HDR before tone mapping: contrast, saturation, tint, vignette, grain. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, contrast: { value: 1.05 }, saturation: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) },
    vignette: { value: 0.3 }, time: { value: 0 }, grain: { value: 0.02 }, damage: { value: 0 }, brightness: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contrast, saturation, vignette, time, grain, damage, brightness; uniform vec3 tint; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * tint * brightness;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      // contrast around mid-grey in log-ish space keeps highlights intact
      col = pow(max(col, 0.0) / 0.18, vec3(contrast)) * 0.18;
      vec2 d = vUv - 0.5; float v = 1.0 - dot(d, d) * vignette * 2.2;
      col *= clamp(v, 0.0, 1.0);
      col = mix(col, col * vec3(1.6, 0.35, 0.3), damage * smoothstep(0.15, 0.7, length(d)));
      col += (hash(vUv * 731.0 + time) - 0.5) * grain * (l + 0.05);
      gl_FragColor = vec4(col, c.a);
    }`,
};

export class GameRenderer {
  constructor(container, settings, tier) {
    this.settings = settings;
    this.tier = tier;
    const lowEnd = tier === 'low';
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowEnd, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.domElement.id = 'game-canvas';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; console.warn('WebGL context lost'); });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => { this.lost = false; });
    this.composer = null; this.preset = null; this.scale = 1;
    this.grade = { contrast: 1.05, saturation: 1, tint: [1, 1, 1], vignette: 0.3 };
    this.focus = 10; this.dofActive = false; this.damage = 0;
  }

  get maxAnisotropy() { return this.renderer.capabilities.getMaxAnisotropy(); }

  /** Apply a preset name ('low'..'ultra'); rebuilds the post-processing chain. */
  apply(name, scene, viewScene, camera) {
    const p = QUALITY_PRESETS[name];
    this.presetName = name; this.preset = p;
    this.scene = scene; this.viewScene = viewScene; this.camera = camera;
    const r = this.renderer;
    const dpr = Math.min(window.devicePixelRatio || 1, p.pixelRatio) * (this.settings.get('renderScale') || 1) * this.scale;
    r.setPixelRatio(Math.max(0.5, dpr));
    r.shadowMap.enabled = p.shadows;
    r.shadowMap.type = THREE.PCFShadowMap; // r18x PCF filters with shadow.radius (soft on high presets)
    r.shadowMap.needsUpdate = true;
    this.buildComposer();
    scene?.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
  }

  buildComposer() {
    this.composer?.dispose(); this.composer = null;
    const p = this.preset; if (!p.post || !this.scene) return;
    const r = this.renderer, w = innerWidth, h = innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    const c = new EffectComposer(r, rt);
    c.setPixelRatio(r.getPixelRatio()); c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (p.ao) {
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: this.presetName === 'ultra' ? 16 : 10 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 0.85;
      c.addPass(ao); this.aoPass = ao;
    }
    if (p.dof) {
      this.bokeh = new BokehPass(this.scene, this.camera, { focus: 10, aperture: 0.00012, maxblur: 0.006 });
      this.bokeh.enabled = false;
      c.addPass(this.bokeh);
    } else this.bokeh = null;
    const vm = new RenderPass(this.viewScene, this.camera); vm.clear = false; vm.clearDepth = true;
    c.addPass(vm);
    if (p.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), this.settings.get('bloomStrength'), 0.55, 0.9); c.addPass(this.bloom); } else this.bloom = null;
    this.gradePass = new ShaderPass(GradeShader); c.addPass(this.gradePass);
    c.addPass(new OutputPass());
    if (p.aa === 'smaa') c.addPass(new SMAAPass());
    else if (p.aa === 'fxaa') c.addPass(new FXAAPass());
    this.composer = c;
    this.setGrade(this.grade);
  }

  setGrade(g) {
    this.grade = g;
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    u.contrast.value = g.contrast; u.saturation.value = g.saturation; u.tint.value.set(...g.tint); u.vignette.value = g.vignette;
    u.grain.value = this.presetName === 'ultra' ? 0.025 : 0.015;
  }

  setExposure(e) { this.renderer.toneMappingExposure = e * (this.settings.get('brightness') || 1); }

  /** Depth of field: focus on what the crosshair looks at while aiming (ultra only). */
  setFocus(distance, active) {
    if (!this.bokeh) return;
    this.focus += (distance - this.focus) * 0.15;
    this.bokeh.enabled = active;
    this.bokeh.uniforms.focus.value = this.focus;
    this.bokeh.uniforms.aperture.value = 0.00009;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  }

  get height() { return this.renderer.domElement.height; }

  render(dt) {
    if (this.lost) return;
    const r = this.renderer;
    if (this.composer) {
      if (this.gradePass) { this.gradePass.uniforms.time.value += dt; this.gradePass.uniforms.damage.value = this.damage; }
      if (this.bloom) this.bloom.strength = this.settings.get('bloomStrength');
      this.composer.render(dt);
    } else {
      r.autoClear = true; r.render(this.scene, this.camera);
      r.autoClear = false; r.clearDepth(); r.render(this.viewScene, this.camera); r.autoClear = true;
    }
  }

  /** Simple render for menu showcase scenes. */
  renderSimple(scene, camera) { const r = this.renderer; r.autoClear = true; r.render(scene, camera); }
}
