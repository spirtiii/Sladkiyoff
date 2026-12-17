// Persistent user settings (graphics, audio, controls, HUD) stored in localStorage.
const KEY = 'sladkiyoff.settings.v2';

export const QUALITY_PRESETS = {
  low: {
    label: 'НИЗКАЯ', pixelRatio: 0.85, shadows: false, shadowMap: 0, softShadows: false,
    post: false, ao: false, bloom: false, dof: false, aa: 'none', normalMaps: false, packedMaps: false,
    anisotropy: 1, pointLights: 0, decals: 0.35, particles: 0.35, detailDistance: 24, drawDistance: 70,
    animRate: 0.5, envReflections: false,
  },
  medium: {
    label: 'СРЕДНЯЯ', pixelRatio: 1.0, shadows: true, shadowMap: 1024, softShadows: false,
    post: false, ao: false, bloom: false, dof: false, aa: 'msaa', normalMaps: true, packedMaps: true,
    anisotropy: 4, pointLights: 2, decals: 0.7, particles: 0.65, detailDistance: 38, drawDistance: 110,
    animRate: 1, envReflections: true,
  },
  high: {
    label: 'ВЫСОКАЯ', pixelRatio: 1.5, shadows: true, shadowMap: 2048, softShadows: true,
    post: true, ao: true, bloom: true, dof: false, aa: 'fxaa', normalMaps: true, packedMaps: true,
    anisotropy: 8, pointLights: 4, decals: 1, particles: 1, detailDistance: 55, drawDistance: 160,
    animRate: 1, envReflections: true,
  },
  ultra: {
    label: 'УЛЬТРА', pixelRatio: 2, shadows: true, shadowMap: 4096, softShadows: true,
    post: true, ao: true, bloom: true, dof: true, aa: 'smaa', normalMaps: true, packedMaps: true,
    anisotropy: 16, pointLights: 6, decals: 1, particles: 1.4, detailDistance: 80, drawDistance: 220,
    animRate: 1, envReflections: true,
  },
};

const DEFAULTS = {
  quality: 'auto',          // auto | low | medium | high | ultra
  autoAdjust: true,         // lower quality automatically when FPS drops
  renderScale: 1,           // multiplier on preset pixel ratio
  fov: 100,                 // horizontal FOV (degrees), converted per aspect ratio
  showFps: false,
  bloomStrength: 0.55,
  brightness: 1,
  // audio
  masterVolume: 0.8, sfxVolume: 0.9, musicVolume: 0.5, uiVolume: 0.7,
  // controls
  sensitivity: 1, adsSensitivity: 0.6, invertY: false, lookSmoothing: 0.35,
  vibration: true, leftFire: true, autoFire: false,
  // HUD
  hudOpacity: 0.85, hudScale: 1,
  // game
  difficulty: 'normal', mode: 'tdm', map: 'industrial', skin: 'default', character: 'operator',
  matchMinutes: 5,
};

export class Settings {
  constructor() {
    this.data = { ...DEFAULTS };
    try { Object.assign(this.data, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* corrupted storage: keep defaults */ }
    this.listeners = new Set();
  }
  get(k) { return this.data[k]; }
  set(k, v) {
    if (this.data[k] === v) return;
    this.data[k] = v;
    this.save();
    this.listeners.forEach(fn => fn(k, v));
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* private mode */ } }
  reset() { this.data = { ...DEFAULTS }; this.save(); Object.keys(this.data).forEach(k => this.listeners.forEach(fn => fn(k, this.data[k]))); }
  static defaults() { return { ...DEFAULTS }; }
}
