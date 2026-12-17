import * as THREE from 'three';

/** GPU point particles with a fixed-size CPU pool (no allocations during play). */
class ParticlePool {
  constructor(scene, max, texture, additive) {
    this.max = max; this.cursor = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vColor; uniform float scale;
        void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vColor;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a); if (gl_FragColor.a < 0.004) discard;
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points);
    this.active = 0;
  }
  emit(p, v, { life = 1, size = 0.2, size1 = size, color = [1, 1, 1], alpha = 1, gravity = 0, drag = 0 } = {}) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.life[i] = life; this.maxLife[i] = life; this.s0[i] = size; this.s1[i] = size1; this.a0[i] = alpha;
    this.col[i * 4] = color[0]; this.col[i * 4 + 1] = color[1]; this.col[i * 4 + 2] = color[2];
    this.grav[i] = gravity; this.drag[i] = drag;
    this.active = Math.min(this.max, this.active + 1);
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.size[i] !== 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; any = true; } continue; }
      any = true;
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 2] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.01 && this.grav[i] > 0) { this.pos[i * 3 + 1] = 0.01; this.vel[i * 3 + 1] *= -0.3; }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.col[i * 4 + 3] = this.a0[i] * (1 - t) * Math.min(1, t * 12 + 0.2);
    }
    if (any) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; this.geo.attributes.size.needsUpdate = true; }
  }
  dispose() { this.points.parent?.remove(this.points); this.geo.dispose(); this.material.dispose(); }
}

