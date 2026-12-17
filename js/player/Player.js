import * as THREE from 'three';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const RUN = 5.2, WALK = 2.5, CROUCH = 2.1;
const RADIUS = 0.34;

/**
 * First-person controller and camera.
 *  - acceleration / friction movement, air control, coyote time + jump buffering;
 *  - smooth crouch with head-clearance check, step-up smoothing (no camera pops on stairs);
 *  - camera bob, strafe roll, landing dip, recoil punch with recovery, smooth FOV zoom.
 */
export class Player {
  constructor(game) {
    this.game = game; this.camera = game.camera; this.physics = game.physics;
    this.id = 'player'; this.name = 'ВЫ'; this.isPlayer = true; this.team = 'A';
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.targetYaw = 0; this.targetPitch = 0;
    this.punchPitch = 0; this.punchYaw = 0; this.punchVel = new THREE.Vector2();
    this.crouch = 0; this.crouchWanted = false; this.grounded = true; this.coyote = 0; this.jumpBuffer = 0;
    this.hp = 100; this.armor = 100; this.alive = true; this.kills = 0; this.deaths = 0; this.assists = 0; this.headshots = 0;
    this.eyeY = 1.62; this.bob = 0; this.bobAmt = 0; this.roll = 0; this.land = 0; this.landVel = 0; this.shake = 0;
    this.stepDist = 0; this.surface = 'concrete'; this.sprinting = false; this.fov = 72; this.spawnProtect = 0;
    this.deathCam = null; this.lastDamageFrom = null;
  }

  standHeight() { return 1.72 - this.crouch * 0.52; }

  spawn(sp) {
    this.pos.set(sp.x, 0.05, sp.z); this.vel.set(0, 0, 0);
    this.yaw = this.targetYaw = sp.yaw; this.pitch = this.targetPitch = 0;
    this.hp = 100; this.armor = 100; this.alive = true; this.crouch = 0; this.crouchWanted = false;
    this.punchPitch = this.punchYaw = 0; this.deathCam = null; this.spawnProtect = 2.5; this.grounded = false; this.eyeY = 1.62;
    this.land = 0; this.landVel = 0;
  }

