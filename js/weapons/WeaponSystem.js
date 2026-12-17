import * as THREE from 'three';
import { buildViewmodel, viewMaterials } from './Viewmodels.js';
import { rayHitCombatant } from '../core/Combat.js';

export const SPECS = {
  knife: { name: 'НОЖ', mag: 0, reserve: 0, delay: 0.5, damage: 55, range: 1.9, auto: true, speed: 1.08 },
  glock: { name: 'GLOCK-18', mag: 20, reserve: 120, delay: 0.15, damage: 28, auto: true, spread: 0.009, moveSpread: 0.03, recoil: 0.011, speed: 1.0, falloff: 0.86, head: 4 },
  ak: { name: 'AK-47', mag: 30, reserve: 90, delay: 0.1, damage: 36, auto: true, spread: 0.006, moveSpread: 0.07, recoil: 0.014, speed: 0.92, falloff: 0.98, head: 4 },
  awp: { name: 'AWP', mag: 5, reserve: 20, delay: 1.45, damage: 115, auto: false, spread: 0.002, unscoped: 0.09, moveSpread: 0.12, recoil: 0.06, speed: 0.82, falloff: 0.99, head: 4 },
  grenade: { name: 'ГРАНАТА', mag: 2, reserve: 0, delay: 1.0, damage: 0, speed: 1.0 },
};
export const SLOT_ORDER = ['ak', 'glock', 'knife', 'awp', 'grenade'];

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/**
 * Player weapons: view-model presentation (sway, bob, recoil springs, reload / draw / inspect),
 * hitscan shooting against world + combatants, spread & recoil patterns, grenades.
 */
export class WeaponSystem {
  constructor(game) {
    this.game = game; this.camera = game.camera; this.audio = game.audio;
    this.root = new THREE.Group(); game.viewScene.add(this.root);
    this.models = {}; this.type = 'ak'; this.last = 'glock';
    this.state = 'idle'; this.timer = 0; this.cooldown = 0;
    this.ammo = {}; this.resetAmmo();
    this.sway = new THREE.Vector2(); this.kick = 0; this.kickRot = 0; this.kickVel = 0;
    this.bobPhase = 0; this.aim = 0; this.aiming = false; this.shotIndex = 0; this.sinceShot = 1;
    this.flash = null; this.shells = []; this.drawT = 0; this.inspectT = 0; this.reloadT = 0; this.throwT = 0;
    this.stats = { shots: 0, hits: 0 };
    this.trigger = false; this.triggerUsed = false;
  }

