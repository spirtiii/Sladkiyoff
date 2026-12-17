#!/usr/bin/env python3
"""
Builds assets/audio/ from downloaded CC0 source packs (see assets/CREDITS.md for links/authors).

usage: python3 tools/build-audio.py <download-dir>

<download-dir> must contain:
  ffsl/Prepared SFX Library/...   The Free Firearm Sound Library (OpenGameArt, CC0)
  impact-sounds/Audio/*.ogg       Kenney Impact Sounds (CC0)
  interface-sounds/Audio/*.ogg    Kenney Interface Sounds (CC0)
  oga/...                         single OpenGameArt CC0 files (reloads, explosion)
  amb/...                         OpenGameArt CC0 ambience recordings

Every sound is cut, trimmed, normalised and written twice: .ogg (Vorbis) and .mp3 (for old Safari).
"""
import os, sys, glob, subprocess
import numpy as np

SR = 44100
SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'audio')
os.makedirs(OUT, exist_ok=True)
FFSL = os.path.join(SRC, 'ffsl', 'Prepared SFX Library')
KI = os.path.join(SRC, 'impact-sounds', 'Audio')
KU = os.path.join(SRC, 'interface-sounds', 'Audio')
written = {}


def load(path, ch=2, sr=SR, af=None):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', str(ch), '-ar', str(sr)] + (['-af', af] if af else []) + ['-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).copy()


def cut(x, start, dur, fade=0.45, pre=0.004):
    a = max(0, int((start - pre) * SR)); b = min(len(x), a + int(dur * SR))
    y = x[a:b].copy()
    n = len(y); f = int(n * fade)
    if f: y[n - f:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, f)))[:, None] ** 1.5
    y[:32] *= np.linspace(0, 1, 32)[:, None]
    return y


def trim(y, thr=0.003, end_thr=0.003):
    m = np.abs(y).max(1); idx = np.flatnonzero(m > thr * m.max()); tail = np.flatnonzero(m > end_thr * m.max())
    if not len(idx): return y
    a = max(0, idx[0] - int(0.002 * SR)); b = min(len(y), tail[-1] + int(0.02 * SR))
    return y[a:b]


def norm(y, peak_db=-1.0):
    p = np.abs(y).max()
    return y * (10 ** (peak_db / 20) / p) if p > 0 else y


def write(name, y, af=None, q=5, mp3='128k'):
    ch = y.shape[1]
    for ext, args in (('ogg', ['-c:a', 'libvorbis', '-q:a', str(q)]), ('mp3', ['-c:a', 'libmp3lame', '-b:a', mp3 if ch == 2 else '96k'])):
        cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-']
        if af: cmd += ['-af', af]
        subprocess.run(cmd + args + [os.path.join(OUT, f'{name}.{ext}')], input=y.astype(np.float32).tobytes(), check=True)
    written.setdefault(name.rsplit('_', 1)[0] if name[-1].isdigit() else name, []).append(name)


def series(prefix, items):
    for i, y in enumerate(items): write(f'{prefix}_{i}', y)


def onset_cut(path, times, dur, ch=2, **kw):
    x = load(path, ch)
    return [norm(cut(x, t, dur, **kw)) for t in times]


# ---------------------------------------------------------------- firearms (real recordings)
ak = f'{FFSL}/AK-47'; ppq = f'{FFSL}/Walther PPQ'; tikka = f'{FFSL}/Tikka'
series('ak', onset_cut(f'{ak}/C_28P.wav', [0.61, 3.26, 6.02, 9.16], 1.1))            # near, single shots
series('ak_3p', [norm(y) for y in onset_cut(f'{ak}/C_31P.wav', [0.34, 4.40], 1.5, ch=1)])  # mid distance
series('glock', onset_cut(f'{ppq}/X_39P.wav', [1.41, 6.44, 10.66], 0.9))
series('glock_3p', onset_cut(f'{ppq}/X_31P.wav', [1.08, 5.24], 1.3, ch=1))
series('awp', onset_cut(f'{tikka}/W_29P.wav', [0.58, 5.66], 2.2))
series('awp_3p', onset_cut(f'{tikka}/W_24P.wav', [0.75, 5.38], 2.5, ch=1))
far = onset_cut(f'{ak}/C_31P.wav', [0.34], 1.8, ch=1) + onset_cut(f'{tikka}/W_24P.wav', [0.75], 2.2, ch=1) + onset_cut(f'{ppq}/X_31P.wav', [1.08], 1.6, ch=1)
for i, y in enumerate(far): write(f'shotFar_{i}', norm(y, -4), af='lowpass=f=1300,lowpass=f=1300')

# ---------------------------------------------------------------- reload foley
oga = f'{SRC}/oga'
ar = load(f'{oga}/assaultriflereload1_0.wav'); sn = load(f'{oga}/starninjas/gun_reload.2.ogg'); gr = load(f'{oga}/gunreload1.wav')
series('magOut', [norm(trim(thr=0.06, y=cut(ar, 0.24, 0.7, fade=0.3))), norm(trim(thr=0.06, y=cut(sn, 0.19, 0.48, fade=0.3)))])
series('magIn', [norm(trim(thr=0.06, y=cut(ar, 1.01, 0.55, fade=0.3))), norm(trim(thr=0.06, y=load(f'{oga}/clipload1.wav'))), norm(trim(thr=0.06, y=load(f'{oga}/clipload2.wav')))])
series('bolt', [norm(trim(thr=0.06, y=cut(sn, 1.07, 0.3, fade=0.3))), norm(trim(thr=0.06, y=cut(gr, 1.25, 0.33, fade=0.3)))])