  punch(up, side) { this.punchVel.x += up * 26; this.punchVel.y += side * 26; }
  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }
  jump() { this.jumpBuffer = 0.14; }
  setCrouch(on) { this.crouchWanted = on; }
  toggleCrouch() { this.crouchWanted = !this.crouchWanted; }

  update(dt, input, weapon, settings) {
    const look = input.consumeLook();
    if (!this.alive) { this.updateDeathCam(dt); return; }
    this.spawnProtect = Math.max(0, this.spawnProtect - dt);
    // ---------- look (with optional smoothing for touch)
    const zoom = weapon.zoom;
    const sens = settings.get('sensitivity') * (zoom > 1.05 ? settings.get('adsSensitivity') / Math.sqrt(zoom) : 1);
    this.targetYaw -= look.x * sens;
    this.targetPitch -= look.y * sens * (settings.get('invertY') ? -1 : 1);
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, -1.45, 1.45);
    const smooth = input.touchMode ? settings.get('lookSmoothing') : 0;
    const k = THREE.MathUtils.lerp(80, 16, smooth);
    this.yaw = damp(this.yaw, this.targetYaw, k, dt); this.pitch = damp(this.pitch, this.targetPitch, k, dt);
    this.lookDelta = look;

    // recoil punch spring (camera kick that recovers)
    this.punchPitch += this.punchVel.x * dt; this.punchYaw += this.punchVel.y * dt;
    this.punchVel.multiplyScalar(Math.exp(-dt * 18));
    const recover = weapon.trigger && weapon.sinceShot < 0.2 ? 2.2 : 7;
    this.punchPitch = damp(this.punchPitch, 0, recover, dt); this.punchYaw = damp(this.punchYaw, 0, recover, dt);

    // ---------- crouch (cannot stand up under a low ceiling)
    if (!this.crouchWanted && this.crouch > 0 && !this.physics.fits(this.pos, RADIUS, 1.75)) { /* stay crouched */ }
    else this.crouch = damp(this.crouch, this.crouchWanted ? 1 : 0, 12, dt);

    // ---------- movement
    const mx = input.move.x, my = input.move.y, mag = Math.min(1, Math.hypot(mx, my));
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // forward = -z rotated by yaw
    const fx = -sinY, fz = -cosY, rx = cosY, rz = -sinY;
    let wx = fx * my + rx * mx, wz = fz * my + rz * mx;
    const wl = Math.hypot(wx, wz); if (wl > 1e-4) { wx /= wl; wz /= wl; }
    const walking = input.walk && !input.touchMode;
    let maxSpeed = (input.touchMode ? THREE.MathUtils.lerp(WALK * 0.6, RUN, mag) : (walking ? WALK : RUN)) * weapon.spec.speed;
    if (this.crouch > 0.5) maxSpeed = Math.min(maxSpeed, CROUCH);
    if (weapon.aiming) maxSpeed *= weapon.type === 'awp' ? 0.55 : 0.75;
    this.sprinting = input.touchMode ? mag > 0.92 && my > 0.5 : (!walking && mag > 0 && my > 0);
    const target = mag > 0.01 ? maxSpeed : 0;
    if (this.grounded) {
      const accel = mag > 0.01 ? 48 : 0, friction = 11;
      const sp = Math.hypot(this.vel.x, this.vel.z);
      if (sp > 0) { const drop = Math.max(sp - friction * dt * Math.max(sp, 1.5), 0) / sp; this.vel.x *= drop; this.vel.z *= drop; }
      const cur = this.vel.x * wx + this.vel.z * wz, add = Math.min(accel * dt, target - cur);
      if (add > 0 && mag > 0.01) { this.vel.x += wx * add; this.vel.z += wz * add; }
    } else {
      const cur = this.vel.x * wx + this.vel.z * wz, add = Math.min(9 * dt, target - cur);
      if (add > 0 && mag > 0.01) { this.vel.x += wx * add; this.vel.z += wz * add; }
    }
    // jump with coyote time and input buffering
    this.coyote = this.grounded ? 0.12 : this.coyote - dt;
    this.jumpBuffer -= dt;
    if (this.jumpBuffer > 0 && this.coyote > 0 && this.crouch < 0.6) {
      this.vel.y = 5.6; this.coyote = 0; this.jumpBuffer = 0; this.grounded = false;
      this.game.audio.footstep(this.surface, this.pos, 0.35, true);
    }
    const prevY = this.pos.y;
    const res = this.physics.moveCharacter(this.pos, this.vel, dt, RADIUS, this.standHeight(), this.grounded);
    const wasGrounded = this.grounded;
    this.grounded = res.grounded; this.surface = res.surface;
    if (res.landed > 2.5 && !wasGrounded) {
      this.landVel -= Math.min(res.landed, 12) * 0.12;
      this.game.audio.footstep(this.surface, this.pos, Math.min(1, res.landed / 8), true);
      if (res.landed > 13) this.game.damage(this, (res.landed - 13) * 9, { attacker: null, weapon: 'fall' });
    }
    // step-up smoothing: feet jumped up by a stair -> keep eye smooth
    if (this.grounded && wasGrounded && this.pos.y - prevY > 0.05) this.eyeOffset = (this.eyeOffset || 0) - (this.pos.y - prevY);
    this.eyeOffset = damp(this.eyeOffset || 0, 0, 14, dt);

    // footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hs > 0.5) {
      this.stepDist += hs * dt;
      const stride = this.sprinting ? 2.0 : 1.6;
      if (this.stepDist > stride) {
        this.stepDist = 0;
        const quiet = walking || this.crouch > 0.5;
        this.game.audio.footstep(this.surface, this.pos, quiet ? 0.12 : 0.32, true);
        if (!quiet) this.game.notifyNoise(this, this.pos, 14);
      }
    }

    // ---------- camera
    this.bobAmt = damp(this.bobAmt, this.grounded ? Math.min(1, hs / RUN) : 0, 8, dt);
    this.bob += dt * hs * 1.9;
    // landing spring
    this.landVel += (-this.land * 160 - this.landVel * 16) * dt; this.land += this.landVel * dt;
    this.roll = damp(this.roll, -mx * 0.018 * Math.min(1, hs / 3), 6, dt);
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const eye = this.standHeight() - 0.1;
    this.eyeY = damp(this.eyeY, eye, 18, dt);
    const aimDamp = 1 - weapon.aim * 0.8;
    const bobY = Math.sin(this.bob * 2) * 0.032 * this.bobAmt * aimDamp, bobX = Math.cos(this.bob) * 0.022 * this.bobAmt * aimDamp;
    const sh = this.shake * this.shake;
    const cam = this.camera;
    cam.position.set(this.pos.x + rx * bobX, this.pos.y + this.eyeY + bobY + this.land + this.eyeOffset, this.pos.z + rz * bobX);
    cam.rotation.set(
      this.pitch + this.punchPitch + (Math.random() - 0.5) * sh * 0.04,
      this.yaw + this.punchYaw + (Math.random() - 0.5) * sh * 0.04,
      this.roll + Math.sin(this.bob) * 0.006 * this.bobAmt * aimDamp,
      'YXZ');
    this.updateFov(dt, weapon, settings);
  }

  updateFov(dt, weapon, settings) {
    const cam = this.camera;
    const hfov = THREE.MathUtils.degToRad(settings.get('fov'));
    let vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / cam.aspect));
    vfov = THREE.MathUtils.clamp(vfov, 50, 85);
    if (this.sprinting && this.grounded) vfov += 3;
    const target = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(vfov) / 2) / weapon.zoom));
    this.fov = damp(this.fov, target, 14, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  die(killer) {
    this.alive = false; this.deaths++;
    const from = killer?.pos ? killer.pos.clone() : null;
    this.deathCam = { t: 0, from, start: this.camera.position.clone() };
  }

  updateDeathCam(dt) {
    const d = this.deathCam; if (!d) return;
    d.t += dt;
    const cam = this.camera, k = Math.min(1, d.t / 1.2), e = 1 - Math.pow(1 - k, 3);
    cam.position.set(d.start.x, THREE.MathUtils.lerp(d.start.y, this.pos.y + 0.35, e), d.start.z);
    cam.rotation.z = e * 0.5;
    if (d.from) {
      const target = new THREE.Vector3(d.from.x, d.from.y + 1.4, d.from.z);
      const m = new THREE.Matrix4().lookAt(cam.position, target, new THREE.Vector3(0, 1, 0));
      const q = new THREE.Quaternion().setFromRotationMatrix(m);
      cam.quaternion.slerp(q, 1 - Math.exp(-3 * dt));
    }
  }
}