  buildModels(skin, outfit) {
    Object.values(this.models).forEach(m => this.root.remove(m));
    const M = viewMaterials(this.game.materials.textures, skin, outfit);
    this.models = {};
    for (const t of SLOT_ORDER) { const m = buildViewmodel(t, M); m.visible = false; this.root.add(m); this.models[t] = m; }
    // muzzle flash sprite (view space)
    const fm = new THREE.SpriteMaterial({ map: this.game.materials.textures.get('flash'), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, color: 0xffe0b0 });
    this.flash = new THREE.Sprite(fm); this.flash.visible = false; this.flash.renderOrder = 10;
    this.root.add(this.flash);
    // brass shell pool
    const sg = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 6); sg.rotateZ(Math.PI / 2);
    this.shells.forEach(s => this.root.remove(s.mesh));
    this.shells = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(sg, M.brass); m.visible = false; this.root.add(m); return { mesh: m, vel: new THREE.Vector3(), t: 0, spin: 0 }; });
    this.set(this.type, true);
  }

  resetAmmo() { for (const [k, v] of Object.entries(SPECS)) this.ammo[k] = { mag: v.mag, reserve: v.reserve }; }
  get spec() { return SPECS[this.type]; }
  get mag() { return this.ammo[this.type]; }
  get model() { return this.models[this.type]; }

  set(type, instant = false) {
    if (!SPECS[type] || (type === this.type && !instant)) return false;
    if (type === 'grenade' && this.ammo.grenade.mag <= 0) { this.game.ui.toast('Гранат нет'); return false; }
    if (type !== this.type) this.last = this.type;
    this.type = type;
    for (const [k, m] of Object.entries(this.models)) m.visible = k === type;
    this.state = 'draw'; this.drawT = instant ? 0 : 0.45; this.reloadT = 0; this.inspectT = 0; this.aiming = false;
    this.cooldown = instant ? 0 : 0.35; // per-weapon: a bolt-action cooldown must not carry over
    this.shotIndex = 0;
    if (!instant) this.audio.play('click', { volume: 0.4, rate: 0.8 });
    this.game.ui.slots(type);
    this.game.onWeaponChanged?.(type);
    return true;
  }
  next(dir = 1) { const i = SLOT_ORDER.indexOf(this.type); for (let k = 1; k <= SLOT_ORDER.length; k++) { const t = SLOT_ORDER[(i + dir * k + SLOT_ORDER.length * 2) % SLOT_ORDER.length]; if (t !== 'grenade' || this.ammo.grenade.mag > 0) { this.set(t); return; } } }

  setTrigger(on) { this.trigger = on; if (!on) { this.triggerUsed = false; } }
  setAim(on) {
    if (this.type === 'knife' || this.type === 'grenade') return;
    if (this.state === 'reload') return;
    this.aiming = on;
    if (on) this.audio.play('click', { volume: 0.2, rate: 1.4 });
  }
  toggleAim() { this.setAim(!this.aiming); }

  reload() {
    const s = this.mag, sp = this.spec;
    if (!sp.reserve || !s.reserve || s.mag >= sp.mag || this.state === 'reload' || this.state === 'draw') return;
    this.state = 'reload'; this.reloadT = 0; this.aiming = false; this.inspectT = 0;
    const T = this.model.userData.reloadTime;
    this.reloadEvents = [[0.18, 'magOut'], [0.62, 'magIn'], [0.85, this.type === 'glock' ? 'click' : 'bolt']].map(([f, n]) => ({ t: f * T, n, done: false }));
  }
  inspect() { if (this.state === 'idle') { this.inspectT = 2.4; this.audio.play('click', { volume: 0.3, rate: 0.6 }); } }

  /** Called each frame. */
  update(dt, player, lookDelta) {
    // keep the view root locked to the camera
    this.root.position.copy(this.camera.position); this.root.quaternion.copy(this.camera.quaternion); this.root.updateMatrixWorld(true);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.sinceShot += dt;
    if (this.sinceShot > 0.35) this.shotIndex = Math.max(0, this.shotIndex - dt * 12);
    const m = this.model; if (!m) return;
    const ud = m.userData;

    // state machine
    if (this.state === 'draw') { this.drawT -= dt; if (this.drawT <= 0) this.state = 'idle'; }
    if (this.state === 'reload') {
      this.reloadT += dt;
      for (const ev of this.reloadEvents) if (!ev.done && this.reloadT >= ev.t) { ev.done = true; this.audio.play(ev.n, { volume: 0.6 }); }
      if (this.reloadT >= ud.reloadTime) {
        const s = this.mag, take = Math.min(this.spec.mag - s.mag, s.reserve); s.mag += take; s.reserve -= take;
        this.state = 'idle';
      }
    }
    if (this.inspectT > 0) this.inspectT -= dt;
    if (this.throwT > 0) { this.throwT -= dt; if (this.throwT <= 0 && this.state === 'throw') this.finishThrow(); }
    if (this.mag.mag === 0 && this.spec.reserve && this.state === 'idle' && this.mag.reserve > 0 && this.type !== 'knife') this.reload();

    // firing
    if (this.trigger && player.alive) this.tryFire(player);

    // ---------- presentation
    const speed = Math.hypot(player.vel.x, player.vel.z);
    this.bobPhase += dt * speed * 2.1;
    const moveAmt = Math.min(1, speed / 5) * (player.grounded ? 1 : 0.3);
    this.aim = damp(this.aim, this.aiming ? 1 : 0, 14, dt);
    const aimK = 1 - this.aim * 0.85;
    this.sway.x = damp(this.sway.x, THREE.MathUtils.clamp(-lookDelta.x * 1.6, -0.05, 0.05), 9, dt);
    this.sway.y = damp(this.sway.y, THREE.MathUtils.clamp(lookDelta.y * 1.6, -0.05, 0.05), 9, dt);
    // kick spring
    this.kickVel += (-this.kick * 220 - this.kickVel * 22) * dt; this.kick += this.kickVel * dt;
    this.kickRot = damp(this.kickRot, 0, 14, dt);

    const base = _v.copy(ud.base).lerp(ud.ads, this.aim);
    let x = base.x + this.sway.x * aimK + Math.sin(this.bobPhase) * 0.011 * moveAmt * aimK;
    let y = base.y + this.sway.y * aimK - Math.abs(Math.cos(this.bobPhase)) * 0.012 * moveAmt * aimK + Math.sin(this.game.time * 1.6) * 0.0025 * aimK - player.crouch * 0.01;
    let z = base.z + this.kick;
    let rx = this.kickRot + this.sway.y * 1.5 * aimK, ry = this.sway.x * 1.5 * aimK, rz = Math.sin(this.bobPhase) * 0.02 * moveAmt * aimK;
    if (player.sprinting && !this.aiming) { y -= 0.02; rz += 0.12; ry += 0.15; }
    if (!player.grounded) { y += 0.015; rx -= 0.05; }
    if (this.state === 'draw') { const t = Math.max(0, this.drawT / 0.45); y -= t * t * 0.28; rx -= t * 0.9; }
    if (this.state === 'reload') {
      const t = this.reloadT / ud.reloadTime, w = Math.sin(Math.min(1, t) * Math.PI);
      y -= w * 0.05; rz += w * 0.45; rx += w * 0.18;
      const mag = m.getObjectByName('mag');
      if (mag) { const out = t > 0.2 && t < 0.62 ? Math.sin((t - 0.2) / 0.42 * Math.PI) : 0; mag.position.y = (mag.userData.y0 ??= mag.position.y) - out * 0.22; mag.visible = !(t > 0.32 && t < 0.5); }
    } else { const mag = m.getObjectByName('mag'); if (mag && mag.userData.y0 !== undefined) { mag.position.y = mag.userData.y0; mag.visible = true; } }
    if (this.inspectT > 0) { const t = 1 - this.inspectT / 2.4, w = Math.sin(t * Math.PI); ry += w * 0.9; rz -= w * 0.5; x -= w * 0.07; y += w * 0.03; }
    if (this.type === 'knife' && this.swingT > 0) { this.swingT -= dt; const t = 1 - this.swingT / 0.35, w = Math.sin(t * Math.PI); ry -= w * 1.2; rx -= w * 0.6; x -= w * 0.12; z -= w * 0.1; }
    if (this.type === 'grenade' && this.state === 'throw') { const t = 1 - this.throwT / 0.5; y += Math.sin(t * Math.PI) * 0.08; z += t < 0.5 ? t * 0.2 : -0.3 * (t - 0.5); rx -= t * 1.2; }
    // AWP scope hides the model
    const scoped = this.type === 'awp' && this.aim > 0.85;
    m.visible = !scoped;
    m.position.set(x, y, z);
    if (this.type === 'knife') m.rotation.set(0.2 + rx, 0.25 + ry, -0.2 + rz); else m.rotation.set(rx, ry, rz);

    // flash & shells
    if (this.flash.visible) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
    for (const s of this.shells) if (s.mesh.visible) {
      s.t -= dt; s.vel.y -= 4 * dt; s.mesh.position.addScaledVector(s.vel, dt); s.mesh.rotation.x += s.spin * dt; s.mesh.rotation.y += s.spin * 0.5 * dt;
      if (s.t <= 0) { s.mesh.visible = false; if (Math.random() < 0.7) this.audio.play('shell', { volume: 0.12, jitter: 0.2 }); }
    }
  }

  get zoom() { const ud = this.model?.userData; return ud ? 1 + (ud.adsZoom - 1) * this.aim : 1; }
  get scoped() { return this.type === 'awp' && this.aim > 0.85; }

  /** Current crosshair spread (radians) for UI and shot cone. */
  currentSpread(player) {
    const sp = this.spec; if (!sp.spread) return 0;
    const speed = Math.hypot(player.vel.x, player.vel.z);
    let s = sp.spread + (this.type === 'awp' && !this.scoped ? sp.unscoped : 0);
    s += sp.moveSpread * Math.min(1, speed / 5) * (this.aiming ? 0.6 : 1);
    if (!player.grounded) s += 0.1;
    s *= 1 - player.crouch * 0.35;
    s += Math.min(this.shotIndex, 12) * (this.type === 'ak' ? 0.0028 : 0.002);
    if (this.aiming && this.type !== 'awp') s *= 0.7;
    return s;
  }

  tryFire(player) {
    if (this.cooldown > 0 || this.state === 'draw' || this.state === 'reload' || this.state === 'throw') return;
    const sp = this.spec;
    if (!sp.auto && this.triggerUsed) return;
    if (this.type === 'grenade') { this.startThrow(); this.triggerUsed = true; return; }
    if (this.type !== 'knife' && this.mag.mag <= 0) {
      if (!this.triggerUsed) this.audio.play('empty', { volume: 0.6 });
      this.triggerUsed = true; this.cooldown = 0.25;
      if (this.mag.reserve > 0) this.reload();
      return;
    }
    this.triggerUsed = true; this.cooldown = sp.delay; this.inspectT = 0; this.sinceShot = 0;
    if (this.type === 'knife') { this.knife(player); return; }
    this.mag.mag--; this.stats.shots++;
    this.fire(player);
    this.shotIndex++;
    if (this.type === 'awp') {
      this.wasScoped = this.aiming; this.aiming = false; // re-scope after bolt
      setTimeout(() => { this.audio.play('bolt', { volume: 0.6 }); }, 420);
      setTimeout(() => { if (this.wasScoped && this.type === 'awp' && this.game.input?.touchMode === false && this.game.aimHeld) this.aiming = true; }, 1100);
    }
  }

  fire(player) {
    const sp = this.spec, cam = this.camera, g = this.game;
    // recoil pattern -> camera punch
    const i = this.shotIndex;
    const up = sp.recoil * (this.type === 'ak' ? (1 + Math.min(i, 9) * 0.22) : 1) * (player.crouch ? 0.8 : 1);
    const side = this.type === 'ak' ? Math.sin(i * 0.55) * 0.006 * Math.min(1, i / 5) : (Math.random() - 0.5) * 0.004;
    player.punch(up, side);
    this.kick = Math.min(0.09, this.kick + this.model.userData.kick); this.kickRot += this.type === 'awp' ? 0.14 : 0.045;
    // sound + flash + shell
    this.audio.play(this.type, { volume: this.type === 'awp' ? 1 : 0.85, jitter: 0.03, reverb: 0.55 });
    g.onPlayerShot?.(this.type);
    const muzzle = this.model.getObjectByName('muzzle');
    if (!this.scoped) {
      muzzle.getWorldPosition(this.flash.position); this.root.worldToLocal(this.flash.position);
      this.flash.material.rotation = Math.random() * 6; this.flash.scale.setScalar(this.type === 'awp' ? 0.22 : this.type === 'glock' ? 0.1 : 0.15);
      this.flash.visible = true; this.flashT = 0.045;
    }
    g.effects.flashLight(_v.copy(cam.position).add(_d.set(0, 0, -1).applyQuaternion(cam.quaternion)), this.type === 'awp' ? 14 : 8, 0.05);
    const shell = this.shells.find(s => !s.mesh.visible);
    if (shell) {
      const ej = this.model.getObjectByName('eject'); ej.getWorldPosition(shell.mesh.position); this.root.worldToLocal(shell.mesh.position);
      shell.vel.set(0.9 + Math.random() * 0.4, 0.9 + Math.random() * 0.4, 0.2); shell.t = 0.5; shell.spin = 20; shell.mesh.visible = true;
    }
    // shot direction with spread
    const spread = this.currentSpread(player);
    _o.copy(cam.position);
    _d.set((Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread, -1).normalize().applyQuaternion(cam.quaternion);
    this.hitscan(_o, _d, sp, player, muzzle);
  }

  hitscan(origin, dir, sp, player, muzzle) {
    const g = this.game;
    const world = g.physics.raycast(origin, dir, 200, this._wh || (this._wh = {}));
    const maxD = world ? world.distance : 200;
    let best = null, victim = null;
    for (const c of g.combatants) {
      if (c === player || !c.alive || !g.isEnemy(player, c)) continue;
      const h = rayHitCombatant(origin, dir, maxD, c);
      if (h && (!best || h.distance < best.distance)) { best = h; victim = c; }
    }
    const end = _v.copy(dir).multiplyScalar(best ? best.distance : maxD).add(origin);
    if (muzzle && !this.scoped && Math.random() < 0.6) {
      const mp = muzzle.getWorldPosition(new THREE.Vector3());
      // convert view-space muzzle (rendered with same camera) to world: it already is world (root follows camera)
      g.effects.tracer(mp, end);
    }
    if (best) {
      const d = best.distance;
      let dmg = sp.damage * Math.pow(sp.falloff || 1, d / 10);
      if (best.head) dmg *= sp.head || 2; else if (best.legs) dmg *= 0.75;
      this.stats.hits++;
      g.damage(victim, dmg, { attacker: player, weapon: this.type, head: best.head, dir, point: end.clone() });
      g.effects.impact(end, _e2.copy(dir).negate(), 'flesh', { hole: false });
      g.audio.playAt('imp_flesh', end, { volume: 0.7 });
    } else if (world) {
      g.effects.impact(world.point, world.normal, world.box.surface);
      g.audio.playAt('imp_' + (world.box.surface || 'concrete'), world.point, { volume: 0.55, ref: 1.5 });
      if (world.box.body) world.box.body.impulse(dir, this.type === 'awp' ? 50 : 14);
    }
    g.notifyShot(player, origin, end);
  }

  knife(player) {
    const g = this.game, cam = this.camera;
    this.swingT = 0.35; this.audio.play('swing', { volume: 0.6 });
    _o.copy(cam.position); _d.set(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, victim = null;
    for (const c of g.combatants) {
      if (c === player || !c.alive || !g.isEnemy(player, c)) continue;
      // generous cone for melee
      for (const off of [0, 0.12, -0.12]) {
        const dir = _v.copy(_d).applyAxisAngle(new THREE.Vector3(0, 1, 0), off);
        const h = rayHitCombatant(_o, dir, SPECS.knife.range, c);
        if (h && (!best || h.distance < best.distance)) { best = h; victim = c; }
      }
    }
    const world = g.physics.raycast(_o, _d, SPECS.knife.range, {});
    if (best && (!world || best.distance < world.distance)) {
      // backstab: attacker behind the victim
      const back = victim.yaw !== undefined && Math.cos(victim.yaw - player.yaw) > 0.5;
      setTimeout(() => g.damage(victim, back ? 180 : SPECS.knife.damage, { attacker: player, weapon: 'knife', head: false, dir: _d.clone() }), 90);
      this.stats.hits++; this.stats.shots++;
      this.audio.play('imp_flesh', { volume: 0.8 });
    } else if (world) {
      setTimeout(() => { g.effects.impact(world.point, world.normal, world.box.surface, { strength: 0.5 }); this.audio.play('imp_' + world.box.surface, { volume: 0.5 }); }, 90);
    }
  }

  startThrow() {
    if (this.ammo.grenade.mag <= 0) return;
    this.state = 'throw'; this.throwT = 0.5; this.audio.play('pin', { volume: 0.7 });
  }
  finishThrow() {
    const cam = this.camera;
    this.ammo.grenade.mag--;
    _d.set(0, 0.18, -1).normalize().applyQuaternion(cam.quaternion);
    const vel = _d.clone().multiplyScalar(17).add(this.game.player.vel.clone().multiplyScalar(0.6));
    this.game.throwGrenade(cam.position.clone().addScaledVector(_d, 0.4), vel, this.game.player);
    this.audio.play('swing', { volume: 0.4, rate: 0.7 });
    this.state = 'idle';
    if (this.ammo.grenade.mag <= 0) this.set(this.last === 'grenade' ? 'ak' : this.last); else this.set('grenade', true);
  }
}
const _e2 = new THREE.Vector3();
