/**
 * Device tier detection + runtime FPS monitoring with automatic quality step-down.
 */
const ORDER = ['low', 'medium', 'high', 'ultra'];

export function detectTier() {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  const mem = navigator.deviceMemory || (mobile ? 3 : 8);
  const cores = navigator.hardwareConcurrency || 4;
  let gpu = '';
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER)) || '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* ignore */ }
  const g = gpu.toLowerCase();
  let tier = 'medium';
  if (/swiftshader|llvmpipe|software|mali-4|mali-t|adreno \(tm\) [3-5]\d\d|powervr/.test(g)) tier = 'low';
  else if (mobile) {
    if (/apple gpu|apple m\d|adreno \(tm\) (7[3-9]\d|8\d\d)|mali-g7[1-9]|mali-g[89]\d|immortalis|xclipse/.test(g) && mem >= 4) tier = 'high';
    else if (mem <= 2 || cores <= 4) tier = 'low';
    else tier = 'medium';
  } else {
    if (/rtx|radeon rx|geforce gtx 1[0-9]\d\d|apple m[2-9]|arc a/.test(g)) tier = 'ultra';
    else if (/intel.*(uhd|hd) graphics [4-6]\d\d/.test(g)) tier = 'medium';
    else tier = 'high';
  }
  return { tier, mobile, gpu, mem, cores };
}

export class PerfMonitor {
  constructor() {
    this.samples = []; this.window = 0; this.bad = 0; this.good = 0; this.fps = 60; this.frameMs = 16.7;
    this.onDowngrade = null; this.enabled = true; this.cooldown = 4;
  }
  reset() { this.samples.length = 0; this.window = 0; this.bad = 0; this.good = 0; this.cooldown = 4; }
  /** Called once per frame with real (uncapped) dt in seconds. */
  frame(dt, current) {
    this.samples.push(dt); this.window += dt;
    if (this.window < 1.5) return;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    this.fps = 1 / avg; this.frameMs = avg * 1000;
    this.samples.length = 0; this.window = 0;
    if (this.cooldown > 0) { this.cooldown--; return; }
    if (!this.enabled) return;
    if (1 / p90 < 38 && this.fps < 45) this.bad++; else this.bad = Math.max(0, this.bad - 1);
    if (this.bad >= 3) {
      const i = ORDER.indexOf(current);
      this.bad = 0; this.cooldown = 3;
      if (i > 0) this.onDowngrade?.(ORDER[i - 1], false);
      else this.onDowngrade?.(current, true); // already lowest: reduce resolution instead
    }
  }
}
export { ORDER as QUALITY_ORDER };
