/*
 * Web Audio engine. Real CC0 recordings (assets/audio, see assets/CREDITS.md) are loaded in the
 * background with several variants per sound; every sound also has a synthesised fallback, so the
 * game is never silent if a file fails to load. Spatial sounds use HRTF panning, distance / occlusion low-pass
 * filtering and a convolution reverb whose wet mix follows the room the listener is in.
 */
import { SAMPLES } from './samples.js';

const SR_AMB = 22050;

/** Drops leading silence / encoder padding so gunshots start on the exact frame they are fired. */
function trimStart(buf, ctx, threshold = 0.004) {
  const ch = buf.getChannelData(0); let i = 0;
  while (i < ch.length && Math.abs(ch[i]) < threshold) i++;
  i = Math.max(0, i - Math.floor(buf.sampleRate * 0.001));
  if (i < buf.sampleRate * 0.002) return buf;
  const out = ctx.createBuffer(buf.numberOfChannels, buf.length - i, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(i), c);
  return out;
}

function rngFactory(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }

export class AudioEngine {
  constructor(settings) {
    this.settings = settings; this.ctx = null; this.buffers = {}; this.ambient = null; this.music = null;
    this.reverbMix = 0; this.lastFoot = 0; this.voices = 0;
    this.variants = {}; this.lastVariant = {};
  }