const SURFACE_FX = {
  concrete: { color: [0.62, 0.6, 0.56], sparks: 0, dust: 7 },
  metal: { color: [0.5, 0.5, 0.52], sparks: 8, dust: 2 },
  wood: { color: [0.55, 0.42, 0.28], sparks: 0, dust: 6 },
  sand: { color: [0.82, 0.7, 0.52], sparks: 0, dust: 10 },
  glass: { color: [0.75, 0.85, 0.9], sparks: 2, dust: 4 },
  flesh: { color: [0.32, 0.3, 0.3], sparks: 0, dust: 5 },
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

export class Effects {
  constructor(scene, textures, quality) {
    this.scene = scene; this.textures = textures; this.quality = quality;
    const mult = quality.particles;
    this.add = new ParticlePool(scene, Math.round(500 * mult) + 80, textures.get('dust'), true);
    this.smoke = new ParticlePool(scene, Math.round(400 * mult) + 60, textures.get('smoke'), false);
    // tracers
    this.tracers = [];
    const tgeo = new THREE.BoxGeometry(0.018, 0.018, 1); tgeo.translate(0, 0, 0.5);
    const tmat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tgeo, tmat.clone()); m.visible = false; m.frustumCulled = false; scene.add(m); this.tracers.push({ mesh: m, t: 0 }); }
    this.tracerIdx = 0;
    // bullet holes (ring buffer instanced decals)
    this.holeMax = quality.decals >= 1 ? 96 : 40;
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: textures.get('bulletHole'), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.holeMax);
    this.holes.count = 0; this.holeIdx = 0; this.holes.frustumCulled = false; this.holes.renderOrder = 2;
    scene.add(this.holes);
    this.scorches = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: textures.get('scorch'), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), 12);
    this.scorches.count = 0; this.scorchIdx = 0; this.scorches.frustumCulled = false;
    scene.add(this.scorches);
    // muzzle flash sprites for third-person shooters
    this.flashes = [];
    const fmat = new THREE.SpriteMaterial({ map: textures.get('flash'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: 0xffd8a0 });
    for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(fmat.clone()); s.visible = false; s.scale.setScalar(0.5); scene.add(s); this.flashes.push({ s, t: 0 }); }
    this.flashIdx = 0;
    // one dynamic light reused for all muzzle flashes / explosions (constant light count = no shader recompiles)
    this.light = new THREE.PointLight(0xffb060, 0, 9, 2);
    scene.add(this.light); this.lightT = 0; this.lightPower = 0;
  }

  impact(point, normal, surface = 'concrete', { hole = true, strength = 1 } = {}) {
    const fx = SURFACE_FX[surface] || SURFACE_FX.concrete;
    const n = normal;
    for (let i = 0; i < Math.ceil(fx.dust * this.quality.particles * strength); i++) {
      _v.set(n.x + (Math.random() - 0.5) * 0.9, n.y + (Math.random() - 0.5) * 0.9 + 0.3, n.z + (Math.random() - 0.5) * 0.9).multiplyScalar(0.8 + Math.random() * 1.6);
      this.smoke.emit(point, _v, { life: 0.5 + Math.random() * 0.7, size: 0.08, size1: 0.45 + Math.random() * 0.3, color: fx.color, alpha: 0.55, gravity: 0.6, drag: 3 });
    }
    for (let i = 0; i < Math.ceil(fx.sparks * this.quality.particles * strength); i++) {
      _v.set(n.x + (Math.random() - 0.5) * 1.4, n.y + Math.random() * 0.8, n.z + (Math.random() - 0.5) * 1.4).multiplyScalar(3 + Math.random() * 5);
      this.add.emit(point, _v, { life: 0.15 + Math.random() * 0.25, size: 0.05, size1: 0.01, color: [1, 0.75, 0.35], alpha: 1, gravity: 9, drag: 1 });
    }
    // small debris chips
    for (let i = 0; i < 3; i++) {
      _v.set(n.x + (Math.random() - 0.5), n.y + Math.random(), n.z + (Math.random() - 0.5)).multiplyScalar(2 + Math.random() * 2);
      this.smoke.emit(point, _v, { life: 0.6, size: 0.035, size1: 0.03, color: fx.color.map(c => c * 0.5), alpha: 1, gravity: 9.8, drag: 0.5 });
    }
    if (hole && surface !== 'flesh' && surface !== 'sand') this.bulletHole(point, n);
  }

  bulletHole(point, normal) {
    _q.setFromUnitVectors(Z, normal);
    const s = 0.07 + Math.random() * 0.04;
    _m.compose(_v.copy(point).addScaledVector(normal, 0.006), _q, _s.set(s, s, s));
    this.holes.setMatrixAt(this.holeIdx, _m);
    this.holeIdx = (this.holeIdx + 1) % this.holeMax;
    this.holes.count = Math.max(this.holes.count, this.holeIdx === 0 ? this.holeMax : this.holeIdx);
    this.holes.instanceMatrix.needsUpdate = true;
  }

  tracer(from, to, color = 0xffd9a0) {
    const t = this.tracers[this.tracerIdx]; this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    const len = from.distanceTo(to);
    if (len < 1.5) return;
    t.mesh.position.copy(from);
    t.mesh.lookAt(to);
    t.mesh.scale.set(1, 1, Math.min(len, 14));
    t.speed = 260; t.dist = 0; t.len = len; t.dir = (t.dir || new THREE.Vector3()).subVectors(to, from).normalize();
    t.mesh.material.color.set(color); t.mesh.material.opacity = 0.85;
    t.mesh.visible = true; t.t = len / 260 + 0.02;
  }

  muzzle(pos, big = false) {
    const f = this.flashes[this.flashIdx]; this.flashIdx = (this.flashIdx + 1) % this.flashes.length;
    f.s.position.copy(pos); f.s.scale.setScalar(big ? 0.9 : 0.55); f.s.material.rotation = Math.random() * 6; f.s.visible = true; f.t = 0.05;
    this.flashLight(pos, big ? 18 : 9, 0.06);
  }

  flashLight(pos, power, time) {
    if (power < this.lightPower * (this.lightT > 0 ? 1 : 0)) return;
    this.light.position.copy(pos); this.lightPower = power; this.light.intensity = power; this.lightT = time; this.lightTotal = time;
  }

  explosion(pos) {
    const q = this.quality.particles;
    for (let i = 0; i < 40 * q; i++) {
      _v.randomDirection().multiplyScalar(4 + Math.random() * 9); _v.y = Math.abs(_v.y) * 0.8 + 1;
      this.add.emit(pos, _v, { life: 0.3 + Math.random() * 0.4, size: 0.4, size1: 1.4, color: [1, 0.55 + Math.random() * 0.3, 0.2], alpha: 1, gravity: -1, drag: 4 });
    }
    for (let i = 0; i < 30 * q; i++) {
      _v.randomDirection().multiplyScalar(1.5 + Math.random() * 3); _v.y = Math.abs(_v.y) + 0.8;
      this.smoke.emit(_v2.copy(pos).add(new THREE.Vector3(0, 0.3, 0)), _v, { life: 2 + Math.random() * 2, size: 0.8, size1: 3.5, color: [0.28, 0.27, 0.26], alpha: 0.7, gravity: -0.4, drag: 1.2 });
    }
    for (let i = 0; i < 24 * q; i++) {
      _v.randomDirection().multiplyScalar(8 + Math.random() * 8); _v.y = Math.abs(_v.y) * 0.6 + 2;
      this.add.emit(pos, _v, { life: 0.6 + Math.random() * 0.6, size: 0.06, size1: 0.02, color: [1, 0.7, 0.3], alpha: 1, gravity: 9.8, drag: 0.5 });
    }
    this.flashLight(_v.copy(pos).add(new THREE.Vector3(0, 0.8, 0)), 120, 0.25);
    _q.setFromUnitVectors(Z, new THREE.Vector3(0, 1, 0));
    _m.compose(_v.set(pos.x, 0.015, pos.z), _q, _s.set(4, 4, 4));
    this.scorches.setMatrixAt(this.scorchIdx, _m); this.scorchIdx = (this.scorchIdx + 1) % 12;
    this.scorches.count = Math.min(12, this.scorches.count + 1); this.scorches.instanceMatrix.needsUpdate = true;
  }

  update(dt, renderHeight) {
    this.add.material.uniforms.scale.value = this.smoke.material.uniforms.scale.value = renderHeight * 0.5;
    this.add.update(dt); this.smoke.update(dt);
    for (const t of this.tracers) if (t.mesh.visible) {
      t.t -= dt; t.dist += t.speed * dt;
      if (t.t <= 0 || t.dist > t.len) { t.mesh.visible = false; continue; }
      t.mesh.position.addScaledVector(t.dir, t.speed * dt);
      t.mesh.scale.z = Math.min(14, Math.max(0.5, t.len - t.dist));
    }
    for (const f of this.flashes) if (f.s.visible) { f.t -= dt; if (f.t <= 0) f.s.visible = false; }
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity = Math.max(0, this.lightPower * (this.lightT / this.lightTotal)); if (this.lightT <= 0) { this.light.intensity = 0; this.lightPower = 0; } }
  }

  dispose() {
    this.add.dispose(); this.smoke.dispose();
    for (const o of [this.holes, this.scorches, this.light, ...this.tracers.map(t => t.mesh), ...this.flashes.map(f => f.s)]) o.parent?.remove(o);
  }
}