# ---------------------------------------------------------------- explosion
ex = load(f'{oga}/Chunky%20Explosion.mp3')
write('explosion_0', norm(trim(cut(ex, 0.0, 3.8, fade=0.55)), -0.5))

# ---------------------------------------------------------------- Kenney impacts / footsteps / UI
def kenney(folder, base, name, ch=2, peak=-1.0, n=5):
    files = sorted(glob.glob(f'{folder}/{base}_*.ogg'))[:n]
    for i, f in enumerate(files): write(f'{name}_{i}', norm(trim(load(f, ch)), peak))

kenney(KI, 'footstep_concrete', 'step_concrete', ch=1)
kenney(KI, 'footstep_wood', 'step_wood', ch=1)
kenney(KI, 'footstep_snow', 'step_sand', ch=1)
# metal floor: concrete step layered with a light metal impact for the catwalk ring
for i, (a, b) in enumerate(zip(sorted(glob.glob(f'{KI}/footstep_concrete_*.ogg')), sorted(glob.glob(f'{KI}/impactMetal_light_*.ogg')))):
    s, m = trim(load(a, 1)), trim(load(b, 1)) * 0.3
    n = max(len(s), len(m)); y = np.zeros((n, 1), np.float32); y[:len(s)] += s; y[:len(m)] += m
    write(f'step_metal_{i}', norm(y))
kenney(KI, 'impactMining', 'imp_concrete', ch=1)
kenney(KI, 'impactMetal_light', 'imp_metal', ch=1)
kenney(KI, 'impactWood_light', 'imp_wood', ch=1)
kenney(KI, 'impactGlass_light', 'imp_glass', ch=1)
kenney(KI, 'impactSoft_medium', 'imp_sand', ch=1)
kenney(KI, 'impactPunch_medium', 'imp_flesh', ch=1)
kenney(KI, 'impactTin_medium', 'shell', ch=1, n=4)
kenney(KI, 'impactMetal_medium', 'bounce', ch=1, n=4)
kenney(KU, 'switch', 'empty', ch=1, n=3)
kenney(KU, 'tick', 'hover', ch=1, n=3)
kenney(KU, 'click', 'uiClick', ch=1, n=4)
kenney(KU, 'confirmation', 'confirm', ch=1, n=2)
kenney(KU, 'back', 'back', ch=1, n=2)

# ---------------------------------------------------------------- ambience beds (seamless loops)
def loop(y, seconds, xf=2.0, rms_db=-24):
    L, F = int(seconds * SR), int(xf * SR)
    y = y[:L + F].copy()
    t = np.linspace(0, np.pi / 2, F)[:, None]
    head = y[:F] * np.sin(t) + y[L:L + F] * np.cos(t)
    out = np.concatenate([head, y[F:L]])
    r = np.sqrt((out ** 2).mean())
    return out * (10 ** (rms_db / 20) / r)

amb = f'{SRC}/amb'
write('amb_city', loop(load(f'{amb}/gatve%20Varniu_2.ogg', 1), 40), q=2)
write('amb_desert', loop(load(f'{amb}/wind%20background%20noise%202.wav', 1)[int(4 * SR):], 34, rms_db=-26), q=2)
outdoor = load(f'{amb}/amb_outdoor1_loop.ogg', 1)
hum = load(f'{amb}/loops/machine_08.ogg', 1)
tile = lambda y, sec: np.tile(y, (int(sec * SR) // len(y) + 1, 1))
write('amb_industrial', loop(outdoor, 24, rms_db=-25) + loop(tile(hum, 28), 24, rms_db=-37), q=2)
# warehouse: muffled outside through the walls + low building hum
out_muffled = load(f'{amb}/amb_outdoor1_loop.ogg', 1, af='lowpass=f=600,lowpass=f=600')
hum_low = load(f'{amb}/loops/machine_08.ogg', 1, af='lowpass=f=900')
write('amb_warehouse', loop(out_muffled, 24, rms_db=-30) + loop(tile(hum_low, 28), 24, rms_db=-31), q=2)

# ---------------------------------------------------------------- manifest
with open(os.path.join(OUT, '..', '..', 'js', 'audio', 'samples.js'), 'w') as f:
    f.write('// Generated by tools/build-audio.py — recorded CC0 samples per game sound (variants are picked at random).\n')
    f.write('export const SAMPLES = {\n')
    for k in sorted(written):
        f.write(f"  {k}: {sorted(written[k])!r},\n".replace('"', "'"))
    f.write('};\n')
total = sum(os.path.getsize(os.path.join(OUT, x)) for x in os.listdir(OUT))
print('sounds:', len(written), 'files:', len(os.listdir(OUT)), 'size: %.1f MB' % (total / 1e6))
