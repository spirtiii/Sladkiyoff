import * as THREE from 'three';
import { LIMB } from './CharacterRig.js';

/*
 * Procedural animation system with smooth state blending.
 * Every channel is driven towards a target pose with exponential damping, so switching between
 * idle / walk / run / crouch / jump / land / turn / victory / defeat / death never pops.
 * Arms use analytic two-bone IK so hands always stay on the weapon.
 */
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const DOWN = new THREE.Vector3(0, -1, 0);
const _S = new THREE.Vector3(), _T = new THREE.Vector3(), _E = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qh = new THREE.Quaternion();
const GRIP_R = new THREE.Vector3(0, -0.07, -0.04), GRIP_L = new THREE.Vector3(0, -0.035, 0.22), MAG = new THREE.Vector3(0, -0.2, 0.1);
const HAND_OFFSET = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class Animator {
  constructor(rig) {
    this.rig = rig; this.b = rig.bones;
    this.phase = Math.random() * 6; this.time = Math.random() * 10;
    this.ch = {};            // current channel values
    this.land = 0; this.recoil = 0; this.flinch = 0; this.flinchSide = 1;
    this.deathTime = 0; this.deathDir = 1; this.reload = 0;
    this.accum = 0;
  }
  c(name, target, k, dt) { const v = damp(this.ch[name] ?? target, target, k, dt); this.ch[name] = v; return v; }

  /** Trigger one-shot additive motions. */
  onLand(speed) { this.land = Math.min(1, speed / 9); }
  onFire() { this.recoil = 1; }
  onHit(side = 1) { this.flinch = 1; this.flinchSide = side; }
  onDeath(dir = 1) { this.deathTime = 0.0001; this.deathDir = dir; }
  reset() { this.deathTime = 0; this.ch = {}; this.land = 0; }

  /**
   * s: { speed, forward, side, crouch(0..1), grounded, turn, aimPitch, reloading(0..1|0), pose: 'play'|'victory'|'defeat' }
   */
  update(dt, s) {
    const b = this.b; this.time += dt;
    const dead = this.deathTime > 0;
    if (dead) this.deathTime += dt;
    const k = dead ? 7 : 12;

    // ---------- locomotion ----------
    const speed = dead ? 0 : s.speed;
    const run = THREE.MathUtils.smoothstep(speed, 2.6, 4.8);
    const moving = THREE.MathUtils.smoothstep(speed, 0.15, 1.0);
    const stride = THREE.MathUtils.lerp(1.35, 2.1, run);
    const turnStep = (!moving && Math.abs(s.turn) > 1.2 && s.grounded) ? 1 : 0;
    this.phase += dt * (speed / stride * Math.PI * 2 + turnStep * 7);
    const p = this.phase;
    const amp = (THREE.MathUtils.lerp(0.42, 0.78, run) * moving + turnStep * 0.12) * (1 - s.crouch * 0.45);
    const knee = THREE.MathUtils.lerp(0.55, 1.25, run) * moving + turnStep * 0.3;
    const fwd = moving ? (s.forward >= -0.2 ? 1 : -1) : 1;
    const sideAmt = moving ? THREE.MathUtils.clamp(s.side, -1, 1) : 0;
    const air = s.grounded ? 0 : 1;
    this.land = Math.max(0, this.land - dt * 3.2);
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.flinch = Math.max(0, this.flinch - dt * 4);
    const landBend = Math.sin(Math.min(1, this.land) * Math.PI) * this.land;

    let pose = s.pose || 'play';
    if (dead) pose = 'dead';

    for (const [side, sign, ph] of [['L', 1, p], ['R', -1, p + Math.PI]]) {
      let tx = -Math.sin(ph) * amp * fwd * (1 - Math.abs(sideAmt) * 0.6);
      let tz = Math.sin(ph) * amp * 0.5 * sideAmt;
      let kx = Math.max(0, Math.sin(ph + (fwd > 0 ? -1.3 : 1.3))) * knee + 0.06;
      // crouch
      tx += -1.05 * s.crouch; kx += 1.85 * s.crouch;
      // airborne tuck + landing absorb
      tx += air * (sign > 0 ? -0.65 : -0.25); kx += air * (sign > 0 ? 1.1 : 0.55);
      tx += -landBend * 0.55; kx += landBend * 1.0;
      if (pose === 'defeat') { tx = sign > 0 ? -1.45 : 0.15; kx = sign > 0 ? 1.45 : 2.2; tz = 0; }
      if (pose === 'victory') { tx = sign > 0 ? -0.08 : 0.08; kx = 0.08; tz = sign * 0.06; }
      if (pose === 'dead') { tx = -0.25 - (sign > 0 ? 0.35 : 0); kx = sign > 0 ? 0.9 : 0.25; tz = sign * 0.25; }
      b['thigh' + side].rotation.set(this.c('th' + side, tx, k, dt), 0, this.c('tz' + side, tz + sign * 0.03, k, dt));
      b['knee' + side].rotation.x = this.c('kn' + side, kx, k, dt);
      b['foot' + side].rotation.x = this.c('ft' + side, -(tx + kx) * 0.55 * (pose === 'dead' ? 0 : 1) + (pose === 'defeat' && sign < 0 ? 0.9 : 0), k, dt);
    }

    // hips height / bob / twist
    const bob = moving ? (Math.cos(p * 2) * 0.5 + 0.5) * THREE.MathUtils.lerp(0.025, 0.06, run) : 0;
    const breathe = Math.sin(this.time * 1.7) * 0.006;
    let hipY = -bob - s.crouch * 0.38 - landBend * 0.18 + air * 0.05 + breathe;
    if (pose === 'defeat') hipY = -0.45;
    if (pose === 'dead') hipY = -0.78;
    b.hips.position.y = this.rig.rest.hips.y + this.c('hipY', hipY, pose === 'dead' ? 4 : 14, dt);
    b.hips.rotation.y = this.c('hipYaw', moving ? Math.sin(p) * 0.09 * fwd + sideAmt * 0.35 * fwd : 0, k, dt);
    b.hips.rotation.z = this.c('hipRoll', moving ? Math.sin(p) * 0.04 : 0, k, dt);

    // ---------- upper body ----------
    const pitch = THREE.MathUtils.clamp(s.aimPitch || 0, -1.1, 1.1);
    let lean = run * 0.18 + s.crouch * 0.22 + landBend * 0.25 + air * 0.08 + this.flinch * 0.25;
    let chestPitch = -pitch * 0.45, headPitch = -pitch * 0.4;
    if (pose === 'victory') { lean = -0.12; chestPitch = 0; headPitch = -0.25; }
    if (pose === 'defeat') { lean = 0.45; chestPitch = 0.2; headPitch = 0.65; }
    if (pose === 'dead') { lean = -0.2; chestPitch = 0; headPitch = -0.3; }
    b.spine.rotation.x = this.c('spX', lean * 0.5 - pitch * 0.3, k, dt);
    b.spine.rotation.y = this.c('spY', -b.hips.rotation.y * 0.8, k, dt);
    b.chest.rotation.x = this.c('chX', lean * 0.5 + chestPitch, k, dt);
    b.chest.rotation.z = this.c('chZ', this.flinch * 0.2 * this.flinchSide + Math.sin(this.time * 1.7) * 0.01, k, dt);
    b.chest.rotation.y = this.c('chY', moving ? -Math.sin(p) * 0.06 : 0, k, dt);
    b.neck.rotation.x = this.c('nkX', headPitch * 0.5, k, dt);
    b.head.rotation.x = this.c('hdX', headPitch * 0.5 - lean * 0.4, k, dt);
    b.head.rotation.y = this.c('hdY', turnStep ? Math.sign(s.turn) * 0.25 : 0, 6, dt);

    // ---------- weapon bone ----------
    const gun = b.gun, rest = this.rig.rest.gun;
    this.reload = s.reloading || 0;
    const rl = Math.sin(Math.min(1, this.reload) * Math.PI);
    let gx = this.recoil * -0.12 + rl * 0.5 + run * 0.25, gy = 0, gz = rl * 0.6 + run * 0.35;
    let px = rest.x, py = rest.y - this.recoil * 0.01 - rl * 0.05 - run * 0.06, pz = rest.z - this.recoil * 0.05 - run * 0.04;
    if (moving) { py += Math.sin(p * 2) * 0.012 * (1 + run); px += Math.cos(p) * 0.01; }
    if (pose === 'victory') { gx = -1.35; gz = 0; px = -0.12; py = 0.32; pz = 0.18; }
    if (pose === 'defeat') { gx = 1.1; gz = 0.4; py = -0.12; pz = 0.15; }
    if (pose === 'dead') { gx = 0.9; gz = 1.4; px = -0.35; py = -0.2; pz = 0.1; }
    gun.position.set(this.c('gpx', px, 16, dt), this.c('gpy', py, 16, dt), this.c('gpz', pz, 20, dt));
    gun.rotation.set(this.c('grx', gx, 16, dt), this.c('gry', gy, 16, dt), this.c('grz', gz, 12, dt));

    // ---------- arms: IK onto the weapon ----------
    gun.updateMatrix();
    const leftTarget = _p.copy(this.reload > 0.15 && this.reload < 0.75 ? MAG : GRIP_L);
    if (pose === 'dead') {
      this.ik('L', _T.set(0.45, -0.05, -0.1), 1);
      this.ik('R', _T.set(-0.45, 0.0, 0.05), -1);
    } else {
      this.ik('R', _T.copy(GRIP_R).applyMatrix4(gun.matrix), -1);
      this.ik('L', _T.copy(leftTarget).applyMatrix4(gun.matrix), 1);
    }

    // ---------- death fall (root) ----------
    const root = b.root;
    if (dead) {
      const t = Math.min(1, this.deathTime / 0.75);
      const e = t < 1 ? t * t * (3 - 2 * t) : 1;
      root.rotation.x = -Math.PI / 2 * 0.98 * e * this.deathDir;
      root.position.y = Math.sin(e * Math.PI) * 0.12 + e * 0.12;
      root.position.z = -0.5 * e * this.deathDir;
    } else if (root.rotation.x !== 0) { root.rotation.x = 0; root.position.set(0, 0, 0); }
  }

  ik(side, target, sign) {
    const b = this.b, sh = b['shoulder' + side], el = b['elbow' + side], hand = b['hand' + side];
    _S.copy(sh.position);
    _d.subVectors(target, _S);
    const a = LIMB.upper, c = LIMB.lower;
    let dist = _d.length();
    dist = Math.min(dist, a + c - 0.002);
    _d.normalize();
    const cosA = THREE.MathUtils.clamp((a * a + dist * dist - c * c) / (2 * a * dist), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    // pole: elbows down and slightly outward
    _p.set(sign * 0.35, -0.6, -0.15);
    _p.addScaledVector(_d, -_p.dot(_d)).normalize();
    _E.copy(_S).addScaledVector(_d, cosA * a).addScaledVector(_p, sinA * a);
    _q1.setFromUnitVectors(DOWN, _T.subVectors(_E, _S).normalize());
    sh.quaternion.slerp(_q1, 0.85);
    _T.copy(_S).addScaledVector(_d, dist).sub(_E).normalize();       // elbow->hand in chest space
    _qi.copy(sh.quaternion).invert();
    _T.applyQuaternion(_qi);
    _q2.setFromUnitVectors(DOWN, _T);
    el.quaternion.slerp(_q2, 0.85);
    // hand follows weapon orientation
    _qh.copy(sh.quaternion).multiply(el.quaternion).invert().multiply(this.b.gun.quaternion).multiply(HAND_OFFSET);
    hand.quaternion.slerp(_qh, 0.85);
  }
}
