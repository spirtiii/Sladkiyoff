import * as THREE from 'three';

/** Original canvas-generated textures: decals, signs, windows, contact shadows. Created once, cached. */
export class ProceduralTextures {
  constructor() { this.cache = new Map(); }

  get(name, ...args) {
    const key = name + args.join('|');
    if (!this.cache.has(key)) {
      const fn = this[name];
      if (!fn) throw new Error('No procedural texture ' + name);
      const tex = fn.apply(this, args);
      this.cache.set(key, tex);
    }
    return this.cache.get(key);
  }

  _canvas(w, h, draw, { srgb = true, repeat = false, mip = true } = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = mip; t.anisotropy = 4;
    return t;
  }

  _rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  /** Vertical contact-shadow gradient (dark at v=0). */
  aoGradient() {
    return this._canvas(4, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, h, 0, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }, { mip: false });
  }

  /** Soft radial blob for under-object shadows. */
  blob() {
    return this._canvas(64, 64, (g, w) => {
      const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
  }

  crack(seed = 1) {
    const rnd = this._rng(seed * 7919);
    return this._canvas(256, 256, (g, w) => {
      g.strokeStyle = 'rgba(18,16,14,0.9)'; g.lineCap = 'round';
      const branch = (x, y, a, len, width, depth) => {
        g.lineWidth = width; g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < len; i++) {
          a += (rnd() - 0.5) * 0.7; x += Math.cos(a) * 6; y += Math.sin(a) * 6; g.lineTo(x, y);
          if (depth < 3 && rnd() < 0.08) { g.stroke(); branch(x, y, a + (rnd() - 0.5) * 2, len * 0.5, width * 0.6, depth + 1); g.beginPath(); g.moveTo(x, y); g.lineWidth = width; }
        }
        g.stroke();
      };
      for (let i = 0; i < 2; i++) branch(w / 2, w / 2, rnd() * Math.PI * 2, 22, 2.2, 0);
    });
  }

  stain(seed = 1, color = '30,25,18') {
    const rnd = this._rng(seed * 104729);
    return this._canvas(128, 128, (g, w) => {
      for (let i = 0; i < 26; i++) {
        const x = w / 2 + (rnd() - 0.5) * w * 0.5, y = w / 2 + (rnd() - 0.5) * w * 0.5, r = 8 + rnd() * 26;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, `rgba(${color},${0.18 + rnd() * 0.2})`); gr.addColorStop(1, `rgba(${color},0)`);
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
      }
    });
  }

  paper(seed = 1) {
    const rnd = this._rng(seed * 31337);
    return this._canvas(64, 64, (g) => {
      g.translate(32, 32); g.rotate((rnd() - 0.5) * 0.6);
      g.fillStyle = `hsl(45, 20%, ${78 + rnd() * 14}%)`; g.fillRect(-18, -24, 36, 48);
      g.fillStyle = 'rgba(40,40,50,0.55)';
      for (let i = 0; i < 9; i++) g.fillRect(-14, -18 + i * 4.5, 10 + rnd() * 18, 1.4);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-18, 10 + rnd() * 6, 36, 1);
    });
  }

  bulletHole() {
    return this._canvas(64, 64, (g, w) => {
      const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.18, 'rgba(15,12,10,0.95)'); gr.addColorStop(0.35, 'rgba(40,35,30,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
  }

  scorch() { return this.stain(77, '8,6,5'); }

  /** Signage with text (all original wording). */
  sign(text, bg = '#d9a21c', fg = '#151515', w = 256, h = 96, stripes = false) {
    return this._canvas(w, h, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (stripes) { g.fillStyle = fg; for (let x = -h; x < w; x += 28) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 14, h); g.lineTo(x + h + 14, 0); g.lineTo(x + h, 0); g.fill(); } g.fillStyle = bg; g.fillRect(10, h * 0.22, w - 20, h * 0.56); }
      g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = fg; g.font = `bold ${Math.floor(h * 0.42)}px "Russo One", Impact, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
      // weathering
      const rnd = this._rng(text.length * 97);
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; g.fillRect(rnd() * w, rnd() * h, rnd() * 18, rnd() * 4); }
    });
  }

  /** Big painted floor/wall marking, e.g. zone letters. */
  stencil(text, color = 'rgba(230,200,60,0.85)') {
    return this._canvas(256, 256, (g, w) => {
      g.fillStyle = color; g.font = 'bold 200px "Russo One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, w / 2 + 10);
      g.globalCompositeOperation = 'destination-out';
      const rnd = this._rng(text.charCodeAt(0));
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.6})`; g.beginPath(); g.arc(rnd() * w, rnd() * w, rnd() * 5, 0, 7); g.fill(); }
    });
  }

  /** Building window grid: albedo / emissive pairs. */
  windows(seed = 1, cols = 4, rows = 6, warm = true) {
    const rnd = this._rng(seed * 4999);
    const lit = [];
    const map = this._canvas(256, 384, (g, w, h) => {
      g.fillStyle = '#2a2e33'; g.fillRect(0, 0, w, h);
      const cw = w / cols, rh = h / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = c * cw + cw * 0.14, y = r * rh + rh * 0.16, ww = cw * 0.72, hh = rh * 0.64;
        const on = rnd() < 0.28; lit.push(on);
        const gr = g.createLinearGradient(x, y, x + ww, y + hh);
        gr.addColorStop(0, on ? (warm ? '#6b5a3c' : '#4c5a66') : '#1c2a36'); gr.addColorStop(1, on ? '#3a3226' : '#0d141b');
        g.fillStyle = gr; g.fillRect(x, y, ww, hh);
        g.fillStyle = '#555b60'; g.fillRect(x + ww / 2 - 1.5, y, 3, hh); g.fillRect(x - 3, y + hh, ww + 6, 4);
        if (!on && rnd() < 0.5) { g.fillStyle = 'rgba(180,170,150,0.35)'; g.fillRect(x, y, ww, hh * (0.2 + rnd() * 0.5)); } // blinds
      }
    }, { repeat: true });
    let i = 0;
    const emissive = this._canvas(256, 384, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      const cw = w / cols, rh = h / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (lit[i++]) { g.fillStyle = warm ? '#ffcf8a' : '#cfe3ff'; g.globalAlpha = 0.35 + (c * 7 + r * 3) % 5 * 0.1; g.fillRect(c * cw + cw * 0.14, r * rh + rh * 0.16, cw * 0.72, rh * 0.64); }
      }
    }, { repeat: true });
    const rough = this._canvas(64, 96, (g, w, h) => {
      g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, w, h);
      const cw = w / cols, rh = h / rows; g.fillStyle = '#141414';
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) g.fillRect(c * cw + cw * 0.14, r * rh + rh * 0.16, cw * 0.72, rh * 0.64);
    }, { srgb: false, repeat: true });
    return { map, emissive, rough };
  }

  /** Soft dust sprite for atmospheric particles. */
  dust() {
    return this._canvas(32, 32, (g, w) => {
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
  }

  smoke() {
    const rnd = this._rng(5);
    return this._canvas(128, 128, (g, w) => {
      for (let i = 0; i < 40; i++) {
        const x = 64 + (rnd() - 0.5) * 60, y = 64 + (rnd() - 0.5) * 60, r = 14 + rnd() * 30;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
      }
    });
  }

  flash() {
    return this._canvas(128, 128, (g, w) => {
      g.translate(64, 64);
      for (let i = 0; i < 7; i++) {
        g.rotate(Math.PI * 2 / 7 + 0.3);
        const gr = g.createLinearGradient(0, 0, 60, 0);
        gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(1, 'rgba(255,150,40,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(0, -6); g.lineTo(58, 0); g.lineTo(0, 6); g.fill();
      }
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 34);
      gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.4, 'rgba(255,200,90,0.8)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
      g.fillStyle = gr; g.fillRect(-64, -64, 128, 128);
    });
  }

  /** Light cone gradient for volumetric-looking lamp beams. */
  beam() {
    return this._canvas(64, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const side = g.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,1)'); side.addColorStop(0.5, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = side; g.fillRect(0, 0, w, h);
    });
  }

  /** Weapon skins. */
  skin(kind) {
    return this._canvas(256, 256, (g, w) => {
      if (kind === 'redline') {
        g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, w, w);
        g.fillStyle = '#b3171b'; for (let i = 0; i < 6; i++) g.fillRect(0, 30 + i * 40, w, 6 + (i % 2) * 6);
        g.fillStyle = '#2a2c30'; for (let i = 0; i < 40; i++) g.fillRect((i * 53) % w, (i * 97) % w, 30, 2);
      } else if (kind === 'asimov') {
        g.fillStyle = '#efe9da'; g.fillRect(0, 0, w, w);
        g.fillStyle = '#e8641b'; g.fillRect(0, w * 0.55, w, w * 0.45);
        g.fillStyle = '#1d1f22'; g.fillRect(0, w * 0.52, w, 8); for (let i = 0; i < 8; i++) g.fillRect(i * 34, 0, 3, w * 0.52);
      } else if (kind === 'tiger') {
        g.fillStyle = '#d7922f'; g.fillRect(0, 0, w, w);
        g.fillStyle = '#1a120b'; for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(i * 20, 0); g.quadraticCurveTo(i * 20 + 30, w / 2, i * 20 - 6, w); g.lineTo(i * 20 + 6, w); g.quadraticCurveTo(i * 20 + 38, w / 2, i * 20 + 10, 0); g.fill(); }
      } else if (kind === 'arctic') {
        g.fillStyle = '#d8dee4'; g.fillRect(0, 0, w, w);
        const rnd = this._rng(3); const cols = ['#9aa6b2', '#5e6b78', '#f2f5f7'];
        for (let i = 0; i < 120; i++) { g.fillStyle = cols[i % 3]; g.fillRect(Math.floor(rnd() * 16) * 16, Math.floor(rnd() * 16) * 16, 16 * (1 + Math.floor(rnd() * 3)), 16); }
      } else if (kind === 'wood') {
        const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, '#6a3a1c'); grd.addColorStop(0.5, '#7c4824'); grd.addColorStop(1, '#5e321a');
        g.fillStyle = grd; g.fillRect(0, 0, w, w);
        const rnd = this._rng(11);
        for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '40,20,8' : '150,90,50'},${0.15 + rnd() * 0.25})`; g.lineWidth = 0.5 + rnd() * 1.5; const y = rnd() * w; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 20, w * 0.6, y + (rnd() - 0.5) * 20, w, y + (rnd() - 0.5) * 10); g.stroke(); }
      } else {
        g.fillStyle = '#2b2c2e'; g.fillRect(0, 0, w, w);
        g.fillStyle = 'rgba(255,255,255,0.04)'; for (let i = 0; i < 200; i++) g.fillRect((i * 37) % w, (i * 71) % w, 12, 1);
      }
    }, { repeat: true });
  }
}