/** Ambient floating dust motes that follow the camera (wrap-around volume). */
export class Atmosphere {
  constructor(scene, textures, quality, map) {
    const n = Math.round((map.indoor ? 900 : 500) * quality.particles);
    this.n = n; this.box = 26;
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * this.box; pos[i * 3 + 1] = Math.random() * 9; pos[i * 3 + 2] = (Math.random() - 0.5) * this.box; seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const sun = new THREE.Color(map.sun.color);
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: textures.get('dust') }, time: { value: 0 }, cam: { value: new THREE.Vector3() }, box: { value: this.box }, color: { value: sun }, scale: { value: 600 }, opacity: { value: map.indoor ? 0.5 : 0.32 } },
      vertexShader: `attribute float seed; uniform float time; uniform vec3 cam; uniform float box; uniform float scale; varying float vA;
        void main(){
          vec3 p = position + vec3(sin(time*0.13 + seed*40.0), sin(time*0.07 + seed*13.0)*0.4, cos(time*0.11 + seed*23.0)) * 1.2;
          p.xz = cam.xz + mod(p.xz - cam.xz + box*0.5, box) - box*0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z; vA = smoothstep(0.4, 2.5, d) * (1.0 - smoothstep(9.0, 13.0, d)) * (0.4 + 0.6 * fract(seed * 7.3));
          gl_PointSize = (0.025 + 0.02 * seed) * scale / max(0.1, d); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float opacity; varying float vA;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color * 1.6, t.a * vA * opacity); if (gl_FragColor.a < 0.003) discard; }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false;
    scene.add(this.points);
  }
  update(dt, camera, renderHeight) {
    const u = this.material.uniforms; u.time.value += dt; u.cam.value.copy(camera.position); u.scale.value = renderHeight * 0.5;
  }
  dispose() { this.points.parent?.remove(this.points); this.points.geometry.dispose(); this.material.dispose(); }
}
