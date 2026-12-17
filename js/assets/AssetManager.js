import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/**
 * Loads and caches textures / HDR environments with progress tracking.
 * Every request resolves (never rejects): on failure a procedural fallback is
 * returned so a missing file can never break the game.
 */
export class AssetManager {
  constructor(renderer) {
    this.renderer = renderer;
    this.textureLoader = new THREE.TextureLoader();
    this.hdrLoader = new HDRLoader();
    this.cache = new Map();          // url -> Promise<Texture>
    this.textures = new Map();       // url -> Texture (resolved)
    this.envCache = new Map();       // url -> Promise<{env, background}>
    this.failed = [];
    this.pending = 0; this.done = 0;
    this.onProgress = null;
    this.anisotropy = 4;
  }

  resetProgress() { this.pending = 0; this.done = 0; }
  get progress() { return this.pending ? this.done / this.pending : 1; }
  _track(promise) {
    this.pending++;
    return promise.finally(() => { this.done++; this.onProgress?.(this.progress); });
  }

  texture(url, { srgb = false, repeat = true, kind = srgb ? 'color' : 'normal' } = {}) {
    if (this.cache.has(url)) return this.cache.get(url);
    const p = this._track(new Promise(resolve => {
      this.textureLoader.load(url, tex => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = this.anisotropy;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        this.textures.set(url, tex);
        resolve(tex);
      }, undefined, () => {
        console.warn('[assets] fallback for', url);
        this.failed.push(url);
        const tex = AssetManager.fallbackTexture(kind);
        this.cache.delete(url); // allow retry next time
        resolve(tex);
      });
    }));
    this.cache.set(url, p);
    return p;
  }

  environment(hdrUrl, jpgUrl) {
    const key = hdrUrl + '|' + jpgUrl;
    if (this.envCache.has(key)) return this.envCache.get(key);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const hdr = this._track(new Promise(resolve => {
      this.hdrLoader.load(hdrUrl, t => {
        t.mapping = THREE.EquirectangularReflectionMapping;
        const env = pmrem.fromEquirectangular(t).texture;
        t.dispose(); pmrem.dispose();
        resolve(env);
      }, undefined, () => { this.failed.push(hdrUrl); pmrem.dispose(); resolve(null); });
    }));
    const bg = this._track(new Promise(resolve => {
      this.textureLoader.load(jpgUrl, t => {
        t.mapping = THREE.EquirectangularReflectionMapping;
        t.colorSpace = THREE.SRGBColorSpace;
        resolve(t);
      }, undefined, () => { this.failed.push(jpgUrl); resolve(null); });
    }));
    const p = Promise.all([hdr, bg]).then(([env, background]) => ({ env, background }));
    this.envCache.set(key, p);
    return p;
  }

  setAnisotropy(a) {
    this.anisotropy = a;
    for (const t of this.textures.values()) { if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; } }
  }

  /** Free GPU memory of textures whose url is not in keep. */
  release(keepUrls) {
    for (const [url, tex] of this.textures) {
      if (!keepUrls.has(url)) { tex.dispose(); this.textures.delete(url); this.cache.delete(url); }
    }
  }

  static fallbackTexture(kind = 'color') {
    // Neutral substitute so a missing file degrades gracefully instead of breaking materials.
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = { color: '#8a8a86', normal: '#8080ff', arm: '#ffc800' }[kind] || '#888'; g.fillRect(0, 0, 64, 64);
    if (kind === 'color') { g.fillStyle = '#7d7d79'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  }
}