  /** Must be called from a user gesture (iOS). Safe to call repeatedly. */
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.ui = ctx.createGain(); this.musicBus = ctx.createGain(); this.ambBus = ctx.createGain();
    for (const g of [this.sfx, this.ui, this.musicBus, this.ambBus]) g.connect(this.master);
    // reverbs
    this.revIn = ctx.createConvolver(); this.revIn.buffer = this.impulse(2.3, 2.2, 0.03);
    this.revOut = ctx.createConvolver(); this.revOut.buffer = this.impulse(1.0, 3.5, 0.08);
    this.revInGain = ctx.createGain(); this.revOutGain = ctx.createGain();
    this.revSend = ctx.createGain(); this.revSend.gain.value = 0.55;
    this.revSend.connect(this.revIn).connect(this.revInGain).connect(this.sfx);
    this.revSend.connect(this.revOut).connect(this.revOutGain).connect(this.sfx);
    this.setRoom(0, true);
    this.applyVolumes();
    this.generate();
    this.loadSamples();
    document.addEventListener('visibilitychange', () => { if (!this.ctx) return; document.hidden ? this.ctx.suspend() : this.ctx.resume(); });
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.get('masterVolume'), t, 0.05);
    this.sfx.gain.setTargetAtTime(s.get('sfxVolume'), t, 0.05);
    this.ambBus.gain.setTargetAtTime(s.get('sfxVolume') * 0.8, t, 0.05);
    this.ui.gain.setTargetAtTime(s.get('uiVolume'), t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.get('musicVolume'), t, 0.05);
  }

  /** 0 = open air, 1 = big closed room. Crossfades the reverb. */
  setRoom(amount, instant = false) {
    if (!this.ctx) return;
    if (!instant && Math.abs(amount - this.reverbMix) < 0.01) return;
    this.reverbMix = amount;
    const t = this.ctx.currentTime, tc = instant ? 0.001 : 0.35;
    this.revInGain.gain.setTargetAtTime(amount * 0.9, t, tc);
    this.revOutGain.gain.setTargetAtTime((1 - amount) * 0.45, t, tc);
  }

  impulse(seconds, decay, predelay) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * seconds), b = this.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), r = rngFactory(c + 7); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr; if (t < predelay) { d[i] = 0; continue; }
        lp += (r() - lp) * (0.25 + 0.6 * Math.exp(-t * 3)); // darker tail
        d[i] = lp * Math.pow(1 - t / seconds, decay) * (t < predelay + 0.02 ? (t - predelay) / 0.02 : 1);
        if (decay > 3 && Math.random() < 0.0006) d[i] += r() * 0.6; // sparse outdoor reflections
      }
    }
    return b;
  }

  // ------------------------------------------------------------------ synthesis
  buf(seconds, fn, sr = this.ctx.sampleRate) {
    const n = Math.max(1, Math.floor(sr * seconds)), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    fn(d, sr, n);
    let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < n; i++) d[i] /= peak;
    return b;
  }

  generate() {
    const B = this.buffers;
    const shot = (len, crackDecay, bodyCut, bodyDecay, thumpHz, thumpDecay, seed) => this.buf(len, (d, sr, n) => {
      const r = rngFactory(seed); let lp = 0, hp = 0, prev = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = r();
        hp = 0.85 * (hp + w - prev); prev = w;
        lp += (w - lp) * bodyCut;
        const crack = hp * Math.exp(-t / crackDecay) * 0.9;
        const body = lp * Math.exp(-t / bodyDecay) * 2.2;
        const thump = Math.sin(2 * Math.PI * thumpHz * t * (1 - t * 2)) * Math.exp(-t / thumpDecay) * 1.1;
        const tail = lp * Math.exp(-t / (bodyDecay * 3)) * 0.4;
        d[i] = crack + body + thump + tail;
      }
    });
    B.ak = shot(0.7, 0.012, 0.16, 0.07, 95, 0.06, 1);
    B.glock = shot(0.45, 0.008, 0.22, 0.045, 140, 0.04, 2);
    B.awp = shot(1.4, 0.018, 0.09, 0.14, 62, 0.14, 3);
    B.shotFar = shot(1.0, 0.004, 0.05, 0.12, 55, 0.15, 4);
    const noiseBurst = (len, cut, decay, seed, hpAmt = 0) => this.buf(len, (d, sr, n) => {
      const r = rngFactory(seed); let lp = 0, prev = 0, hp = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, w = r(); lp += (w - lp) * cut; hp = 0.9 * (hp + lp - prev); prev = lp; d[i] = (hpAmt ? hp : lp) * Math.exp(-t / decay); }
    });
    const ring = (len, freqs, decay, seed, noiseAmt = 0.3) => this.buf(len, (d, sr, n) => {
      const r = rngFactory(seed);
      for (let i = 0; i < n; i++) { const t = i / sr; let s = 0; freqs.forEach((f, k) => { s += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (decay / (1 + k * 0.4))) / (1 + k); }); d[i] = s + r() * noiseAmt * Math.exp(-t / 0.01); }
    });
    // footsteps (3 variants per surface)
    for (let v = 0; v < 3; v++) {
      B['step_concrete' + v] = this.buf(0.16, (d, sr, n) => { const r = rngFactory(10 + v); let lp = 0, prev = 0, hp = 0; for (let i = 0; i < n; i++) { const t = i / sr, w = r(); lp += (w - lp) * 0.35; hp = 0.8 * (hp + lp - prev); prev = lp; d[i] = hp * Math.exp(-t / 0.018) * 0.8 + Math.sin(2 * Math.PI * (90 + v * 12) * t) * Math.exp(-t / 0.025) * 0.6 + (t > 0.04 ? hp * Math.exp(-(t - 0.04) / 0.015) * 0.4 : 0); } });
      B['step_metal' + v] = this.buf(0.35, (d, sr, n) => { const r = rngFactory(20 + v); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = r() * Math.exp(-t / 0.012) * 0.6 + (Math.sin(2 * Math.PI * (420 + v * 37) * t) * 0.5 + Math.sin(2 * Math.PI * (1130 + v * 61) * t) * 0.35 + Math.sin(2 * Math.PI * 2310 * t) * 0.2) * Math.exp(-t / 0.09); } });
      B['step_wood' + v] = this.buf(0.2, (d, sr, n) => { const r = rngFactory(30 + v); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; lp += (r() - lp) * 0.12; d[i] = lp * Math.exp(-t / 0.03) * 2 + Math.sin(2 * Math.PI * (180 + v * 20) * t) * Math.exp(-t / 0.04); } });
      B['step_sand' + v] = this.buf(0.22, (d, sr, n) => { const r = rngFactory(40 + v); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; lp += (r() - lp) * 0.3; const grain = Math.abs(r()) > 0.92 ? r() : 0; d[i] = (lp * 0.6 + grain) * Math.exp(-t / 0.06) * Math.min(1, t / 0.01); } });
    }
    B.step_glass0 = B.step_concrete0; B.step_flesh0 = B.step_wood0;
    // impacts
    B.imp_concrete = noiseBurst(0.18, 0.5, 0.03, 50, 1);
    B.imp_metal = ring(0.5, [1850, 2930, 4100], 0.12, 51, 0.6);
    B.imp_wood = this.buf(0.2, (d, sr, n) => { const r = rngFactory(52); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; lp += (r() - lp) * 0.2; d[i] = lp * Math.exp(-t / 0.02) + Math.sin(2 * Math.PI * 320 * t) * Math.exp(-t / 0.04) * 0.8; } });
    B.imp_sand = noiseBurst(0.2, 0.15, 0.05, 53);
    B.imp_flesh = noiseBurst(0.15, 0.08, 0.035, 54);
    B.imp_glass = ring(0.4, [3200, 4700, 6100], 0.08, 55, 0.8);
    // weapon foley
    const click = (seed, f = 2400, decay = 0.006) => this.buf(0.08, (d, sr, n) => { const r = rngFactory(seed); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (r() * 0.7 + Math.sin(2 * Math.PI * f * t) * 0.5) * Math.exp(-t / decay); } });
    B.click = click(60); B.empty = click(61, 3200, 0.004);
    B.magOut = this.buf(0.3, (d, sr, n) => { const r = rngFactory(62); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = r() * Math.exp(-t / 0.01) * 0.8 + r() * 0.15 * Math.exp(-t / 0.15) * (t > 0.03 ? 1 : 0) + Math.sin(2 * Math.PI * 900 * t) * Math.exp(-t / 0.03) * 0.3; } });
    B.magIn = this.buf(0.3, (d, sr, n) => { const r = rngFactory(63); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = r() * Math.exp(-t / 0.006) + Math.sin(2 * Math.PI * 600 * t) * Math.exp(-t / 0.05) * 0.6 + (t > 0.09 ? r() * Math.exp(-(t - 0.09) / 0.005) : 0); } });
    B.bolt = this.buf(0.35, (d, sr, n) => { const r = rngFactory(64); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = r() * (Math.exp(-t / 0.006) + (t > 0.16 ? Math.exp(-(t - 0.16) / 0.006) * 1.2 : 0)) + Math.sin(2 * Math.PI * 1400 * t) * Math.exp(-t / 0.02) * 0.3; } });
    B.swing = this.buf(0.3, (d, sr, n) => { const r = rngFactory(65); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = 0.05 + 0.4 * Math.sin(Math.PI * t / 0.3); lp += (r() - lp) * k; d[i] = lp * Math.sin(Math.PI * t / 0.3); } });
    B.shell = ring(0.3, [5200, 7400], 0.05, 66, 0.1);
    B.bounce = ring(0.25, [2600, 3900], 0.05, 67, 0.4);
    B.pin = click(68, 1800, 0.01);
    B.explosion = this.buf(2.6, (d, sr, n) => { const r = rngFactory(69); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, c = 0.02 + 0.3 * Math.exp(-t / 0.15); lp += (r() - lp) * c; d[i] = lp * 3 * Math.exp(-t / 0.5) + Math.sin(2 * Math.PI * 48 * t * (1 - t * 0.1)) * Math.exp(-t / 0.35) * 0.9 + r() * Math.exp(-t / 0.02) * 0.5; } });
    // feedback / UI
    const tone = (len, f, decay, type = 'sine', f2 = f) => this.buf(len, (d, sr, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr, fr = f + (f2 - f) * (t / len); ph += 2 * Math.PI * fr / sr; const s = type === 'sine' ? Math.sin(ph) : (type === 'tri' ? Math.asin(Math.sin(ph)) * 0.6 : ((ph / Math.PI) % 2) - 1); d[i] = s * Math.exp(-t / decay) * Math.min(1, t / 0.003); } });
    B.hit = tone(0.06, 1900, 0.018, 'tri');
    B.headshot = ring(0.35, [1760, 2640, 3520], 0.12, 70, 0.05);
    B.kill = this.buf(0.32, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, f = t < 0.1 ? 880 : 1320; d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-((t % 0.1) / 0.06)) * (t < 0.3 ? 1 : 0) * 0.8; } });
    B.hurt = noiseBurst(0.22, 0.04, 0.06, 71);
    B.hover = tone(0.04, 1500, 0.012, 'sine');
    B.uiClick = tone(0.07, 900, 0.02, 'tri', 1300);
    B.confirm = this.buf(0.35, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr, f = t < 0.12 ? 660 : 990; d[i] = Math.asin(Math.sin(2 * Math.PI * f * t)) * 0.6 * Math.exp(-((t < 0.12 ? t : t - 0.12) / 0.08)); } });
    B.back = tone(0.18, 700, 0.06, 'tri', 420);
    B.beep = tone(0.16, 880, 0.08, 'sine');
    B.go = this.buf(0.9, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr; let s = 0; for (const f of [220, 277.2, 329.6, 440]) s += ((f * t) % 1 - 0.5) * 0.35; d[i] = s * Math.min(1, t / 0.02) * Math.exp(-t / 0.4); } });
    B.victory = this.chord([523.3, 659.3, 784, 1046.5], 2.4, true);
    B.defeat = this.chord([440, 349.2, 293.7, 220], 2.4, false);
    B.levelup = this.chord([659.3, 784, 987.8, 1318.5], 1.4, true);
  }

  chord(freqs, len, rising) {
    return this.buf(len, (d, sr, n) => {
      for (let i = 0; i < n; i++) {
        const t = i / sr; let s = 0;
        freqs.forEach((f, k) => { const st = k * 0.11; if (t < st) return; const tt = t - st; s += (Math.sin(2 * Math.PI * f * tt) + 0.3 * Math.sin(4 * Math.PI * f * tt)) * Math.exp(-tt / (rising ? 0.9 : 0.7)) * Math.min(1, tt / 0.01); });
        d[i] = s;
      }
    });
  }

  /** Long loopable ambience bed per map, generated lazily at low sample rate. */
  ambienceBuffer(kind) {
    const key = 'amb_' + kind;
    if (this.buffers[key]) return this.buffers[key];
    const len = 12, fade = 1.2;
    const raw = this.buf(len + fade, (d, sr, n) => {
      const r = rngFactory(kind.length * 31); let b1 = 0, b2 = 0, lp = 0;
      const events = [];
      for (let k = 0; k < 7; k++) events.push({ t: Math.abs(r()) * len, f: 300 + Math.abs(r()) * 900, kind: Math.floor(Math.abs(r()) * 3) });
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = r();
        b1 = 0.997 * b1 + w * 0.03; b2 += (w - b2) * 0.05; lp += (w - lp) * 0.015;
        let s = 0;
        if (kind === 'desert') {
          const gust = 0.55 + 0.45 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
          s = b2 * gust * 0.9 + b1 * 0.5;
          for (const e of events) { const tt = t - e.t; if (tt > 0 && tt < 0.25 && e.kind === 0) s += Math.sin(2 * Math.PI * (2400 + 900 * Math.sin(tt * 60)) * tt) * Math.exp(-tt / 0.06) * 0.08; }
        } else if (kind === 'industrial') {
          s = b1 * 0.8 + Math.sin(2 * Math.PI * 50 * t) * 0.12 + Math.sin(2 * Math.PI * 100 * t) * 0.06 + lp * 0.6 * (0.7 + 0.3 * Math.sin(t * 0.4));
          for (const e of events) { const tt = t - e.t; if (tt > 0 && tt < 1) s += Math.sin(2 * Math.PI * e.f * tt) * Math.exp(-tt / 0.25) * 0.1 * (e.kind === 1 ? 1 : 0.3); }
        } else if (kind === 'city') {
          const swell = 0.6 + 0.4 * Math.sin(t * 0.5) * Math.sin(t * 0.17);
          s = b1 * 1.1 * swell + lp * 0.5;
          for (const e of events) { const tt = t - e.t; if (tt > 0 && tt < 0.5 && e.kind === 2) s += Math.sign(Math.sin(2 * Math.PI * 392 * tt)) * 0.02 * Math.min(1, tt * 20) * Math.exp(-tt / 0.3); }
        } else if (kind === 'warehouse') {
          s = lp * 0.9 + Math.sin(2 * Math.PI * 100 * t) * 0.03 + Math.sin(2 * Math.PI * 200 * t) * 0.015 + b1 * 0.4;
          for (const e of events) { const tt = t - e.t; if (tt > 0 && tt < 1.5 && e.kind !== 2) s += Math.sin(2 * Math.PI * e.f * 0.5 * tt) * Math.exp(-tt / 0.4) * 0.05; }
        } else if (kind === 'menu') {
          const chords = [[110, 164.8, 220, 261.6], [98, 146.8, 196, 246.9], [87.3, 130.8, 174.6, 220], [98, 146.8, 196, 293.7]];
          const c = chords[Math.floor(t / 3) % 4]; const local = (t % 3) / 3;
          const env = Math.min(1, local * 4) * Math.min(1, (1 - local) * 4 + 0.3);
          for (const f of c) s += (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2.003 * t)) * 0.12 * env;
          s += Math.sin(2 * Math.PI * 55 * t) * 0.15 * (0.5 + 0.5 * Math.sin(2 * Math.PI * t / 1.5)) + lp * 0.15;
        }
        d[i] = s;
      }
    }, SR_AMB);
    // crossfade tail into head -> seamless loop
    const sr = SR_AMB, n = Math.floor(len * sr), f = Math.floor(fade * sr), src = raw.getChannelData(0);
    const out = this.ctx.createBuffer(1, n, sr), d = out.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = src[i];
    for (let i = 0; i < f; i++) { const k = i / f; d[i] = src[i] * k + src[n + i] * (1 - k); }
    this.buffers[key] = out;
    return out;
  }

  // ------------------------------------------------------------------ recorded samples
  async loadSamples() {
    const ogg = !!document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"');
    const order = ogg ? ['ogg', 'mp3'] : ['mp3', 'ogg'];
    const decode = ab => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej));
    const load = async file => {
      for (const ext of order) {
        try {
          const r = await fetch(`./assets/audio/${file}.${ext}`); if (!r.ok) continue;
          return trimStart(await decode(await r.arrayBuffer()), this.ctx);
        } catch { /* try next format */ }
      }
      return null;
    };
    await Promise.all(Object.entries(SAMPLES).map(async ([name, files]) => {
      const bufs = (await Promise.all(files.map(load))).filter(Boolean);
      if (bufs.length) this.variants[name] = bufs;
    }));
    // ambience started before the recordings arrived: swap the synthesised bed for the real one
    if (this.ambient && !this.ambient.recorded && this.variants['amb_' + this.ambient.kind]) this.startAmbience(this.ambient.kind);
  }

  /** Random recorded variant (never the same twice in a row), else the synthesised buffer. */
  pick(name) {
    const v = this.variants[name];
    if (!v) return this.buffers[name] || (name.endsWith('_3p') ? this.pick(name.slice(0, -3)) : undefined);
    if (v.length === 1) return v[0];
    let i = Math.floor(Math.random() * v.length);
    if (i === this.lastVariant[name]) i = (i + 1) % v.length;
    this.lastVariant[name] = i;
    return v[i];
  }

  // ------------------------------------------------------------------ playback
  /** Non-spatial sound (UI / first person). */
  play(name, { volume = 1, rate = 1, jitter = 0.04, bus = 'sfx', reverb = 0 } = {}) {
    const buf = this.ctx && this.pick(name); if (!buf) return;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * jitter * 2);
    const g = this.ctx.createGain(); g.gain.value = volume;
    src.connect(g).connect(bus === 'ui' ? this.ui : this.sfx);
    if (reverb) { const s = this.ctx.createGain(); s.gain.value = reverb; g.connect(s).connect(this.revSend); }
    src.start();
  }

  /** 3D sound at a world position with distance / occlusion filtering. */
  playAt(name, pos, { volume = 1, rate = 1, jitter = 0.05, ref = 2.5, occluded = false, reverb = 0.5, far = null } = {}) {
    if (!this.ctx || this.voices > 56 || !this.pick(name)) return;
    // under load drop minor sounds first so gunshots and explosions are never lost
    if (this.voices > 32 && /^(step_|imp_|shell|bounce)/.test(name)) return;
    const L = this.listenerPos; const dist = L ? Math.hypot(pos.x - L.x, pos.y - L.y, pos.z - L.z) : 0;
    if (dist > 140) return;
    const useFar = far && dist > 35;
    const src = this.ctx.createBufferSource(); src.buffer = this.pick(useFar ? far : name);
    src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * jitter * 2);
    const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass';
    filter.frequency.value = Math.max(500, 18000 / (1 + dist * 0.06)) * (occluded ? 0.12 : 1);
    const g = this.ctx.createGain(); g.gain.value = volume * (occluded ? 0.55 : 1);
    const p = this.ctx.createPanner();
    p.panningModel = this.settings.get('quality') === 'low' ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 150;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    src.connect(filter).connect(g).connect(p).connect(this.sfx);
    if (reverb) { const s = this.ctx.createGain(); s.gain.value = reverb * Math.min(1, 0.4 + dist / 40); p.connect(s).connect(this.revSend); }
    this.voices++; src.onended = () => { this.voices--; };
    src.start();
  }

  footstep(surface, pos, volume = 0.5, local = false) {
    let name;
    if (this.variants['step_' + surface]) name = 'step_' + surface;
    else { const v = Math.floor(Math.random() * 3); name = 'step_' + (this.buffers['step_' + surface + v] ? surface : 'concrete') + v; }
    if (local) this.play(name, { volume, jitter: 0.08, reverb: 0.3 });
    else this.playAt(name, pos, { volume, jitter: 0.08, ref: 2, reverb: 0.3 });
  }

  updateListener(camera) {
    if (!this.ctx) return;
    const l = this.ctx.listener, e = camera.matrixWorld.elements, p = camera.position;
    this.listenerPos = p;
    const fx = -e[8], fy = -e[9], fz = -e[10], ux = e[4], uy = e[5], uz = e[6];
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(p.x, t); l.positionY.setValueAtTime(p.y, t); l.positionZ.setValueAtTime(p.z, t);
      l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(ux, t); l.upY.setValueAtTime(uy, t); l.upZ.setValueAtTime(uz, t);
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }

  /** Looping bed on the ambience bus (map atmosphere) with fade. */
  startAmbience(kind) {
    if (!this.ctx) return;
    this.stopAmbience();
    // real recorded bed when loaded, synthesised one otherwise
    const rec = this.variants['amb_' + kind]?.[0];
    const src = this.ctx.createBufferSource(); src.buffer = rec || this.ambienceBuffer(kind); src.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(kind === 'menu' ? 0.5 : rec ? 0.6 : 0.35, this.ctx.currentTime, 1.2);
    src.connect(g).connect(kind === 'menu' ? this.musicBus : this.ambBus); src.start();
    this.ambient = { src, g, kind, recorded: !!rec };
  }
  stopAmbience() {
    if (!this.ambient || !this.ctx) return;
    const { src, g } = this.ambient; g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); src.stop(this.ctx.currentTime + 2); this.ambient = null;
  }
}
